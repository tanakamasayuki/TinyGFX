// TinyGFX - IT8951 (e-paper with sixteen greys, SPI)
//
// The controller of larger e-paper: the 960x540 of M5Stack's Paper, and panels of
// 6 inches and up that come with an IT8951 board.
//
//   #include <SPI.h>
//   #include <TinyGFX.h>
//   #include <TinyGFX/DriverIT8951.h>
//
//   uint8_t buffer[960 / 2 * 48];      // a band of 48 rows: 23,040 bytes
//   TinyGFXDriverIT8951 panel(SPI, buffer, 960, 540, /*cs*/ 15, /*busy*/ 27, /*rst*/ 23, /*rows*/ 48);
//   TinyGFX lcd(panel);
//
//   void draw(TinyGFX& g) { g.setTextColor(TFT_BLACK); g.drawString("Hello", 10, 10); }
//
//   SPI.begin(...);                    // MISO is needed: the controller is asked if it is done
//   lcd.begin();                       // the screen stays as it was
//   panel.render(lcd, draw);           // shows it in sixteen greys: flashes, about 0.45 s
//   ...
//   panel.renderFast(lcd, draw);                     // black and white, no flash, about 0.26 s
//   panel.renderFast(lcd, draw, 400, 10, 120, 40);   // only this part of the screen
//
// The IT8951 is a computer of its own. It keeps the picture in its memory and
// the waveforms in its flash, and speaks in words of 16 bits: 6000h opens a
// command, 0000h data, 1000h a read, and BUSY has to be high before each. There
// is no DC line, and it has to be read from, which is why this driver talks to
// `SPI` itself instead of through a bus of TinyGFX.
//
// As the picture is kept over there, no buffer for the whole screen is needed:
// bands go into its memory one after the other and are shown by one refresh. The
// whole screen is 259,200 bytes for 960x540. With that much, leave the rows out,
// draw whenever you like and call display() or displayFast().
//
// A colour becomes a grey by how bright it is. The threshold of black and white
// is that of the other e-paper (DriverEpd.h).
//
// NOT SEEN ON REAL GLASS YET. Written from ITE's "IT8951 I80+ Programming Guide"
// (v2.7), which has every command and register used here, and from E Ink's
// description of the waveform modes.
#pragma once
#include <Arduino.h>
#include <SPI.h>
#include <stddef.h>
#include <stdint.h>

#include "DriverEpd.h"  // TINYGFX_EPD_TIMEOUT
#include "Gfx.h"
#include "Target.h"

class TinyGFXDriverIT8951 : public TinyGFXTarget {
 public:
  /// `buffer` is `w / 2 * h` bytes for the whole screen. With less, give the rows
  /// it holds as `bufferRows` (`w / 2` bytes each) and draw with render().
  /// `w` is a multiple of 8. The controller takes 24 MHz at most, and is read from
  /// at 2 MHz whatever `freq` is.
  TinyGFXDriverIT8951(SPIClass& spi, uint8_t* buffer, int16_t w, int16_t h, int16_t cs, int16_t busy,
                      int16_t rst = -1, int16_t bufferRows = 0, uint32_t freq = 20000000UL)
      : _spi(&spi), _buf(buffer), _freq(freq), _natW(w), _natH(h), _cs(cs), _busy(busy), _rst(rst) {
    _width = w;
    _height = h;
    _bufRows = (bufferRows > 0 && bufferRows < h) ? bufferRows : h;
    home();
  }

  bool init() override {
    if (_buf == nullptr || _natW <= 0 || (_natW & 7) || _natH <= 0 || _cs < 0 || _busy < 0) return false;
    home();
    clearBuffer();
    return wake();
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
    const uint8_t g = grey(color);
    while (count--) put(g);
  }
  void writePixels(const uint16_t* data, uint32_t count) override {
    while (count--) put(grey(*data++));
  }
  void fillRect(uint16_t x, uint16_t y, uint16_t w, uint16_t h, uint16_t color) override {
    fill(onGlass((int16_t)x, (int16_t)y, (int16_t)(x + w - 1), (int16_t)(y + h - 1)), grey(color));
  }

