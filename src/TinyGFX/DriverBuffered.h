// TinyGFX - what CO5300 and IT8951 have in common. Include one of those, not this
//
// Panels that are drawn into a buffer first, of the whole screen or a band of it,
// and take from it only rectangles of certain sizes. Here is everything about
// *where*: the rotation, which the buffer does, the part of the glass that the
// buffer stands for, what has been drawn, and the loop over the bands. What a
// pixel looks like in the buffer and how it gets to the glass is the driver's.
//
// The page-addressed panels have their own (DriverPaged.h, DriverEpd.h): eight
// pixels to a byte is another way of doing all this.
#pragma once
#include <stddef.h>
#include <stdint.h>

#include "Gfx.h"
#include "Target.h"

class TinyGFXDriverBuffered : public TinyGFXTarget {
 public:
  void setRotation(uint8_t r) override {
    _rotation = (uint8_t)(r & 3);
    if (_rotation & 1) { _width = _natH; _height = _natW; }
    else               { _width = _natW; _height = _natH; }
  }

  void setWindow(uint16_t xs, uint16_t ys, uint16_t xe, uint16_t ye) override {
    _xs = xs; _xe = xe;
    _cx = xs; _cy = ys;
    Rect r = onGlass((int16_t)xs, (int16_t)ys, (int16_t)xe, (int16_t)ye);
    if (cut(r)) touch(r);
    locate();
  }

  // Nothing goes out while drawing, so there is no transaction to open.
  void beginTransaction() override {}
  void endTransaction() override {}

 protected:
  /// Both corners included, in pixels of the glass.
  struct Rect {
    int16_t x0, y0, x1, y1;
    bool empty() const { return x0 > x1 || y0 > y1; }
    int16_t width() const { return (int16_t)(x1 - x0 + 1); }
    int16_t height() const { return (int16_t)(y1 - y0 + 1); }
  };

  /// A drawing function of the sketch, whatever it is, behind one plain pointer.
  template <class G, class F>
  struct Call {
    G* gfx;
    F* draw;
    static void go(void* self) { Call& c = *static_cast<Call*>(self); (*c.draw)(*c.gfx); }
  };

  // No function is called in here: then the compiler need not keep a vtable of this
  // class beside the driver's: 500 bytes on a CH32V203, with what that refers to.
  TinyGFXDriverBuffered(int16_t w, int16_t h, int16_t bufferRows)
      : _natW(w), _natH(h), _bufRows((bufferRows > 0 && bufferRows < h) ? bufferRows : h), _stride(w) {
    _width = w;
    _height = h;
    _clip.x1 = (int16_t)(w - 1);
    _clip.y1 = (int16_t)(_bufRows - 1);
  }
  ~TinyGFXDriverBuffered() = default;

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

  /// Where a pixel of the glass is in the buffer, counted in pixels.
  size_t at(int16_t x, int16_t y) const {
    return (size_t)(y - _originY) * (size_t)_stride + (size_t)(x - _originX);
  }

  /// Leave what the buffer holds of it. False when that is nothing.
  bool cut(Rect& r) const {
    if (r.x0 < _clip.x0) r.x0 = _clip.x0;
    if (r.y0 < _clip.y0) r.y0 = _clip.y0;
    if (r.x1 > _clip.x1) r.x1 = _clip.x1;
    if (r.y1 > _clip.y1) r.y1 = _clip.y1;
    return !r.empty();
  }

  void touch(const Rect& r) {
    if (r.x0 < _changed.x0) _changed.x0 = r.x0;
    if (r.y0 < _changed.y0) _changed.y0 = r.y0;
    if (r.x1 > _changed.x1) _changed.x1 = r.x1;
    if (r.y1 > _changed.y1) _changed.y1 = r.y1;
  }

