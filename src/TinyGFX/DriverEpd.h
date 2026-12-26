// TinyGFX - the shared half of the black and white e-paper panels
//
// Their memory is packed the other way round from an SSD1306 (DriverPaged.h):
// **one byte is eight horizontal pixels**, the leftmost in the top bit, and 1 is
// white. The buffer here has the same layout, so a row goes out as it is.
//
// What sets e-paper apart is that sending the picture and showing it are two
// things. A refresh takes from a third of a second to several, and the panel
// must be left alone until its BUSY line lets go. So:
//
//   - display() sends the buffer, starts the refresh and **returns at once**.
//     The waiting is done by whatever talks to the panel next.
//   - with a buffer smaller than the screen, render() draws the scene once for
//     every band, sends them all, and refreshes once.
//
// A colour is black or white by how bright it is, so TFT_BLACK on TFT_WHITE is
// ink on paper, and a scene made for a colour panel stays readable: red and
// blue come out black, yellow and cyan white.
//
// The controller supplies four things: wake(), sleep(), sendBuffer() and
// refresh(). What a sketch calls is at the end of this file and the same for all.
#pragma once
#include <stddef.h>
#include <stdint.h>

#include "Progmem.h"
#include "Target.h"

// How long to wait for BUSY before giving up, in milliseconds. A refresh takes
// longer in the cold; this is for a line that is not connected.
#ifndef TINYGFX_EPD_TIMEOUT
#define TINYGFX_EPD_TIMEOUT 10000
#endif

class TinyGFXDriverEpd : public TinyGFXTarget {
 public:
  void setRotation(uint8_t r) override {
    _rotation = (uint8_t)(r & 3);
    if (_rotation & 1) { _width = _natH; _height = _natW; }
    else               { _width = _natW; _height = _natH; }
  }

  void setWindow(uint16_t xs, uint16_t ys, uint16_t xe, uint16_t ye) override {
    _xs = xs; _xe = xe;
    _cx = xs; _cy = ys;
    (void)ye;
  }
  void writeColor(uint16_t color, uint32_t count) override {
    while (count--) put(color);
  }
  void writePixels(const uint16_t* data, uint32_t count) override {
    while (count--) put(*data++);
  }

  /// Every shape and every run of a glyph arrives here. Whatever the rotation,
  /// a rectangle is still one in the buffer: map two corners, fill by bytes.
  void fillRect(uint16_t x, uint16_t y, uint16_t w, uint16_t h, uint16_t color) override {
    int16_t ax;
    int16_t ay;
    int16_t bx;
    int16_t by;
    toBuffer((int16_t)x, (int16_t)y, &ax, &ay);
    toBuffer((int16_t)(x + w - 1), (int16_t)(y + h - 1), &bx, &by);
    if (ax > bx) { const int16_t t = ax; ax = bx; bx = t; }
    if (ay > by) { const int16_t t = ay; ay = by; by = t; }
    if (ax < 0) ax = 0;
    if (bx >= _natW) bx = (int16_t)(_natW - 1);
    // Rows of the buffer, which may be a band of the screen.
    if (ay < _bandTop) ay = _bandTop;
    if (by >= bandEnd()) by = (int16_t)(bandEnd() - 1);
    if (ax > bx || ay > by) return;

    const uint8_t ink = isWhite(color) ? 0xFF : 0x00;
    const uint8_t first = (uint8_t)(0xFFu >> (ax & 7));
    const uint8_t last = (uint8_t)(0xFF00u >> ((bx & 7) + 1));
    const int16_t bytes = (int16_t)((bx >> 3) - (ax >> 3));
    uint8_t* row = &_buf[(size_t)(ay - _bandTop) * (size_t)_stride + (size_t)(ax >> 3)];
    for (; ay <= by; ++ay, row += _stride) {
      uint8_t* p = row;
      uint8_t mask = first;
      for (int16_t n = bytes; n > 0; --n) {
        *p = (uint8_t)((*p & (uint8_t)~mask) | (ink & mask));
        ++p;
        mask = 0xFF;
      }
      mask &= last;
      *p = (uint8_t)((*p & (uint8_t)~mask) | (ink & mask));
    }
  }

  // Nothing goes out while drawing, so there is no transaction to open: see the
  // same two in DriverPaged.h.
  void beginTransaction() override {}
  void endTransaction() override {}

  /// Make the buffer all paper. The screen is untouched.
  void clearBuffer() {
    uint8_t* p = _buf;
    for (size_t n = bufferBytes(); n > 0; --n) *p++ = 0xFF;
  }