  // Nothing goes out while drawing, so there is no transaction to open.
  void beginTransaction() override {}
  void endTransaction() override {}

  /// Make the buffer all paper. The screen is untouched.
  void clearBuffer() { fill(_clip, 15); }

  // ---- showing it -------------------------------------------------------
  //
  // All of these return as soon as the refresh has started; whatever talks to
  // the panel next does the waiting. False when it does not answer.
  //
  // **The first one after begin() clears the glass**, about two seconds: the
  // controller works from the difference to the picture before, and after a
  // reset it does not know what that was.

  /// Show the buffer in sixteen greys. The screen flashes and ends up clean.
  /// False when the buffer is only a band: use render().
  bool display() { return showBuffer(GC16); }

  /// Show what has been drawn since the last time, in black and white and
  /// without the flash. Traces of old pictures build up, so do a display() now
  /// and then.
  bool displayFast() { return showBuffer(DU); }

  /// Draw a frame and show it, with a buffer of any size: `draw(gfx)` is called
  /// once per band on white, in whole-screen coordinates, and the refresh comes
  /// once at the end.
  ///
  ///   panel.render(lcd, [](TinyGFX& g) { g.drawString("Hello", 10, 10); });
  template <class G, class F>
  bool render(G& gfx, F draw) { return render(gfx, draw, 0, 0, _width, _height); }
  /// The same without the flash, as displayFast().
  template <class G, class F>
  bool renderFast(G& gfx, F draw) { return renderFast(gfx, draw, 0, 0, _width, _height); }

  /// The same for a part of the screen: x, y, width, height. The rest stays as it
  /// is. On the glass its columns are rounded out to multiples of 8, so draw the
  /// scene as for the whole screen.
  template <class G, class F>
  bool render(G& gfx, F draw, int16_t x, int16_t y, int16_t w, int16_t h) {
    Call<G, F> call = {&gfx, &draw};
    return showPart(gfx, &Call<G, F>::go, &call, x, y, w, h, GC16);
  }
  template <class G, class F>
  bool renderFast(G& gfx, F draw, int16_t x, int16_t y, int16_t w, int16_t h) {
    Call<G, F> call = {&gfx, &draw};
    return showPart(gfx, &Call<G, F>::go, &call, x, y, w, h, DU);
  }

  /// Is the panel still refreshing? display() may be called all the same; it
  /// waits. True as well when it does not answer.
  bool busy() const {
    uint16_t engines = 0;
    _failed = false;
    return !readRegister(REG_ENGINES, &engines) || engines != 0;
  }

  /// Wait for the refresh to end. False when that never happens
  /// (TINYGFX_EPD_TIMEOUT).
  bool waitIdle() const {
    const uint32_t start = millis();
    while (busy()) {
      if (_failed || (uint32_t)(millis() - start) >= (uint32_t)TINYGFX_EPD_TIMEOUT) return false;
      delay(1);
    }
    return true;
  }

  /// true: sleep. **The picture stays.** Waits for a refresh that is still going
  /// on. false: wake up again, which needs RST connected; the next refresh clears
  /// the glass first.
  bool setSleep(bool sleep) {
    if (!sleep) return wake();
    return waitIdle() && command(0x0003);
  }

 private:
  /// The waveforms, by their number in the controller's flash. Times at 25 C.
  enum Mode : uint8_t {
    INIT = 0,  // to white, whatever was there: 2 s
    DU = 1,    // black and white only, no flash: 0.26 s
    GC16 = 2,  // sixteen greys, with a flash: 0.45 s
  };
  enum : uint16_t {
    REG_PACKED_WRITE = 0x0004,   // I80CPCR: arguments follow a command as they are
    REG_IMAGE_ADDRESS = 0x0208,  // LISAR: where a picture is loaded to
    REG_ENGINES = 0x1224,        // LUTAFSR: 0 when no refresh is going on
  };