  // The pixel that is written next is at _gx, _gy on the glass.
  bool inBuffer() const { return _gx >= _clip.x0 && _gx <= _clip.x1 && _gy >= _clip.y0 && _gy <= _clip.y1; }
  /// On to the one after it in the window. Along a row it is one step on the glass,
  /// in one of four directions.
  void step() {
    if (_cx >= _xe) {
      _cx = _xs;
      ++_cy;
      locate();
      return;
    }
    ++_cx;
    const int8_t by = (_rotation & 2) ? -1 : 1;
    if (_rotation & 1) _gy = (int16_t)(_gy + by);
    else               _gx = (int16_t)(_gx + by);
  }

  bool whole() const { return _bufRows == _natH; }
  Rect glass() const { return {0, 0, (int16_t)(_natW - 1), (int16_t)(_natH - 1)}; }
  static Rect nothing() { return {INT16_MAX, INT16_MAX, -1, -1}; }

  /// The buffer as begin() leaves it: its rows are the first of the glass.
  void home() {
    _originX = _originY = 0;
    _stride = _natW;
    _clip = {0, 0, (int16_t)(_natW - 1), (int16_t)(_bufRows - 1)};
  }

  /// x, y, width, height as drawn: what of it is on the screen, on the glass.
  /// Empty when that is nothing.
  Rect partOf(int16_t x, int16_t y, int16_t w, int16_t h) const {
    if (x < 0) { w = (int16_t)(w + x); x = 0; }
    if (y < 0) { h = (int16_t)(h + y); y = 0; }
    if (w > (int16_t)(_width - x)) w = (int16_t)(_width - x);
    if (h > (int16_t)(_height - y)) h = (int16_t)(_height - y);
    if (w <= 0 || h <= 0) return nothing();
    return onGlass(x, y, (int16_t)(x + w - 1), (int16_t)(y + h - 1));
  }

  /// Draw a part of the glass, a band at a time, each on `background`, and hand each
  /// to `send(band)`, which says whether it went well. A band is a multiple of `by`
  /// rows. `draw` is a plain pointer, so there is one such loop however many drawing
  /// functions the sketch has.
  template <class S>
  bool eachBand(TinyGFX& gfx, void (*draw)(void*), void* ctx, const Rect& part, uint16_t background, uint8_t by, S send) {
    // A narrow part gets more rows out of the same buffer.
    int32_t rows = _natH;
    if (!whole()) {
      rows = (int32_t)_bufRows * _natW / part.width();
      rows -= rows % by;
    }
    const bool all = part.width() == _natW && part.height() == _natH;
    const Rect before = all ? nothing() : _changed;
    bool ok = true;
    for (int32_t top = part.y0; ok && top <= part.y1; top += rows) {
      Rect band = part;
      band.y0 = (int16_t)top;
      if (top + rows <= part.y1) band.y1 = (int16_t)(top + rows - 1);
      _clip = band;
      if (!whole()) {  // one for the whole screen stays that
        _originX = band.x0;
        _originY = band.y0;
        _stride = band.width();
      }
      const Rect d = asDrawn(band);
      gfx.setClipRect(d.x0, d.y0, d.width(), d.height());
      gfx.fillScreen(background);
      draw(ctx);
      ok = send(band);
    }
    gfx.resetClipRect();
    home();
    if (ok) _changed = before;  // the part itself has been sent
    return ok;
  }

  int16_t _natW;
  int16_t _natH;
  int16_t _bufRows;  // of the whole width
  // Where the first pixel of the buffer is on the glass, and what is drawn.
  int16_t _originX = 0;
  int16_t _originY = 0;
  int16_t _stride;  // pixels from one row to the next
  Rect _clip = {0, 0, 0, 0};
  Rect _changed = {INT16_MAX, INT16_MAX, -1, -1};  // nothing(): since it was last shown
  int16_t _gx = 0;
  int16_t _gy = 0;

 private:
  void locate() {
    const Rect r = onGlass((int16_t)_cx, (int16_t)_cy, (int16_t)_cx, (int16_t)_cy);
    _gx = r.x0;
    _gy = r.y0;
  }

  uint16_t _xs = 0;
  uint16_t _xe = 0;
  uint16_t _cx = 0;  // the same pixel as _gx, _gy, as drawn
  uint16_t _cy = 0;
  uint8_t _rotation = 0;
};