  /// Is the panel still refreshing? display() may be called all the same; it
  /// waits.
  bool busy() const {
#if defined(ARDUINO)
    return digitalRead(_busy) == _busyLevel;
#else
    return false;
#endif
  }

  /// Wait for the refresh to end. False when BUSY never let go
  /// (TINYGFX_EPD_TIMEOUT): it is not connected, or the panel is asleep.
  bool waitIdle() const {
#if defined(ARDUINO)
    const uint32_t start = millis();
    while (busy()) {
      if ((uint32_t)(millis() - start) >= (uint32_t)TINYGFX_EPD_TIMEOUT) return false;
      delay(1);
    }
#endif
    return true;
  }

 protected:
  /// `buffer` is `(w + 7) / 8 * rows` bytes, where rows is `h`, or `bufferRows`
  /// when that is given and smaller.
  TinyGFXDriverEpd(TinyGFXBus& bus, uint8_t* buffer, int16_t w, int16_t h, int16_t busy, int16_t rst,
                   int16_t bufferRows, uint8_t busyLevel)
      : _bus(&bus), _buf(buffer), _natW(w), _natH(h), _busy(busy), _rst(rst), _busyLevel(busyLevel) {
    _width = w;
    _height = h;
    _stride = (int16_t)((w + 7) >> 3);
    _bandRows = (bufferRows > 0 && bufferRows < h) ? bufferRows : h;
  }
  ~TinyGFXDriverEpd() = default;

  bool configOk() const { return _buf != nullptr && _natW > 0 && _natH > 0 && _busy >= 0; }

  /// The pins, and a hardware reset when RST is connected: the only way out of
  /// deep sleep.
  void resetPanel() {
#if defined(ARDUINO)
    pinMode(_busy, INPUT_PULLUP);
    if (_rst >= 0) {
      pinMode(_rst, OUTPUT);
      digitalWrite(_rst, HIGH);
      delay(10);
      digitalWrite(_rst, LOW);
      delay(10);
      digitalWrite(_rst, HIGH);
      delay(10);
    }
#endif
    _known = false;
  }

  void cmdData(uint8_t c, const uint8_t* d, uint8_t n) {
    _bus->writeCommand(c);
    if (n) _bus->writeData(d, n);
  }

  /// Commands from a table: command, number of arguments, arguments.
  void sendTable(const uint8_t* table, uint8_t size) {
    _bus->beginTransaction();
    while (size) {
      const uint8_t n = table[1];
      cmdData(table[0], table + 2, n);
      table += 2 + n;
      size = (uint8_t)(size - 2 - n);
    }
    _bus->endTransaction();
  }

  /// After a command that sets BUSY, which needs a moment to move.
  static void settle() {
#if defined(ARDUINO)
    delay(1);
#endif
  }

  template <class G, class F>
  struct Call {
    G* gfx;
    F* draw;
    static void go(void* self) { Call& c = *static_cast<Call*>(self); (*c.draw)(*c.gfx); }
  };

  /// One past the last row the buffer stands for, on the screen.
  int16_t bandEnd() const {
    const int16_t end = (int16_t)(_bandTop + _bandRows);
    return end < _natH ? end : _natH;
  }
  size_t bufferBytes() const { return (size_t)(bandEnd() - _bandTop) * (size_t)_stride; }

  TinyGFXBus* _bus;
  uint8_t* _buf;
  int16_t _natW;
  int16_t _natH;
  int16_t _stride;
  int16_t _bandRows;
  int16_t _bandTop = 0;
  int16_t _busy;
  int16_t _rst;
  uint8_t _busyLevel;
  bool _known = false;  // the panel's two pictures are what this driver sent

 private:
  /// Is it nearer to white? Red, green and blue as they are in RGB565, which
  /// already counts green twice.
  static bool isWhite(uint16_t c) {
    return (uint8_t)((c >> 11) + ((c >> 5) & 0x3F) + (c & 0x1F)) >= 63;
  }

  /// Rotation 1 is a quarter turn clockwise, as on a colour panel.
  void toBuffer(int16_t x, int16_t y, int16_t* fx, int16_t* fy) const {
    switch (_rotation) {
      case 1:  *fx = (int16_t)(_natW - 1 - y); *fy = x;                        break;
      case 2:  *fx = (int16_t)(_natW - 1 - x); *fy = (int16_t)(_natH - 1 - y); break;
      case 3:  *fx = y;                        *fy = (int16_t)(_natH - 1 - x); break;
      default: *fx = x;                        *fy = y;                        break;
    }
  }