  /// Both corners included, in pixels of the glass.
  struct Rect {
    int16_t x0, y0, x1, y1;
    bool empty() const { return x0 > x1 || y0 > y1; }
    /// The controller takes pixels by fours. Eight, as others have seen it hang on
    /// refreshes that stay within four.
    void roundOut() { x0 = (int16_t)(x0 & ~7); x1 = (int16_t)(x1 | 7); }
  };

  template <class G, class F>
  struct Call {
    G* gfx;
    F* draw;
    static void go(void* self) { Call& c = *static_cast<Call*>(self); (*c.draw)(*c.gfx); }
  };

  // ---- the buffer -------------------------------------------------------

  /// 0 black to 15 white. Red, green and blue as they are in RGB565, which
  /// already counts green twice: 0 to 125, and 63 becomes 8.
  static uint8_t grey(uint16_t c) {
    const uint8_t sum = (uint8_t)((c >> 11) + ((c >> 5) & 0x3F) + (c & 0x1F));
    return (uint8_t)((uint16_t)(sum * 123 + 512) >> 10);  // sum * 15 / 125, rounded
  }

  /// Two corners as drawn, turned into the same rectangle on the glass. Rotation
  /// 1 is a quarter turn clockwise, as on a colour panel.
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

  uint8_t* at(int16_t x, int16_t y) const {
    return _buf + (size_t)(y - _originY) * (size_t)_stride + (size_t)((x - _originX) >> 1);
  }

  /// Leave what the buffer holds of it. False when that is nothing.
  bool cut(Rect& r) const {
    if (r.x0 < _clip.x0) r.x0 = _clip.x0;
    if (r.y0 < _clip.y0) r.y0 = _clip.y0;
    if (r.x1 > _clip.x1) r.x1 = _clip.x1;
    if (r.y1 > _clip.y1) r.y1 = _clip.y1;
    return !r.empty();
  }

  /// The left one of two pixels is in the upper half of the byte.
  void fill(Rect r, uint8_t g) {
    if (!cut(r)) return;
    touch(r);
    const uint8_t both = (uint8_t)(g * 0x11);
    const int16_t from = (int16_t)((r.x0 + 1) >> 1);  // bytes that are filled whole
    const int16_t to = (int16_t)((r.x1 + 1) >> 1);
    uint8_t* row = at((int16_t)(from << 1), r.y0);
    for (int16_t y = r.y0; y <= r.y1; ++y, row += _stride) {
      uint8_t* p = row;
      if (r.x0 & 1) p[-1] = (uint8_t)((p[-1] & 0xF0) | g);
      for (int16_t n = from; n < to; ++n) *p++ = both;
      if (!(r.x1 & 1)) *p = (uint8_t)((*p & 0x0F) | (both & 0xF0));
    }
  }

