// TinyGFX - CO5300 (AMOLED, QSPI)
//
// The controller of round and square AMOLED panels up to 480x480, such as the
// 468x468 of M5Stack's StopWatch.
//
//   #include <TinyGFX.h>
//   #include <TinyGFX/BusQSPI.h>
//   #include <TinyGFX/DriverCO5300.h>
//
//   uint16_t buffer[468 * 16];         // a band of 16 rows: 14,976 bytes
//   TinyGFXBusQSPI bus(/*sck*/ 40, /*d0*/ 41, /*d1*/ 42, /*d2*/ 46, /*d3*/ 45, /*cs*/ 39);
//   TinyGFXDriverCO5300 panel(bus, buffer, 468, 468, /*rst*/ -1, /*rows*/ 16);
//   TinyGFX lcd(panel);
//
//   void draw(TinyGFX& g) { g.fillScreen(TFT_BLACK); g.drawString("Hello", 200, 220); }
//
//   panel.setOffset(6, 0);             // where the glass begins in the controller's memory
//   lcd.begin();
//   panel.render(lcd, draw);                         // the whole screen, without a flicker
//   panel.render(lcd, draw, 200, 220, 80, 16);       // only this part of it
//
// **It takes pixels by pairs, across and down**: a window begins on an even
// column and row and is of an even size. A single pixel cannot be sent without the
// three beside it, and those are only known where the whole scene is. So
// nothing is drawn straight to this panel. It is drawn into a buffer, a band of two
// rows or more, and render() rounds what it sends out to pairs.
//
// With room for the whole screen (438,048 bytes for 468x468, which takes PSRAM)
// leave the rows out, draw whenever you like and call display(): it sends what
// has changed.
//
// The rotation is done in the buffer: the controller can mirror, but not turn by
// 90 degrees.
//
// NOT SEEN ON REAL GLASS YET. Written from Chipone's CO5300 datasheet, V0.01; the
// section numbers below are those of that document. What a panel needs beside it,
// its maker's settings on the other command pages, is not in there.
#pragma once
#include <Arduino.h>
#include <stddef.h>
#include <stdint.h>

#include "Bus.h"
#include "Gfx.h"
#include "Target.h"

class TinyGFXDriverCO5300 : public TinyGFXTarget {
 public:
  /// `buffer` is `w * h` pixels for the whole screen. With less, give the rows it
  /// holds as `bufferRows`, 2 or more, and draw with render(). `w` and `h` are even.
  TinyGFXDriverCO5300(TinyGFXBus& bus, uint16_t* buffer, int16_t w, int16_t h, int16_t rst = -1,
                      int16_t bufferRows = 0)
      : _bus(&bus), _buf(buffer), _natW(w), _natH(h), _rst(rst) {
    _width = w;
    _height = h;
    _bufRows = (bufferRows > 0 && bufferRows < h) ? bufferRows : h;
    home();
  }

  /// Where the glass begins in the controller's memory, which is 480 wide. Even
  /// numbers. Before begin().
  void setOffset(int16_t x, int16_t y) {
    _offX = x;
    _offY = y;
  }
  /// Set it the other way if red and blue come out swapped. Before begin().
  void setRgbOrder(bool bgr) { _bgr = bgr; }

  /// Starts the panel, black. Takes a little over a quarter of a second.
  bool init() override {
    if (_buf == nullptr || _natW <= 0 || _natH <= 0 || _bufRows < 2) return false;
    if ((_natW | _natH | _offX | _offY) & 1) return false;
    home();
    fill(_clip, 0);
    _changed = nothing();
    _bus->init();
    if (_rst >= 0) {
      pinMode(_rst, OUTPUT);
      digitalWrite(_rst, LOW);
      delay(1);
      digitalWrite(_rst, HIGH);
    } else {
      command(0x01);  // SWRESET
    }
    delay(120);  // it may have been awake, and then sleep cannot be left sooner (7.5.2)

    argument(0xC4, 0x80);  // SPI may write the memory (7.5.57); off after a reset
    argument(0x3A, 0x55);  // COLMOD: RGB565
    argument(0x36, _bgr ? 0x08 : 0x00);
    argument(0x53, 0x20);  // the brightness is what 51h says, without fading
    setBrightness(_brightness);
    command(0x11);  // SLPOUT
    delay(120);
    // The picture comes before DISPON (5.6.2): what is in the memory until then is noise.
    window(glass());
    _bus->writeColor(0, (uint32_t)(uint16_t)_natW * (uint16_t)_natH);
    _bus->endTransaction();
    command(0x29);  // DISPON
    return true;
  }

