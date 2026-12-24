// TinyGFX - a colour panel drawn in bands: no flicker, no full framebuffer
//
// Put this around a colour panel and it is used the way a monochrome one with
// a small buffer is: the same `lcd`, the same call, the same function to draw.
//
//   uint16_t band[160 * 8];                              // 8 rows at a time
//   TinyGFXBands<TinyGFXPanelST7735_160x80> panel(band, bus, /*rst*/ 8);
//   TinyGFX lcd(panel);
//
//   panel.render(lcd, drawMain);                         // void drawMain(TinyGFX& g)
//   panel.render(lcd, drawMain, 68, 50, 64, 16);         // this part of it only
//   lcd.fillRect(0, 0, 4, 4, TFT_RED);                   // still straight to the panel
//
// The function runs once per band, always in whole-screen coordinates; what
// falls outside the band is dropped. Not including this header links not one
// byte of it.
//
// RAM needed = screen width * band rows * 2 bytes, supplied by the caller. A
// part narrower than the screen gets more rows out of the same buffer.
#pragma once
#include <stdint.h>

#include "Gfx.h"
#include "Target.h"

template <class Panel>
class TinyGFXBands : public Panel {
 public:
  /// The buffer first, then whatever the panel itself takes. The size of the
  /// array is worked out here.
  template <uint32_t N, class... Args>
  explicit TinyGFXBands(uint16_t (&band)[N], TinyGFXBus& bus, Args... args)
      : Panel(bus, args...), _buf(band), _pixels(N) {}
  /// The same for a buffer that is not an array, such as one from malloc().
  template <class... Args>
  TinyGFXBands(uint16_t* band, uint32_t pixels, TinyGFXBus& bus, Args... args)
      : Panel(bus, args...), _buf(band), _pixels(pixels) {}

  /// Draw a whole frame and send it: `draw(gfx)` is called once per band, on a
  /// black ground. Returns false when the buffer cannot hold a single row.
  template <class G, class F>
  bool render(G& gfx, F draw) { return render(gfx, draw, 0, 0, this->_width, this->_height); }

  /// The same for a part of the screen: only the pixels inside it are sent.
  /// The way to change a value without a flicker and without drawing the rest.
  template <class G, class F>
  bool render(G& gfx, F draw, int16_t x, int16_t y, int16_t w, int16_t h) {
    Call<G, F> call = {&gfx, &draw};
    return run(gfx, &Call<G, F>::go, &call, x, y, w, h);
  }

  void setWindow(uint16_t xs, uint16_t ys, uint16_t xe, uint16_t ye) override {
    if (_rows == 0) { Panel::setWindow(xs, ys, xe, ye); return; }
    _xs = xs; _xe = xe;
    _cx = xs; _cy = ys;
  }
  void writeColor(uint16_t color, uint32_t count) override {
    if (_rows == 0) { Panel::writeColor(color, count); return; }
    while (count--) put(color);
  }
  void writePixels(const uint16_t* data, uint32_t count) override {
    if (_rows == 0) { Panel::writePixels(data, count); return; }
    while (count--) put(*data++);
  }
  void fillRect(uint16_t x, uint16_t y, uint16_t w, uint16_t h, uint16_t color) override {
    if (_rows == 0) { Panel::fillRect(x, y, w, h, color); return; }
    // The clip is the band's own unless the drawing function set another.
    int16_t x0 = (int16_t)(x - _x0);
    int16_t y0 = (int16_t)(y - _y0);
    int16_t x1 = (int16_t)(x0 + w);
    int16_t y1 = (int16_t)(y0 + h);
    if (x0 < 0) x0 = 0;
    if (y0 < 0) y0 = 0;
    if (x1 > _cols) x1 = _cols;
    if (y1 > _rows) y1 = _rows;
    for (; y0 < y1; ++y0) {
      uint16_t* row = &_buf[(uint32_t)(uint16_t)y0 * (uint16_t)_cols];
      for (int16_t i = x0; i < x1; ++i) row[i] = color;
    }
  }
  // Nothing goes over the bus while a band is being drawn, so an SD card on the
  // same one can be read from the drawing function.
  void beginTransaction() override { if (_rows == 0) Panel::beginTransaction(); }
  void endTransaction() override { if (_rows == 0) Panel::endTransaction(); }

 private:
  template <class G, class F>
  struct Call {
    G* gfx;
    F* draw;
    static void go(void* self) { Call& c = *static_cast<Call*>(self); (*c.draw)(*c.gfx); }
  };

  /// Not a template on the callable: a second drawing function costs a call,
  /// not another copy of the loop.
  bool run(TinyGFX& gfx, void (*draw)(void*), void* ctx, int16_t x, int16_t y, int16_t w, int16_t h) {
    if (x < 0) { w = (int16_t)(w + x); x = 0; }
    if (y < 0) { h = (int16_t)(h + y); y = 0; }
    if (w > (int16_t)(this->_width - x)) w = (int16_t)(this->_width - x);
    if (h > (int16_t)(this->_height - y)) h = (int16_t)(this->_height - y);
    if (w <= 0 || h <= 0) return true;  // nothing of it is on the screen
    // By subtraction: a divide instruction cannot be assumed.
    int16_t rows = 0;
    for (uint32_t left = _pixels; left >= (uint16_t)w && rows < h; left -= (uint16_t)w) ++rows;
    if (rows == 0) return false;
    _x0 = x;
    _cols = w;
    while (h > 0) {
      if (rows > h) rows = h;
      _y0 = y;
      _rows = rows;
      gfx.setClipRect(x, y, w, rows);
      fillRect((uint16_t)x, (uint16_t)y, (uint16_t)w, (uint16_t)rows, 0);
      draw(ctx);
      _rows = 0;
      Panel::beginTransaction();
      Panel::setWindow((uint16_t)x, (uint16_t)y, (uint16_t)(x + w - 1), (uint16_t)(y + rows - 1));
      Panel::writePixels(_buf, (uint32_t)(uint16_t)w * (uint16_t)rows);
      Panel::endTransaction();
      y = (int16_t)(y + rows);
      h = (int16_t)(h - rows);
    }
    gfx.resetClipRect();
    return true;
  }

  void put(uint16_t color) {
    const uint16_t x = (uint16_t)(_cx - _x0);
    const uint16_t y = (uint16_t)(_cy - _y0);
    if (x < (uint16_t)_cols && y < (uint16_t)_rows) _buf[(uint32_t)y * (uint16_t)_cols + x] = color;
    if (_cx >= _xe) { _cx = _xs; ++_cy; } else { ++_cx; }
  }

  uint16_t* _buf;
  uint32_t _pixels;
  // The part of the screen the buffer stands for. No rows: not drawing in it.
  int16_t _x0 = 0;
  int16_t _y0 = 0;
  int16_t _cols = 0;
  int16_t _rows = 0;
  uint16_t _xs = 0;
  uint16_t _xe = 0;
  uint16_t _cx = 0;
  uint16_t _cy = 0;
};