  /// The next pixel of the window. Along a row it is one step on the glass, in one
  /// of four directions.
  void put(uint8_t g) {
    if (_gx >= _clip.x0 && _gx <= _clip.x1 && _gy >= _clip.y0 && _gy <= _clip.y1) {
      uint8_t* p = at(_gx, _gy);
      *p = (_gx & 1) ? (uint8_t)((*p & 0xF0) | g) : (uint8_t)((*p & 0x0F) | (g << 4));
    }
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

  bool whole() const { return _bufRows == _natH; }
  Rect glass() const { return {0, 0, (int16_t)(_natW - 1), (int16_t)(_natH - 1)}; }
  static Rect nothing() { return {INT16_MAX, INT16_MAX, -1, -1}; }

  /// Let the buffer stand for this part of the glass. One for the whole screen
  /// stays that, and only the drawing is kept inside the part.
  void aim(const Rect& r) {
    _clip = r;
    if (whole()) return;
    _originX = r.x0;
    _originY = r.y0;
    _stride = (int16_t)((r.x1 - r.x0 + 1) >> 1);
  }
  void home() {
    _originX = _originY = 0;
    _stride = (int16_t)(_natW >> 1);
    _clip = {0, 0, (int16_t)(_natW - 1), (int16_t)(_bufRows - 1)};
  }

  // ---- pictures ---------------------------------------------------------

  /// Wait for the refresh before. After a reset what the controller has in memory
  /// is not what is on the glass, which is what the INIT waveform is for.
  bool start() {
    if (!waitIdle()) return false;
    if (_known) return true;
    if (!load(glass(), INIT) || !refresh(glass(), INIT) || !waitIdle()) return false;
    _changed = glass();  // of a buffer kept through sleep, all is news
    return _known = true;
  }

  bool showBuffer(Mode mode) {
    if (!whole() || !start()) return false;
    Rect r = mode == GC16 ? glass() : _changed;
    if (r.empty()) return true;
    r.roundOut();
    if (!load(r, mode) || !refresh(r, mode)) return false;
    _changed = nothing();
    return true;
  }

  /// One loop however many drawing functions the sketch has.
  bool showPart(TinyGFX& gfx, void (*draw)(void*), void* ctx, int16_t x, int16_t y, int16_t w, int16_t h, Mode mode) {
    if (x < 0) { w = (int16_t)(w + x); x = 0; }
    if (y < 0) { h = (int16_t)(h + y); y = 0; }
    if (w > (int16_t)(_width - x)) w = (int16_t)(_width - x);
    if (h > (int16_t)(_height - y)) h = (int16_t)(_height - y);
    if (w <= 0 || h <= 0) return true;  // nothing of it is on the screen
    Rect part = onGlass(x, y, (int16_t)(x + w - 1), (int16_t)(y + h - 1));
    part.roundOut();
    if (!start()) return false;

    // A narrow part gets more rows out of the same buffer.
    int32_t rows = _natH;
    if (!whole()) rows = (int32_t)_bufRows * _natW / (part.x1 - part.x0 + 1);
    const bool all = part.x1 - part.x0 + 1 == _natW && part.y1 - part.y0 + 1 == _natH;
    const Rect before = all ? nothing() : _changed;
    bool ok = true;
    for (int32_t top = part.y0; ok && top <= part.y1; top += rows) {
      Rect band = part;
      band.y0 = (int16_t)top;
      if (top + rows <= part.y1) band.y1 = (int16_t)(top + rows - 1);
      aim(band);
      clearBuffer();
      const Rect d = asDrawn(band);
      gfx.setClipRect(d.x0, d.y0, (int16_t)(d.x1 - d.x0 + 1), (int16_t)(d.y1 - d.y0 + 1));
      draw(ctx);
      ok = load(band, mode);
    }
    gfx.resetClipRect();
    home();
    if (!ok || !refresh(part, mode)) return false;
    _changed = before;  // the part itself has been sent
    return true;
  }

  /// Copy this part of the buffer into the controller's memory.
  bool load(const Rect& r, Mode mode) {
    const uint16_t area[5] = {0x0120,  // big endian, four bits a pixel, not turned
                              (uint16_t)r.x0, (uint16_t)r.y0,
                              (uint16_t)(r.x1 - r.x0 + 1), (uint16_t)(r.y1 - r.y0 + 1)};
    if (!command(0x0021, area, 5)) return false;
    for (int16_t y = r.y0; y <= r.y1; ++y) {
      if (!open(0x0000, _freq)) return false;
      const uint8_t* p = at(r.x0, y);
      uint16_t left = (uint16_t)(area[3] >> 1);
      while (left) {
        uint8_t out[64];  // transfer() writes what it reads over what it sent
        const uint8_t n = left < sizeof(out) ? (uint8_t)left : (uint8_t)sizeof(out);
        for (uint8_t i = 0; i < n; ++i) {
          if (mode == INIT) out[i] = 0xFF;
          else if (mode == DU) out[i] = (uint8_t)(((*p++ >> 3) & 0x11) * 15);  // 8 and up is white
          else out[i] = *p++;
        }
        _spi->transfer(out, n);
        left = (uint16_t)(left - n);
      }
      close();
    }
    return command(0x0022);
  }

  bool refresh(const Rect& r, Mode mode) {
    const uint16_t area[5] = {(uint16_t)r.x0, (uint16_t)r.y0,
                              (uint16_t)(r.x1 - r.x0 + 1), (uint16_t)(r.y1 - r.y0 + 1), mode};
    return command(0x0034, area, 5);
  }

  bool wake() {
    pinMode(_cs, OUTPUT);
    digitalWrite(_cs, HIGH);
    pinMode(_busy, INPUT_PULLUP);
    if (_rst >= 0) {
      pinMode(_rst, OUTPUT);
      digitalWrite(_rst, LOW);
      delay(10);
      digitalWrite(_rst, HIGH);
      delay(200);  // it loads its program from flash
    }
    _failed = false;
    _known = false;

    // It says how wide and how high it is, and where its picture is in memory, the
    // lower half first. All zeros or all ones: MISO is not connected.
    uint16_t info[4];
    if (!command(0x0001) || !command(0x0302) || !read(info, 4)) return false;
    if (info[0] == 0 || info[0] == 0xFFFF) return false;
    return writeRegister(REG_PACKED_WRITE, 1) &&
           writeRegister(REG_IMAGE_ADDRESS, info[2]) &&
           writeRegister(REG_IMAGE_ADDRESS + 2, info[3]);
  }

  // ---- words ------------------------------------------------------------

  /// Wait for BUSY to go high. Once it has not, nothing more is sent until the
  /// next call from outside: one timeout, not one for every word.
  bool ready() const {
    const uint32_t start = millis();
    while (!_failed && digitalRead(_busy) == LOW) {
      // Between words it is a matter of microseconds, so no sleeping yet.
      const uint32_t waited = (uint32_t)(millis() - start);
      if (waited >= (uint32_t)TINYGFX_EPD_TIMEOUT) _failed = true;
      else if (waited >= 10) delay(1);
    }
    return !_failed;
  }

  bool open(uint16_t kind, uint32_t freq) const {
    if (!ready()) return false;
    _spi->beginTransaction(SPISettings(freq, MSBFIRST, SPI_MODE0));
    digitalWrite(_cs, LOW);
    _spi->transfer16(kind);
    if (ready()) return true;
    close();
    return false;
  }
  void close() const {
    digitalWrite(_cs, HIGH);
    _spi->endTransaction();
  }

  bool word(uint16_t kind, uint16_t value) const {
    if (!open(kind, _freq)) return false;
    _spi->transfer16(value);
    close();
    return true;
  }

  bool command(uint16_t cmd, const uint16_t* args = nullptr, uint8_t count = 0) const {
    if (!word(0x6000, cmd)) return false;
    for (; count > 0; --count) {
      if (!word(0x0000, *args++)) return false;
    }
    return true;
  }

  bool read(uint16_t* words, uint8_t count) const {
    if (!open(0x1000, 2000000UL)) return false;
    _spi->transfer16(0);  // the first word is not an answer
    const bool ok = ready();
    for (; ok && count > 0; --count) *words++ = _spi->transfer16(0);
    close();
    return ok;
  }

  bool writeRegister(uint16_t reg, uint16_t value) const {
    const uint16_t args[2] = {reg, value};
    return command(0x0011, args, 2);
  }
  bool readRegister(uint16_t reg, uint16_t* value) const {
    return command(0x0010, &reg, 1) && read(value, 1);
  }

  SPIClass* _spi;
  uint8_t* _buf;
  uint32_t _freq;
  int16_t _natW;
  int16_t _natH;
  int16_t _bufRows;  // of the whole width
  int16_t _cs;
  int16_t _busy;
  int16_t _rst;
  // Where the first byte of the buffer is on the glass, and what is drawn.
  int16_t _originX;
  int16_t _originY;
  int16_t _stride;
  Rect _clip;
  Rect _changed = nothing();  // since the last display() or displayFast()
  uint16_t _xs = 0;
  uint16_t _xe = 0;
  uint16_t _cx = 0;
  uint16_t _cy = 0;
  int16_t _gx = 0;  // the same pixel, on the glass
  int16_t _gy = 0;
  uint8_t _rotation = 0;
  bool _known = false;  // the controller knows what is on the glass
  mutable bool _failed = false;
};