  void setRotation(uint8_t r) override {
    _rotation = (uint8_t)(r & 3);
    if (_rotation & 1) { _width = _natH; _height = _natW; }
    else               { _width = _natW; _height = _natH; }
  }

  // ---- drawing, into the buffer -----------------------------------------

  void setWindow(uint16_t xs, uint16_t ys, uint16_t xe, uint16_t ye) override {
    _xs = xs; _xe = xe;
    _cx = xs; _cy = ys;
    Rect r = onGlass((int16_t)xs, (int16_t)ys, (int16_t)xe, (int16_t)ye);
    if (cut(r)) touch(r);
    locate();
  }
  void writeColor(uint16_t color, uint32_t count) override {
    while (count--) put(color);
  }
  void writePixels(const uint16_t* data, uint32_t count) override {
    while (count--) put(*data++);
  }
  void fillRect(uint16_t x, uint16_t y, uint16_t w, uint16_t h, uint16_t color) override {
    fill(onGlass((int16_t)x, (int16_t)y, (int16_t)(x + w - 1), (int16_t)(y + h - 1)), color);
  }

  // Nothing goes out while drawing, so there is no transaction to open.
  void beginTransaction() override {}
  void endTransaction() override {}

  // ---- showing it -------------------------------------------------------

  /// Send what has been drawn since the last time. False when the buffer is only a
  /// band: use render().
  bool display() {
    if (_bufRows != _natH) return false;
    Rect r = _changed;
    _changed = nothing();
    if (r.x0 > r.x1) return true;
    r.roundOut();
    send(r);
    return true;
  }

  /// Draw a frame and show it, with a buffer of any size: `draw(gfx)` is called
  /// once per band on black, in whole-screen coordinates.
  ///
  ///   panel.render(lcd, [](TinyGFX& g) { g.drawString("Hello", 200, 220); });
  template <class G, class F>
  bool render(G& gfx, F draw) { return render(gfx, draw, 0, 0, _width, _height); }

  /// The same for a part of the screen: x, y, width, height. The rest stays as it
  /// is. It is rounded out to pairs, so draw the scene as for the whole screen.
  template <class G, class F>
  bool render(G& gfx, F draw, int16_t x, int16_t y, int16_t w, int16_t h) {
    Call<G, F> call = {&gfx, &draw};
    return showPart(gfx, &Call<G, F>::go, &call, x, y, w, h);
  }

  // ---- the panel --------------------------------------------------------

  /// 0 is dark, 255 the brightest. It starts at 128.
  void setBrightness(uint8_t value) {
    _brightness = value;
    argument(0x51, value);
  }
  void invertDisplay(bool invert) { command(invert ? 0x21 : 0x20); }
  void displayOn(bool on) { command(on ? 0x29 : 0x28); }

  /// true: dark, and hardly any current. false: on again; takes 0.12 to 0.24 seconds.
  void setSleep(bool sleep) {
    if (sleep) {
      command(0x28);
      command(0x10);
      _sleptAt = millis();
      return;
    }
    while ((uint32_t)(millis() - _sleptAt) < 120) delay(1);  // 7.5.12
    command(0x11);
    delay(120);
    command(0x29);
  }

 private:
  /// Both corners included, in pixels of the glass.
  struct Rect {
    int16_t x0, y0, x1, y1;
    /// To whole pairs. The offset is even, so they are pairs for the controller too.
    void roundOut() {
      x0 = (int16_t)(x0 & ~1); x1 = (int16_t)(x1 | 1);
      y0 = (int16_t)(y0 & ~1); y1 = (int16_t)(y1 | 1);
    }
  };

  template <class G, class F>
  struct Call {
    G* gfx;
    F* draw;
    static void go(void* self) { Call& c = *static_cast<Call*>(self); (*c.draw)(*c.gfx); }
  };

  // ---- the buffer -------------------------------------------------------

