// TinyGFX - the shared half of every page-addressed 1bpp panel
//
// SSD1306, SH1106, SSD1309 and the ST7565 family all lay their memory out the
// same way: **one byte is eight vertical pixels**, the screen is a stack of
// 8-row "pages", and the controller is written a page at a time.
//
// That layout, not the fact that they are monochrome, is what they share. A
// Sharp Memory LCD is monochrome too but packs eight *horizontal* pixels per
// byte, which makes it as different from an SSD1306 as an RGB565 TFT is - it
// would want its own base, not this one.
//
// Two things follow from the layout, and both live here.
//
//   1. **A framebuffer is required.** The GRAM cannot be read back and only
//      writes whole pages, so arbitrary drawing means keeping the bits
//      locally. That is 1,024 bytes for 128x64, supplied by the caller -
//      nothing is allocated here.
//   2. **Transfers are deferred.** Pushing 1 KB after every draw is out of the
//      question, so the panel tracks which pages changed and display() sends
//      only those.
//
// The drawing API stays RGB565; this is where it collapses to 1bpp, with
// "non-zero lights up". Colour depth is deliberately not abstracted in the
// core (docs/DESIGN.md).
//
// Rotation is done by indexing the buffer rather than in the controller: none
// of these parts has a 90-degree rotation, so there is no MADCTL to lean on.
//
// **What a controller has to supply for itself is init() and display().** They
// are not virtual: a sketch calls display() on the concrete panel it declared,
// never through a TinyGFXTarget*, so each panel simply has its own and nobody
// pays for a vtable slot. The page-addressing commands genuinely differ - an
// SSD1306 can be handed a column and page *range* (0x21 / 0x22) and then
// streamed, while an SH1106 has no such command and needs its cursor set per
// page - so this is a real difference, not boilerplate worth folding away.
#pragma once
#include <stdint.h>

// Take over fillRect and paint whole bytes, instead of letting the base class
// go through the address window and set one bit per pixel.
//
// Eight vertical pixels share a byte here, so this is most of the work for
// every rectangle, every span of a circle or a triangle, the background cell
// behind text, and every run of every glyph. It saves roughly 6ms of the ~30ms
// it takes to clear and push a 128x64 frame - the I2C transfer is the bigger
// half and this does not touch it.
//
// Set to 0 to get the flash back: 192 bytes on a CH32V003 (measured
// 2026-12-10), 596 on AVR (measured 2026-08-29). Drawing then goes back to
// one bit at a time.
#ifndef TINYGFX_MONO_FAST_FILL
#define TINYGFX_MONO_FAST_FILL 1
#endif

// Say here how many pages the buffer holds, the same number as the panel is
// given (0: the whole screen), and the code for the other case is left out:
// about 80 to 130 bytes on a CH32V003, 120 to 210 on AVR. Before the panel's
// #include. begin() returns false when the two numbers do not agree.
//
//   #define TINYGFX_MONO_BUFFER_PAGES 1

#include "Target.h"
#include "Progmem.h"

class TinyGFXDriverPaged : public TinyGFXTarget {
 public:
  /// Where column 0 of the picture sits in the controller's memory.
  ///
  /// Derived by the driver as "the glass sits centred in RAM", which is right
  /// for every module measured but one. **Set it when the picture comes out
  /// shifted sideways with a stripe of rubbish down an edge** - that is what
  /// this looks like when it is wrong (docs/GLOSSARY.md 4).
  void setColumnOffset(uint8_t columns) { _col0 = columns; }
  uint8_t columnOffset() const { return _col0; }

  void setRotation(uint8_t r) override {
    _rotation = (uint8_t)(r & 3);
    if (_rotation & 1) { _width = _natH; _height = _natW; }
    else               { _width = _natW; _height = _natH; }
  }

