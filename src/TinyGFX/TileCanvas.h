// TinyGFX - TinyGFXTileCanvas, the band canvas of 1.0.0
//
// Kept so that sketches written for it go on working. For a new one take
// TinyGFXBands (Bands.h), which draws with the sketch's own `lcd` and can draw a
// part of the screen; this is a shell around it with a drawing surface of its own.
#pragma once
#include "Bands.h"

class TinyGFXTileCanvas : private TinyGFXBands {
 public:
  /// The drawing callback. Runs once per band, in whole-screen coordinates.
  typedef void (*DrawFn)(TinyGFX& gfx, void* ctx);

  /// `buffer` holds bufferPixels pixels. The band height follows from the width.
  TinyGFXTileCanvas(TinyGFXTarget& target, uint16_t* buffer, uint32_t bufferPixels)
      : TinyGFXBands(target, buffer, bufferPixels), _gfx(target) {}

  bool begin() { return _gfx.begin() && tileRows() > 0; }
  void setRotation(uint8_t r) { _gfx.setRotation(r); }

  void setBackgroundColor(uint16_t color) { _background = color; }
  void setAutoClear(bool on) { _clear = on; }

  /// Rows in one band, or 0 when the buffer cannot even hold a single row.
  int16_t tileRows() const { return rowsOf(_panel->width(), _panel->height()); }

  /// Configure this surface (font, colours, ...) here; the settings persist
  /// across render() calls.
  TinyGFX& gfx() { return _gfx; }

  /// Draw one frame with any callable taking `(TinyGFX&)`.
  template <class F>
  bool render(const F& draw) {
    return render(&callThrough<F>, const_cast<void*>(static_cast<const void*>(&draw)));
  }

  /// Draw one frame. `draw` runs once per band.
  bool render(DrawFn draw, void* ctx = nullptr) {
    if (draw == nullptr) return false;
    Call call = {&_gfx, draw, ctx};
    return run(_gfx, &Call::go, &call, 0, 0, _panel->width(), _panel->height());
  }

 private:
  template <class F>
  static void callThrough(TinyGFX& g, void* ctx) { (*static_cast<const F*>(ctx))(g); }

  struct Call {
    TinyGFX* gfx;
    DrawFn draw;
    void* ctx;
    static void go(void* self) { Call& c = *static_cast<Call*>(self); c.draw(*c.gfx, c.ctx); }
  };

  TinyGFX _gfx;
};