  /// Two corners as drawn, turned into the same rectangle on the glass. Rotation
  /// 1 is a quarter turn clockwise, as on the other panels.
  Rect onGlass(int16_t xs, int16_t ys, int16_t xe, int16_t ye) const {
    const int16_t right = (int16_t)(_natW - 1);
    const int16_t bottom = (int16_t)(_natH - 1);
    switch (_rotation) {
      case 1:  return {(int16_t)(right - ye), xs, (int16_t)(right - ys), xe};
      case 2:  return {(int16_t)(right - xe), (int16_t)(bottom - ye), (int16_t)(right - xs), (int16_t)(bottom - ys)};
      case 3:  return {ys, (int16_t)(bottom - xe), ye, (int16_t)(bottom - xs)};
      default: return {xs, ys, xe, ye};
    }
  }
  /// And back, for the clipping of what is drawn into a band.
  Rect asDrawn(const Rect& r) const {
    const int16_t right = (int16_t)(_natW - 1);
    const int16_t bottom = (int16_t)(_natH - 1);
    switch (_rotation) {
      case 1:  return {r.y0, (int16_t)(right - r.x1), r.y1, (int16_t)(right - r.x0)};
      case 2:  return {(int16_t)(right - r.x1), (int16_t)(bottom - r.y1), (int16_t)(right - r.x0), (int16_t)(bottom - r.y0)};
      case 3:  return {(int16_t)(bottom - r.y1), r.x0, (int16_t)(bottom - r.y0), r.x1};
      default: return r;
    }
  }

  uint16_t* at(int16_t x, int16_t y) const {
    return _buf + (size_t)(y - _originY) * (size_t)_stride + (size_t)(x - _originX);
  }

  /// Leave what the buffer holds of it. False when that is nothing.
  bool cut(Rect& r) const {
    if (r.x0 < _clip.x0) r.x0 = _clip.x0;
    if (r.y0 < _clip.y0) r.y0 = _clip.y0;
    if (r.x1 > _clip.x1) r.x1 = _clip.x1;
    if (r.y1 > _clip.y1) r.y1 = _clip.y1;
    return r.x0 <= r.x1 && r.y0 <= r.y1;
  }

  void fill(Rect r, uint16_t color) {
    if (!cut(r)) return;
    touch(r);
    const uint16_t w = (uint16_t)(r.x1 - r.x0 + 1);
    uint16_t* row = at(r.x0, r.y0);
    for (int16_t y = r.y0; y <= r.y1; ++y, row += _stride) {
      for (uint16_t i = 0; i < w; ++i) row[i] = color;
    }
  }

  /// The next pixel of the window. Along a row it is one step on the glass, in one
  /// of four directions.
  void put(uint16_t color) {
    if (_gx >= _clip.x0 && _gx <= _clip.x1 && _gy >= _clip.y0 && _gy <= _clip.y1) *at(_gx, _gy) = color;
    if (_cx >= _xe) {
      _cx = _xs;
      ++_cy;
      locate();
      return;
    }
    ++_cx;
    const int8_t step = (_rotation & 2) ? -1 : 1;
    if (_rotation & 1) _gy = (int16_t)(_gy + step);
    else               _gx = (int16_t)(_gx + step);
  }
  void locate() {
    const Rect r = onGlass((int16_t)_cx, (int16_t)_cy, (int16_t)_cx, (int16_t)_cy);
    _gx = r.x0;
    _gy = r.y0;
  }

  void touch(const Rect& r) {
    if (r.x0 < _changed.x0) _changed.x0 = r.x0;
    if (r.y0 < _changed.y0) _changed.y0 = r.y0;
    if (r.x1 > _changed.x1) _changed.x1 = r.x1;
    if (r.y1 > _changed.y1) _changed.y1 = r.y1;
  }

  Rect glass() const { return {0, 0, (int16_t)(_natW - 1), (int16_t)(_natH - 1)}; }
  static Rect nothing() { return {INT16_MAX, INT16_MAX, -1, -1}; }

  /// The buffer as begin() leaves it: its rows are the first of the glass.
  void home() {
    _originX = _originY = 0;
    _stride = _natW;
    _clip = {0, 0, (int16_t)(_natW - 1), (int16_t)(_bufRows - 1)};
  }