  void setWindow(uint16_t xs, uint16_t ys, uint16_t xe, uint16_t ye) override {
    _xs = xs; _ys = ys; _xe = xe; _ye = ye;
    _cx = xs; _cy = ys;
  }
  void writeColor(uint16_t color, uint32_t count) override {
    // Only drawPixel and a hand-driven setAddrWindow reach this now; solid
    // rectangles go through fillRect below.
    const bool on = (color != 0);
    while (count--) put(on);
  }
  void writePixels(const uint16_t* data, uint32_t count) override {
    while (count--) put(*data++ != 0);
  }
  // Deliberately empty, and not an oversight.
  //
  // TinyGFX::startWrite() calls this before a drawing burst, but a paged panel
  // puts nothing on the bus while drawing - every primitive lands in the local
  // framebuffer and only display() sends anything. Opening an SPI transaction
  // here would hold CS low for the whole of the drawing arithmetic, which is
  // exactly what a bus shared with an SD card must not do.
  //
  // The bus traffic that does exist - init(), display(), and the one-off
  // commands - opens its own transaction. See cmd() below.
  void beginTransaction() override {}
  void endTransaction() override {}

#if TINYGFX_MONO_FAST_FILL
  /// Fill a rectangle a byte at a time instead of a bit at a time.
  ///
  /// Whatever the rotation, an axis-aligned logical rectangle is still an
  /// axis-aligned rectangle in the buffer, so map the two corners and fill
  /// that. Within a page the covered rows become one mask, and every column
  /// in the run shares it.
  void fillRect(uint16_t x, uint16_t y, uint16_t w, uint16_t h, uint16_t color) override {
    const bool on = (color != 0);
    int16_t ax;
    int16_t ay;
    int16_t bx;
    int16_t by;
    toBuffer((int16_t)x, (int16_t)y, &ax, &ay);
    toBuffer((int16_t)(x + w - 1), (int16_t)(y + h - 1), &bx, &by);
    if (ax > bx) { const int16_t t = ax; ax = bx; bx = t; }
    if (ay > by) { const int16_t t = ay; ay = by; by = t; }
    if (ax < 0) ax = 0;
    if (ay < 0) ay = 0;
    if (bx > (int16_t)(_natW - 1)) bx = (int16_t)(_natW - 1);
    if (by > (int16_t)(_natH - 1)) by = (int16_t)(_natH - 1);
    if (ax > bx || ay > by) return;

    for (int16_t yy = ay; yy <= by;) {
      const int16_t page = (int16_t)(yy >> 3);
      const int16_t pageTop = (int16_t)(page << 3);
      const int16_t lo = (int16_t)(yy - pageTop);
      int16_t hi = (int16_t)(by - pageTop);
      if (hi > 7) hi = 7;
      // Bits lo..hi set, without looping over them: keep the low end, drop
      // everything above hi.
      const uint8_t mask = (uint8_t)((uint8_t)(0xFFu << lo) & (uint8_t)(0xFFu >> (7 - hi)));
      int16_t slot = page;
      if (_bandPages != 0) {
        slot = (int16_t)(page - _pageFirst);
        if (slot < 0 || slot >= _bandPages) { yy = (int16_t)(pageTop + 8); continue; }
      }
      uint8_t* row = &_buf[(int32_t)slot * _natW];
      if (on) {
        for (int16_t xx = ax; xx <= bx; ++xx) row[xx] = (uint8_t)(row[xx] | mask);
      } else {
        const uint8_t clear = (uint8_t)~mask;
        for (int16_t xx = ax; xx <= bx; ++xx) row[xx] = (uint8_t)(row[xx] & clear);
      }
      // Dirty is tracked in buffer space, so mark the slot, not the screen page.
      if (slot < _dirtyLo) _dirtyLo = slot;
      if (slot > _dirtyHi) _dirtyHi = slot;
      yy = (int16_t)(pageTop + 8);
    }
  }
#endif  // TINYGFX_MONO_FAST_FILL