  void put(uint16_t color) {
    const uint16_t x = _cx;
    const uint16_t y = _cy;
    if (_cx >= _xe) { _cx = _xs; ++_cy; } else { ++_cx; }
    TinyGFXDriverEpd::fillRect(x, y, 1, 1, color);
  }

  uint16_t _xs = 0;
  uint16_t _xe = 0;
  uint16_t _cx = 0;
  uint16_t _cy = 0;
  uint8_t _rotation = 0;
};

/// What a sketch calls. `Panel` is the driver itself, which has
///
///   bool wake()              reset, set up; the screen stays as it was
///   bool sleep()             deep sleep, from which only a reset wakes it
///   void sendBuffer(both)    the rows in the buffer, as the picture to come,
///                            and as the one shown too when `both`
///   void refresh(full)       start to show it; BUSY is set when this returns
template <class Panel>
class TinyGFXDriverEpdOf : public TinyGFXDriverEpd {
 public:
  bool init() override {
    if (!configOk()) return false;
    _bus->init();
    clearBuffer();
    return self().wake();
  }

  /// Show the buffer. The whole screen flashes black and white and ends up
  /// clean. Returns as soon as the refresh has started; false when the panel
  /// does not answer, or the buffer is only a band (use render()).
  bool display() { return show(true); }

  /// Show the buffer without the flash: only the pixels that change are driven.
  /// Traces of old pictures build up, so do a display() now and then - every
  /// 10 to 20 times, say. The first one after begin() is a display().
  bool displayFast() { return show(false); }

  /// Draw a frame and show it, with a buffer of any size: `draw(gfx)` is called
  /// once per band on white, in whole-screen coordinates, and the refresh comes
  /// once at the end.
  ///
  ///   panel.render(lcd, [](TinyGFX& g) { g.drawString("Hello", 10, 10); });
  template <class G, class F>
  bool render(G& gfx, F draw) {
    Call<G, F> call = {&gfx, &draw};
    return showBands(&Call<G, F>::go, &call, true);
  }
  /// The same without the flash, as displayFast().
  template <class G, class F>
  bool renderFast(G& gfx, F draw) {
    Call<G, F> call = {&gfx, &draw};
    return showBands(&Call<G, F>::go, &call, false);
  }

  /// true: deep sleep, about 1 uA. **The picture stays.** Waits for a refresh
  /// that is still going on. false: wake up again, which needs RST connected;
  /// the next refresh is a full one.
  bool setSleep(bool sleep) {
    if (!sleep) return self().wake();
    return waitIdle() && self().sleep();
  }

 protected:
  using TinyGFXDriverEpd::TinyGFXDriverEpd;
  ~TinyGFXDriverEpdOf() = default;

 private:
  Panel& self() { return *static_cast<Panel*>(this); }

  // The panel remembers two pictures, the one shown and the one to come, and a
  // fast refresh moves only the pixels in which they differ. After a reset
  // nothing is known of either, so the first refresh is a full one whatever was
  // asked for. It sends both.
  //
  // Every refresh sends the whole screen. That is a few milliseconds against
  // several hundred, and it is what makes keeping track of what changed
  // unnecessary: the two pictures change places at a fast refresh, so sending a
  // part would leave the frame before last around it.

  bool show(bool full) {
    if (_bandRows != _natH) return false;  // a band: use render()
    if (!waitIdle()) return false;
    if (!_known) full = true;
    self().sendBuffer(full);
    self().refresh(full);
    _known = true;
    return true;
  }

  /// One loop however many drawing functions the sketch has.
  ///
  /// `gfx` is not told which band it is, so what lies outside is worked out and
  /// then dropped in fillRect(). A clip rectangle for it was measured: 192 B on a
  /// CH32V003 and 356 B on AVR, for 17% less time in a page of text at 200x200.
  bool showBands(void (*draw)(void*), void* ctx, bool full) {
    if (!waitIdle()) return false;
    if (!_known) full = true;
    for (_bandTop = 0; _bandTop < _natH; _bandTop = (int16_t)(_bandTop + _bandRows)) {
      clearBuffer();
      draw(ctx);
      self().sendBuffer(full);
    }
    _bandTop = 0;
    self().refresh(full);
    _known = true;
    return true;
  }
};