  /// One loop however many drawing functions the sketch has.
  bool showPart(TinyGFX& gfx, void (*draw)(void*), void* ctx, int16_t x, int16_t y, int16_t w, int16_t h) {
    if (x < 0) { w = (int16_t)(w + x); x = 0; }
    if (y < 0) { h = (int16_t)(h + y); y = 0; }
    if (w > (int16_t)(_width - x)) w = (int16_t)(_width - x);
    if (h > (int16_t)(_height - y)) h = (int16_t)(_height - y);
    if (w <= 0 || h <= 0) return true;  // nothing of it is on the screen
    Rect part = onGlass(x, y, (int16_t)(x + w - 1), (int16_t)(y + h - 1));
    part.roundOut();

    const bool whole = _bufRows == _natH;
    const int16_t wide = (int16_t)(part.x1 - part.x0 + 1);
    // A narrow part gets more rows out of the same buffer.
    int32_t rows = _natH;
    if (!whole) rows = ((int32_t)_bufRows * _natW / wide) & ~1;
    const Rect before = _changed;
    for (int32_t top = part.y0; top <= part.y1; top += rows) {
      Rect band = part;
      band.y0 = (int16_t)top;
      if (top + rows <= part.y1) band.y1 = (int16_t)(top + rows - 1);
      _clip = band;
      if (!whole) {
        _originX = band.x0;
        _originY = band.y0;
        _stride = wide;
      }
      fill(band, 0);
      const Rect d = asDrawn(band);
      gfx.setClipRect(d.x0, d.y0, (int16_t)(d.x1 - d.x0 + 1), (int16_t)(d.y1 - d.y0 + 1));
      draw(ctx);
      send(band);
    }
    gfx.resetClipRect();
    home();
    _changed = before;  // the part itself has been sent
    return true;
  }

  // ---- the wire ---------------------------------------------------------

  void send(const Rect& r) {
    const uint16_t w = (uint16_t)(r.x1 - r.x0 + 1);
    const uint16_t h = (uint16_t)(r.y1 - r.y0 + 1);
    window(r);
    const uint16_t* row = at(r.x0, r.y0);
    if (w == (uint16_t)_stride) {
      _bus->writePixels(row, (uint32_t)w * h);
    } else {
      for (uint16_t n = h; n > 0; --n, row += _stride) _bus->writePixels(row, w);
    }
    _bus->endTransaction();
  }

  /// Opens the transfer of the pixels, too.
  void window(const Rect& r) {
    _bus->beginTransaction();
    edges(0x2A, (uint16_t)(r.x0 + _offX), (uint16_t)(r.x1 + _offX));
    edges(0x2B, (uint16_t)(r.y0 + _offY), (uint16_t)(r.y1 + _offY));
    _bus->writeCommand(0x2C);
  }
  void edges(uint8_t cmd, uint16_t from, uint16_t to) {
    const uint8_t args[4] = {(uint8_t)(from >> 8), (uint8_t)from, (uint8_t)(to >> 8), (uint8_t)to};
    _bus->writeCommand(cmd);
    _bus->writeData(args, 4);
  }
  void command(uint8_t cmd) {
    _bus->beginTransaction();
    _bus->writeCommand(cmd);
    _bus->endTransaction();
  }
  void argument(uint8_t cmd, uint8_t value) {
    _bus->beginTransaction();
    _bus->writeCommand(cmd);
    _bus->writeData(&value, 1);
    _bus->endTransaction();
  }

  TinyGFXBus* _bus;
  uint16_t* _buf;
  int16_t _natW;
  int16_t _natH;
  int16_t _bufRows;  // of the whole width
  int16_t _rst;
  int16_t _offX = 0;
  int16_t _offY = 0;
  // Where the first pixel of the buffer is on the glass, and what is drawn.
  int16_t _originX;
  int16_t _originY;
  int16_t _stride;
  Rect _clip;
  Rect _changed = nothing();  // since the last display()
  uint16_t _xs = 0;
  uint16_t _xe = 0;
  uint16_t _cx = 0;
  uint16_t _cy = 0;
  int16_t _gx = 0;  // the same pixel, on the glass
  int16_t _gy = 0;
  uint32_t _sleptAt = 0;
  uint8_t _rotation = 0;
  uint8_t _brightness = 128;
  bool _bgr = false;
};