  /// Blit a vertically packed 1bpp bitmap straight into the buffer.
  ///
  /// **This is the reason the vertical layout exists.** One byte of the data
  /// is eight vertical pixels, which is exactly what one byte of this panel's
  /// buffer is - so when the two line up, the whole picture is a copy. No bit
  /// twiddling, no runs, no fillRect.
  ///
  /// Lining up means all of:
  ///
  ///   - `y` on a page boundary and `h` a whole number of pages
  ///   - rotation 0 (any other rotation is a different traversal)
  ///   - the rectangle inside the panel, and inside the band if there is one
  ///
  /// **Returns false when they do not hold, having drawn nothing** - fall back
  /// to `lcd.drawImage()`, which handles any position at any rotation. A
  /// splash screen or a fixed background hits the fast path; a sprite moving a
  /// pixel at a time does not, and should not use this.
  ///
  /// ```cpp
  /// if (!panel.pushVBitmap(0, 0, 128, 64, splashData)) {
  ///   lcd.drawImage(&splashRef, 0, 0);   // the general path: any position, any rotation
  /// }
  /// panel.display();
  /// ```
  ///
  /// Deliberately **not** virtual and not part of TinyGFXTarget: a colour panel
  /// has no such layout, and making it virtual would charge every panel for a
  /// vtable slot it can never use (the fillRect seam cost +40 B that way).
  ///
  /// The data is read with `tinygfx_rd8`, so on AVR it must be in PROGMEM -
  /// the same rule as fonts and `drawBitmap`.
  bool pushVBitmap(int16_t x, int16_t y, int16_t w, int16_t h, const uint8_t* data) {
    if (data == nullptr || w <= 0 || h <= 0) return false;
    if (_rotation != 0) return false;
    if ((y & 7) != 0 || (h & 7) != 0) return false;
    if (x < 0 || y < 0 || x + w > _natW || y + h > _natH) return false;

    const int16_t page0 = (int16_t)(y >> 3);
    const int16_t pages = (int16_t)(h >> 3);
    for (int16_t p = 0; p < pages; ++p) {
      int16_t slot = (int16_t)(page0 + p);
      if (_bandPages != 0) {
        slot = (int16_t)(slot - _pageFirst);
        if (slot < 0 || slot >= _bandPages) continue;  // not in this band
      }
      uint8_t* dst = &_buf[(int32_t)slot * _natW + x];
      const uint8_t* src = data + (int32_t)p * w;
      for (int16_t i = 0; i < w; ++i) dst[i] = tinygfx_rd8(&src[i]);
      if (slot < _dirtyLo) _dirtyLo = slot;
      if (slot > _dirtyHi) _dirtyHi = slot;
    }
    return true;
  }

  /// Which page the band buffer currently stands for. Only meaningful when the
  /// constructor was given a `bufferPages` smaller than the screen.
  ///
  /// This is how one of these panels is driven without a full framebuffer:
  /// point the band at a page, clear it, draw the whole scene with the clip set
  /// to that band, push it, move on. render() on the concrete panel does all of
  /// that for you; this is the long hand.
  ///
  /// ```cpp
  /// for (int16_t p = 0; p < 8; ++p) {
  ///   panel.setBandPage(p);
  ///   panel.clearBuffer();
  ///   lcd.setClipRect(0, p * 8, 128, 8);
  ///   drawScene(lcd);
  ///   panel.display();
  /// }
  /// lcd.resetClipRect();
  /// ```
  ///
  /// The trade is on the wire, not in RAM. Both ways push the same bytes for a
  /// full redraw, but a whole-screen buffer can push just the pages that
  /// changed, and a band cannot. docs/DESIGN.md has the numbers.
  void setBandPage(int16_t first) {
    _pageFirst = first;
    _dirtyLo = 32767;
    _dirtyHi = -1;
  }

  /// Clear the local buffer. The screen is untouched until display().
  void clearBuffer(bool on = false) {
    // However many pages the buffer actually holds - clearing the whole
    // screen's worth would run off the end of a band buffer.
    const int16_t pages = (_bandPages != 0) ? _bandPages : _pages;
    const int32_t n = (int32_t)_natW * pages;
    const uint8_t v = on ? 0xFF : 0x00;
    for (int32_t i = 0; i < n; ++i) _buf[i] = v;
    _dirtyLo = 0;
    _dirtyHi = (int16_t)(pages - 1);
  }

 protected:
  /// The loop behind render() in SSD1306 / SH1106: once per band, point the
  /// buffer at it, clear it, call `draw(gfx)`, push it. With a whole-screen
  /// buffer that is one round. A template, so a sketch that never calls
  /// render() pays nothing for it.
  ///
  /// `gfx`'s clip rectangle is left alone: there is no need to clip to the
  /// band, because the panel itself drops whatever falls outside it.
  template <class Panel, class G, class F>
  static void renderBands(Panel& panel, G& gfx, F& draw) {
    TinyGFXDriverPaged& self = panel;
    const int16_t step = (self._bandPages != 0) ? self._bandPages : self._pages;
    for (int16_t p = 0; p < self._pages; p = (int16_t)(p + step)) {
      self.setBandPage(p);
      self.clearBuffer();
      draw(gfx);
      panel.display();
    }
  }

