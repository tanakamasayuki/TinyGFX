// TinyGFX - panel that renders into a caller-supplied RAM buffer
//
// This wears two hats:
//   1) the target for host tests, where the result is inspected pixel by pixel
//   2) the band buffer behind TinyGFXBands (docs/DESIGN.md)
// The buffer is supplied by the caller. Nothing here allocates.
#pragma once
#include <stdint.h>

#include "Target.h"

// Fill rectangles in the buffer directly instead of a pixel at a time through
// the address window. With bands of many rows this about halves the time spent
// drawing. Off where flash is scarce and a band is a row or two - AVR and the
// CH32V003 (RV32E), about 200 bytes there.
#ifndef TINYGFX_TILE_FAST_FILL
#if defined(__AVR__) || defined(__riscv_32e) || defined(__riscv_e)
#define TINYGFX_TILE_FAST_FILL 0
#else
#define TINYGFX_TILE_FAST_FILL 1
#endif
#endif

class TinyGFXMemoryTarget : public TinyGFXTarget {
 public:
  /// `buffer` needs current-width * rows pixels. `rows` defaults to h (full screen).
  TinyGFXMemoryTarget(uint16_t* buffer, int16_t w, int16_t h)
      : _buf(buffer), _natW(w), _natH(h), _bufY0(0), _bufRows(h), _bufX0(0), _bufCols(w) {
    _width = w;
    _height = h;
  }

  bool init() override { return _buf != nullptr; }

  void setRotation(uint8_t r) override {
    if (r & 1) { _width = _natH; _height = _natW; }
    else       { _width = _natW; _height = _natH; }
    _bufY0 = 0;
    _bufRows = _height;
    _bufX0 = 0;
    _bufCols = _width;
  }

  /// Set which rows the buffer currently stands for (used by tiled rendering).
  void setBufferRegion(int16_t y0, int16_t rows) {
    _bufY0 = y0;
    _bufRows = rows;
  }
  /// Set which columns it stands for: `cols` of them from x0, all of them to
  /// begin with. The buffer is then `cols` pixels to a row.
  void setBufferColumns(int16_t x0, int16_t cols) {
    _bufX0 = x0;
    _bufCols = cols;
  }
  /// The size of the screen drawn, for one that follows another target.
  void setSize(int16_t w, int16_t h) {
    _width = w;
    _height = h;
  }
  int16_t bufferY0() const { return _bufY0; }
  int16_t bufferRows() const { return _bufRows; }
  const uint16_t* buffer() const { return _buf; }
  uint16_t* buffer() { return _buf; }
  /// Another place to draw in, of the same size. nullptr: none, and init() is false.
  void setBuffer(uint16_t* buffer) { _buf = buffer; }

  /// Fill the whole buffer with one colour.
  void fillBuffer(uint16_t color) {
    const uint32_t n = (uint32_t)(uint16_t)_bufCols * (uint32_t)(uint16_t)_bufRows;
    for (uint32_t i = 0; i < n; ++i) _buf[i] = color;
  }

  /// Read one pixel in logical coordinates. Off-screen or off-buffer reads as 0.
  uint16_t readPixel(int16_t x, int16_t y) const {
    if (x < 0 || y < 0 || x >= _width || y >= _height) return 0;
    const int16_t by = (int16_t)(y - _bufY0);
    const uint16_t bx = (uint16_t)(x - _bufX0);
    if (by < 0 || by >= _bufRows || bx >= (uint16_t)_bufCols) return 0;
    return _buf[(uint32_t)(uint16_t)by * (uint32_t)(uint16_t)_bufCols + bx];
  }

  void setWindow(uint16_t xs, uint16_t ys, uint16_t xe, uint16_t ye) override {
    // In buffer coordinates from here on, so that put() has nothing to work out.
    _xs = (int16_t)(xs - _bufX0);
    _xe = (int16_t)(xe - _bufX0);
    _cx = _xs;
    _cy = (int16_t)(ys - _bufY0);
    (void)ye;
  }

  void writeColor(uint16_t color, uint32_t count) override {
    while (count--) put(color);
  }

  void writePixels(const uint16_t* data, uint32_t count) override {
    while (count--) put(*data++);
  }

#if TINYGFX_TILE_FAST_FILL
  void fillRect(uint16_t x, uint16_t y, uint16_t w, uint16_t h, uint16_t color) override {
    int16_t x0 = (int16_t)(x - _bufX0);
    int16_t y0 = (int16_t)(y - _bufY0);
    int16_t x1 = (int16_t)(x0 + w);
    int16_t y1 = (int16_t)(y0 + h);
    if (x0 < 0) x0 = 0;
    if (y0 < 0) y0 = 0;
    if (x1 > _bufCols) x1 = _bufCols;
    if (y1 > _bufRows) y1 = _bufRows;
    for (; y0 < y1; ++y0) {
      uint16_t* row = &_buf[(uint32_t)(uint16_t)y0 * (uint32_t)(uint16_t)_bufCols];
      for (int16_t i = x0; i < x1; ++i) row[i] = color;
    }
  }
#endif

 private:
  void put(uint16_t color) {
    if ((uint16_t)_cy < (uint16_t)_bufRows && (uint16_t)_cx < (uint16_t)_bufCols) {
      _buf[(uint32_t)(uint16_t)_cy * (uint32_t)(uint16_t)_bufCols + (uint16_t)_cx] = color;
    }
    if (_cx >= _xe) { _cx = _xs; ++_cy; }
    else { ++_cx; }
  }

  uint16_t* _buf;
  int16_t _natW;
  int16_t _natH;
  int16_t _bufY0;
  int16_t _bufRows;
  int16_t _bufX0;
  int16_t _bufCols;
  int16_t _xs = 0;
  int16_t _xe = 0;
  int16_t _cx = 0;
  int16_t _cy = 0;
};
