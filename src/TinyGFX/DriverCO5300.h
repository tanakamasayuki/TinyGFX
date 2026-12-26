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
#include "DriverBuffered.h"

class TinyGFXDriverCO5300 : public TinyGFXDriverBuffered {
 public:
  /// `buffer` is `w * h` pixels for the whole screen. With less, give the rows it
  /// holds as `bufferRows`, 2 or more, and draw with render(). `w` and `h` are even.
  TinyGFXDriverCO5300(TinyGFXBus& bus, uint16_t* buffer, int16_t w, int16_t h, int16_t rst = -1,
                      int16_t bufferRows = 0)
      : TinyGFXDriverBuffered(w, h, bufferRows), _bus(&bus), _buf(buffer), _rst(rst) {}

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

  // ---- drawing, into the buffer -----------------------------------------

  void writeColor(uint16_t color, uint32_t count) override {
    while (count--) put(color);
  }
  void writePixels(const uint16_t* data, uint32_t count) override {
    while (count--) put(*data++);
  }
  void fillRect(uint16_t x, uint16_t y, uint16_t w, uint16_t h, uint16_t color) override {
    fill(onGlass((int16_t)x, (int16_t)y, (int16_t)(x + w - 1), (int16_t)(y + h - 1)), color);
  }

  // ---- showing it -------------------------------------------------------

  /// Send what has been drawn since the last time. False when the buffer is only a
  /// band: use render().
  bool display() {
    if (!whole()) return false;
    Rect r = _changed;
    _changed = nothing();
    if (r.empty()) return true;
    roundOut(r);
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
  /// To whole pairs. The offset is even, so they are pairs for the controller too.
  static void roundOut(Rect& r) {
    r.x0 = (int16_t)(r.x0 & ~1); r.x1 = (int16_t)(r.x1 | 1);
    r.y0 = (int16_t)(r.y0 & ~1); r.y1 = (int16_t)(r.y1 | 1);
  }

  void fill(Rect r, uint16_t color) {
    if (!cut(r)) return;
    touch(r);
    const int16_t w = r.width();
    uint16_t* row = _buf + at(r.x0, r.y0);
    for (int16_t y = r.y0; y <= r.y1; ++y, row += _stride) {
      for (int16_t i = 0; i < w; ++i) row[i] = color;
    }
  }
  void put(uint16_t color) {
    if (inBuffer()) _buf[at(_gx, _gy)] = color;
    step();
  }

  bool showPart(TinyGFX& gfx, void (*draw)(void*), void* ctx, int16_t x, int16_t y, int16_t w, int16_t h) {
    Rect part = partOf(x, y, w, h);
    if (part.empty()) return true;  // nothing of it is on the screen
    roundOut(part);
    return eachBand(gfx, draw, ctx, part, 0x0000, 2, [this](const Rect& band) { send(band); return true; });
  }

  // ---- the wire ---------------------------------------------------------

  void send(const Rect& r) {
    const uint16_t w = (uint16_t)r.width();
    const uint16_t h = (uint16_t)r.height();
    window(r);
    const uint16_t* row = _buf + at(r.x0, r.y0);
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
  int16_t _rst;
  int16_t _offX = 0;
  int16_t _offY = 0;
  uint32_t _sleptAt = 0;
  uint8_t _brightness = 128;
  bool _bgr = false;
};