  /// renderBands(), over pages [first, first + count) of the screen only, a
  /// page at a time. Nothing outside them is sent, so what is there stays -
  /// text from TinyGFXText, say. Separate from renderBands() so that render()
  /// without a range costs exactly what it did.
  ///
  /// **Only with a one-page buffer** (bufferPages 1); with any other it draws
  /// and sends nothing and returns false. That is what keeps it as small as
  /// the loop a sketch would write: one page drawn, one page sent, so nothing
  /// can spill past the range and there is no dirty range to cut back. A range
  /// past the bottom stops at the last page, and a negative first page starts
  /// at 0. The bool costs nothing when the caller ignores it.
  template <class Panel, class G, class F>
  static bool renderPageRange(Panel& panel, G& gfx, F& draw, int16_t first, int16_t count) {
    TinyGFXDriverPaged& self = panel;
    if (self._bandPages != 1) return false;
    const int16_t end = (int16_t)(first + count);
    if (first < 0) first = 0;
    for (int16_t p = first; p < end && p < self._pages; ++p) {
      self.setBandPage(p);
      self.clearBuffer();
      draw(gfx);
      panel.display();
    }
    return true;
  }

  /// The loop behind render() over a part of the screen, with any buffer. Only
  /// the pages the part touches are sent. With a whole-screen buffer the rest
  /// of the buffer stays as it is; with a smaller one the scene is drawn again
  /// a band at a time, over the whole of those pages.
  ///
  /// It is not a template on the callable: a second drawing function costs a
  /// call, not another copy of the loop.
  template <class Panel, class G, class F>
  static void renderPart(Panel& panel, G& gfx, F& draw, int16_t x, int16_t y, int16_t w, int16_t h) {
    Call<G, F> call = {&gfx, &draw};
    runPart(panel, gfx, &Call<G, F>::go, &call, x, y, w, h);
  }

  template <class G, class F>
  struct Call {
    G* gfx;
    F* draw;
    static void go(void* self) { Call& c = *static_cast<Call*>(self); (*c.draw)(*c.gfx); }
  };

  template <class Panel, class G>
  static void runPart(Panel& panel, G& gfx, void (*draw)(void*), void* ctx, int16_t x, int16_t y, int16_t w, int16_t h) {
    TinyGFXDriverPaged& self = panel;
    if (x < 0) { w = (int16_t)(w + x); x = 0; }
    if (y < 0) { h = (int16_t)(h + y); y = 0; }
    if (w > (int16_t)(self._width - x)) w = (int16_t)(self._width - x);
    if (h > (int16_t)(self._height - y)) h = (int16_t)(self._height - y);
    if (w <= 0 || h <= 0) return;  // nothing of it is on the screen
    int16_t ax;
    int16_t ay;
    int16_t bx;
    int16_t by;
    self.toBuffer(x, y, &ax, &ay);
    self.toBuffer((int16_t)(x + w - 1), (int16_t)(y + h - 1), &bx, &by);
    if (ay > by) { const int16_t t = ay; ay = by; by = t; }
    ay = (int16_t)(ay >> 3);
    by = (int16_t)(by >> 3);
    if (self._bandPages == 0) {
      gfx.setClipRect(x, y, w, h);
      gfx.fillRect(x, y, w, h, 0);
      draw(ctx);
      gfx.resetClipRect();
      panel.display();
      return;
    }
    for (; ay <= by; ay = (int16_t)(ay + self._bandPages)) {
      self.setBandPage(ay);
      self.clearBuffer();
      draw(ctx);
      if (self._dirtyHi > by - ay) self._dirtyHi = (int16_t)(by - ay);
      panel.display();
    }
  }

  /// `buffer` normally holds the whole screen: w * h / 8 bytes.
  ///
  /// Pass `bufferPages` to hand over less than that - `w * bufferPages` bytes -
  /// and drive the panel a band at a time with setBandPage(). One page is 8
  /// rows, so a 128x64 needs 128 bytes per page instead of 1,024 for the lot.
  /// `ramWidth` is how wide the controller's memory is, which is not always how
  /// wide the glass is: an SSD1306 has 128 columns and an SH1106 has 132. The
  /// column offset follows from the difference.
  TinyGFXDriverPaged(TinyGFXBus& bus, uint8_t* buffer, int16_t w, int16_t h, int16_t bufferPages,
                     int16_t ramWidth)
      : _bus(&bus), _buf(buffer), _natW(w), _natH(h) {
    _col0 = (ramWidth > w) ? (uint8_t)((ramWidth - w) / 2) : (uint8_t)0;
    _width = w;
    _height = h;
    _pages = (int16_t)(h >> 3);
    const int16_t band = (bufferPages > 0 && bufferPages < _pages) ? bufferPages : (int16_t)0;
#ifdef TINYGFX_MONO_BUFFER_PAGES
    if (band != _bandPages) _buf = nullptr;  // configOk() refuses it
#else
    _bandPages = band;
#endif
  }
  ~TinyGFXDriverPaged() = default;

