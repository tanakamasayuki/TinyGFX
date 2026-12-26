// TinyGFX - flicker-free drawing on a color panel, without a buffer for the whole screen
//
//   #include <TinyGFX/Bands.h>
//
//   TinyGFXPanelST7789_240x240 panel(bus, /*rst*/ 2);
//   TinyGFX lcd(panel);
//   uint16_t buffer[240 * 8];                      // 8 rows: 3,840 bytes
//   TinyGFXBands bands(panel, buffer);
//
//   void drawMain(TinyGFX& g) { g.fillCircle(120, 120, 50, TFT_CYAN); }
//
//   lcd.begin();                                   // and lcd.setRotation(), lcd.setFont(), ...
//   bands.render(lcd, drawMain);                   // the whole screen
//   bands.render(lcd, drawMain, 70, 70, 101, 101); // only this part of it
//
// The screen is split into horizontal bands. Each is drawn into the buffer and sent.
// So the drawing function runs once per band, always in coordinates of the whole
// screen and on black; what falls outside the band is dropped. It should only draw.
//
// SSD1306 / SH1106, e-paper and AMOLED panels have a render() of their own, called the
// same way: panel.render(lcd, drawMain).
#pragma once
#include <stddef.h>
#include <stdint.h>

#include "Gfx.h"
#include "MemoryTarget.h"
#include "Target.h"

class TinyGFXBands {
 public:
  /// `buffer` is an array of at least one row of the screen. More rows are faster.
  template <size_t N>
  TinyGFXBands(TinyGFXTarget& panel, uint16_t (&buffer)[N]) : TinyGFXBands(panel, buffer, N) {}

  /// The same for memory that is not an array, with the number of pixels it holds.
  TinyGFXBands(TinyGFXTarget& panel, uint16_t* buffer, uint32_t pixels)
      : _panel(&panel), _mem(buffer, panel.width(), panel.height()), _pixels(pixels) {}

  /// Give it a buffer that is only there once setup() runs, such as the PSRAM of an
  /// ESP32. With nullptr, render() draws nothing and returns false.
  ///
  ///     TinyGFXBands bands(panel, nullptr, 0);
  ///     bands.setBuffer((uint16_t*)ps_malloc(320UL * 240 * 2), 320UL * 240);   // in setup()
  void setBuffer(uint16_t* buffer, uint32_t pixels) {
    _mem.setBuffer(buffer);
    _pixels = pixels;
  }

  /// Draw the screen with `draw(lcd)`: a function by its name, or a lambda. `lcd` is the
  /// one that draws straight to the panel, or a TinyGFXPrint; its font and colors are
  /// used. False when the buffer does not hold a single row.
  template <class G, class F>
  bool render(G& lcd, F draw) {
    Call<G, F> call = {&lcd, &draw};
    return run(lcd, &Call<G, F>::go, &call, 0, 0, _panel->width(), _panel->height());
  }

  /// Only a part of the screen: x, y, width, height. The rest is not sent and stays as
  /// it is. A part narrower than the screen gets more rows out of the same buffer.
  template <class G, class F>
  bool render(G& lcd, F draw, int16_t x, int16_t y, int16_t w, int16_t h) {
    Call<G, F> call = {&lcd, &draw};
    return runPart(lcd, &Call<G, F>::go, &call, x, y, w, h);
  }

 protected:
  /// Not a template, so that another drawing function costs a call and not another loop.
  bool run(TinyGFX& lcd, void (*draw)(void*), void* ctx, int16_t x, int16_t y, int16_t w, int16_t h) {
    int16_t rows = rowsOf(w, h);
    if (rows == 0) return false;
    _mem.setSize(_panel->width(), _panel->height());
    _mem.setBufferColumns(x, w);
    TinyGFXTarget& was = lcd.setTarget(_mem);
    _panel->beginTransaction();
    while (h > 0) {
      if (rows > h) rows = h;
      _mem.setBufferRegion(y, rows);
      if (_clear) _mem.fillBuffer(_background);
      lcd.setClipRect(x, y, w, rows);
      draw(ctx);
      _panel->setWindow((uint16_t)x, (uint16_t)y, (uint16_t)(x + w - 1), (uint16_t)(y + rows - 1));
      _panel->writePixels(_mem.buffer(), (uint32_t)(uint16_t)w * (uint32_t)(uint16_t)rows);
      y = (int16_t)(y + rows);
      h = (int16_t)(h - rows);
    }
    _panel->endTransaction();
    lcd.setTarget(was);
    lcd.resetClipRect();
    return true;
  }

  /// How many rows of `w` pixels the buffer holds, up to `h`. By subtraction, because
  /// a divide instruction cannot be assumed.
  int16_t rowsOf(int16_t w, int16_t h) const {
    int16_t rows = 0;
    if (w <= 0 || _mem.buffer() == nullptr) return 0;
    for (uint32_t left = _pixels; left >= (uint16_t)w && rows < h; left -= (uint16_t)w) ++rows;
    return rows;
  }

  TinyGFXTarget* _panel;
  TinyGFXMemoryTarget _mem;
  uint32_t _pixels;
  uint16_t _background = 0;
  bool _clear = true;

 private:
  template <class G, class F>
  struct Call {
    G* lcd;
    F* draw;
    static void go(void* self) { Call& c = *static_cast<Call*>(self); (*c.draw)(*c.lcd); }
  };

  /// Cut to the screen first. Apart from run(), so that a sketch that only draws whole
  /// frames does not carry it.
  bool runPart(TinyGFX& lcd, void (*draw)(void*), void* ctx, int16_t x, int16_t y, int16_t w, int16_t h) {
    if (x < 0) { w = (int16_t)(w + x); x = 0; }
    if (y < 0) { h = (int16_t)(h + y); y = 0; }
    if (w > (int16_t)(_panel->width() - x)) w = (int16_t)(_panel->width() - x);
    if (h > (int16_t)(_panel->height() - y)) h = (int16_t)(_panel->height() - y);
    if (w <= 0 || h <= 0) return true;  // nothing of it is on the screen
    return run(lcd, draw, ctx, x, y, w, h);
  }
};