  /// One command, in a transaction of its own. For a sketch calling
  /// invertDisplay() and friends outside any drawing burst.
  ///
  /// init() and display() do NOT use this - they open one transaction around
  /// the whole sequence instead, because SPI.beginTransaction() does not nest.
  void cmd(uint8_t c) {
    _bus->beginTransaction();
    _bus->writeCommand(c);
    _bus->endTransaction();
  }

  /// Is this panel set up in a way it can actually work with?
  ///
  /// Checked once, in init(), so that a mistake shows up as begin() returning
  /// false instead of as a corrupt picture or a write past the end of the
  /// buffer. None of it can be caught at compile time: the buffer is a pointer
  /// the sketch owns and the size comes from constructor arguments.
  bool configOk() const {
    if (_buf == nullptr) return false;
    if (_natW <= 0 || _natH <= 0) return false;
    if ((_natH & 7) != 0) return false;   // whole pages only - 8 rows to a byte
    if (_bandPages < 0 || _bandPages > _pages) return false;
    return true;
  }

  /// The multiplex ratio. **Derived, never configured**: it is the height minus
  /// one on every module measured (docs/GLOSSARY.md 4). Send a 64-row value to
  /// a 32-row panel and the picture is squeezed into half the glass.
  uint8_t multiplexRatio() const { return (uint8_t)(_natH - 1); }

  /// Logical coordinates to buffer coordinates. Rotation lives here: each step
  /// turns the picture a quarter clockwise, as MADCTL does on a colour panel.
  void toBuffer(int16_t x, int16_t y, int16_t* fx, int16_t* fy) const {
    switch (_rotation) {
      case 1:  *fx = (int16_t)(_natW - 1 - y); *fy = x;                        break;
      case 2:  *fx = (int16_t)(_natW - 1 - x); *fy = (int16_t)(_natH - 1 - y); break;
      case 3:  *fx = y;                        *fy = (int16_t)(_natH - 1 - x); break;
      default: *fx = x;                        *fy = y;                        break;
    }
  }

  /// Logical coordinates to a bit in the buffer. Out-of-range writes are dropped.
  void put(bool on) {
    const uint16_t x = _cx;
    const uint16_t y = _cy;
    // Advance to the next pixel up front, so an early return cannot desync it
    if (_cx >= _xe) { _cx = _xs; ++_cy; } else { ++_cx; }
    // Unsigned, so "below zero" and "past the edge" are the same comparison.
    if (x >= (uint16_t)_width || y >= (uint16_t)_height) return;

    int16_t fx;
    int16_t fy;
    toBuffer((int16_t)x, (int16_t)y, &fx, &fy);
    int16_t page = (int16_t)(fy >> 3);
    if (_bandPages != 0) {
      page = (int16_t)(page - _pageFirst);
      if (page < 0 || page >= _bandPages) return;  // outside the band
    }
    // 16 bits is enough: a page-addressed panel is at most a few hundred
    // pixels wide and eight pages tall, so the index cannot overflow.
    uint8_t* slot = &_buf[(int16_t)(page * _natW + fx)];
    const uint8_t mask = (uint8_t)(1u << (fy & 7));
    if (on) *slot = (uint8_t)(*slot | mask);
    else    *slot = (uint8_t)(*slot & (uint8_t)~mask);
    if (page < _dirtyLo) _dirtyLo = page;
    if (page > _dirtyHi) _dirtyHi = page;
  }

  TinyGFXBus* _bus;
  uint8_t _col0 = 0;
  uint8_t* _buf;
  int16_t _natW;
  int16_t _natH;
  int16_t _pages;
  int16_t _pageFirst = 0;
  // 0 means the buffer covers the whole screen
#ifdef TINYGFX_MONO_BUFFER_PAGES
  static constexpr int16_t _bandPages = TINYGFX_MONO_BUFFER_PAGES;
#else
  int16_t _bandPages = 0;
#endif
  uint16_t _xs = 0;
  uint16_t _ys = 0;
  uint16_t _xe = 0;
  uint16_t _ye = 0;
  uint16_t _cx = 0;
  uint16_t _cy = 0;
  int16_t _dirtyLo = 32767;
  int16_t _dirtyHi = -1;
  uint8_t _rotation = 0;
};
