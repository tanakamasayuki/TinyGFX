// TinyGFX - tiled virtual canvas (flicker-free drawing without a full framebuffer)
//
// Splits the screen into horizontal bands, draws one band at a time into a
// small RAM buffer, then pushes it. The drawing callback runs once per band,
// but always in whole-screen coordinates - the offset and the clip are hidden
// in here.
//
// The core was not touched to make this work. It is just MemoryTarget, which
// implements TinyGFXTarget, slotted in front (docs/DESIGN.md).
// Not including this header links not one byte of it.
//
// RAM needed = screen width * band rows * 2 bytes, supplied by the caller.
#pragma once
#include <stdint.h>

#include "Gfx.h"
#include "Target.h"
#include "MemoryTarget.h"

/// `Self` is the class that is used, and how it sends a band: TinyGFXTileCanvas below,
/// or TinyGFXDmaCanvas. By its type and not by a virtual function, which would cost RAM.
template <class Self>
class TinyGFXTileCanvasOf {
 public:
  /// The drawing callback. Runs once per band, in whole-screen coordinates.
  typedef void (*DrawFn)(TinyGFX& gfx, void* ctx);

  /// `buffer` holds bufferPixels pixels. The band height follows from the width.
  TinyGFXTileCanvasOf(TinyGFXTarget& target, uint16_t* buffer, uint32_t bufferPixels)
      : _target(&target),
        _mem(buffer, target.width(), target.height()),
        _gfx(_mem),
        _bufPixels(bufferPixels) {}

  bool begin() {
    if (!_target->init()) return false;
    _mem.init();
    return recalc();
  }

  void setRotation(uint8_t r) {
    _target->setRotation(r);
    _mem.setRotation(r);
    _gfx.resetClipRect();
    recalc();
  }

  void setBackgroundColor(uint16_t color) { _bg = color; }
  void setAutoClear(bool on) { _autoClear = on; }

  /// Give it its buffer later than the constructor: memory that is only there
  /// once setup() runs, such as the PSRAM of an ESP32. Until then, or with
  /// nullptr, render() draws nothing and returns false.
  ///
  ///     TinyGFXTileCanvas canvas(panel, nullptr, 0);
  ///     canvas.setBuffer((uint16_t*)ps_malloc(320UL * 240 * 2), 320UL * 240);   // in setup()
  void setBuffer(uint16_t* buffer, uint32_t bufferPixels) {
    _mem.setBuffer(buffer);
    _bufPixels = buffer ? bufferPixels : 0;
    recalc();
  }

  /// Rows in one band, or 0 when the buffer cannot even hold a single row.
  int16_t tileRows() const { return _rows; }

  /// Configure this surface (font, colours, ...) here; the settings persist
  /// across render() calls.
  TinyGFX& gfx() { return _gfx; }

  /// Draw one frame with any callable taking `(TinyGFX&)`: a function by its
  /// name, or a lambda, which can capture what the scene needs instead of
  /// packing it into a struct behind a void*.
  ///
  ///     canvas.render(drawMain);      // void drawMain(TinyGFX& g)
  ///     canvas.render([&](TinyGFX& g) { g.fillCircle(ball.x, ball.y, 16, c); });
  ///
  /// The band loop is not duplicated per lambda: this hands the callable to
  /// the function-pointer form through a one-line trampoline, so what a second
  /// call site costs is that trampoline, not another copy of the loop.
  template <class F>
  bool render(F draw) {  // by value: a function arrives as a pointer, which has an address to pass on
    return render(&callThrough<F>, static_cast<void*>(&draw));
  }

  /// Draw one frame. `draw` runs once per band.
  bool render(DrawFn draw, void* ctx = nullptr) {
    if (draw == nullptr) return false;
    return run(_gfx, draw, ctx, 0, 0, _target->width(), _target->height());
  }

  /// The same for a part of the screen: only the pixels inside it are sent. The
  /// way to show a change without a flicker and without sending the rest. A
  /// part narrower than the screen gets more rows out of the same buffer.
  ///
  ///     canvas.render(drawMain, 180, 6, 52, 16);   // x, y, width, height
  template <class F>
  bool render(F draw, int16_t x, int16_t y, int16_t w, int16_t h) {
    return runPart(_gfx, &callThrough<F>, static_cast<void*>(&draw), x, y, w, h);
  }

  /// Draw with the sketch's own `lcd`, the one that draws straight to the
  /// panel, so that both share their font and colours. Whatever class it is -
  /// TinyGFXPrint, say - is what `draw` is given.
  ///
  ///     TinyGFX lcd(panel);
  ///     lcd.begin();                              // starts the panel; no canvas.begin()
  ///     canvas.render(lcd, drawMain);             // in bands
  ///     lcd.fillRect(0, 0, 4, 4, TFT_RED);        // straight to the panel
  template <class G, class F>
  bool render(G& lcd, F draw) {
    Call<G, F> call = {&lcd, &draw};
    TinyGFXTarget& was = into(lcd);
    const bool ok = run(lcd, &Call<G, F>::go, &call, 0, 0, _target->width(), _target->height());
    lcd.setTarget(was);
    return ok;
  }
  template <class G, class F>
  bool render(G& lcd, F draw, int16_t x, int16_t y, int16_t w, int16_t h) {
    Call<G, F> call = {&lcd, &draw};
    TinyGFXTarget& was = into(lcd);
    const bool ok = runPart(lcd, &Call<G, F>::go, &call, x, y, w, h);
    lcd.setTarget(was);
    return ok;
  }

 protected:
  void window(int16_t x, int16_t y, int16_t w, int16_t rows) {
    _target->setWindow((uint16_t)x, (uint16_t)y, (uint16_t)(x + w - 1), (uint16_t)(y + rows - 1));
  }
  /// Send the band that was drawn. The next one goes into _mem.buffer() again.
  void send(int16_t x, int16_t y, int16_t w, int16_t rows) {
    window(x, y, w, rows);
    _target->writePixels(_mem.buffer(), (uint32_t)(uint16_t)w * (uint32_t)(uint16_t)rows);
  }
  void done() {}  // the last band is out

  TinyGFXTarget* _target;
  TinyGFXMemoryTarget _mem;  // must be constructed before _gfx

 private:
  template <class F>
  static void callThrough(TinyGFX& g, void* ctx) { (*static_cast<F*>(ctx))(g); }

  template <class G, class F>
  struct Call {
    G* lcd;
    F* draw;
    static void go(TinyGFX&, void* ctx) { Call& c = *static_cast<Call*>(ctx); (*c.draw)(*c.lcd); }
  };

  /// Have `lcd` draw into the band.
  TinyGFXTarget& into(TinyGFX& lcd) {
    _mem.setSize(_target->width(), _target->height());  // lcd.setRotation() does not reach it
    return lcd.setTarget(_mem);
  }

  /// A part, cut to the screen first. Apart from run(), so that a sketch that
  /// only ever draws whole frames does not carry it.
  bool runPart(TinyGFX& gfx, DrawFn draw, void* ctx, int16_t x, int16_t y, int16_t w, int16_t h) {
    if (x < 0) { w = (int16_t)(w + x); x = 0; }
    if (y < 0) { h = (int16_t)(h + y); y = 0; }
    if (w > (int16_t)(_target->width() - x)) w = (int16_t)(_target->width() - x);
    if (h > (int16_t)(_target->height() - y)) h = (int16_t)(_target->height() - y);
    if (w <= 0 || h <= 0) return true;  // nothing of it is on the screen
    return run(gfx, draw, ctx, x, y, w, h);
  }

  bool run(TinyGFX& gfx, DrawFn draw, void* ctx, int16_t x, int16_t y, int16_t w, int16_t h) {
    int16_t rows = rowsOf(w, h);
    if (rows == 0) return false;
    _mem.setBufferColumns(x, w);
    _target->beginTransaction();
    while (h > 0) {
      if (rows > h) rows = h;
      _mem.setBufferRegion(y, rows);
      if (_autoClear) _mem.fillBuffer(_bg);
      gfx.setClipRect(x, y, w, rows);
      draw(gfx, ctx);
      static_cast<Self*>(this)->send(x, y, w, rows);
      y = (int16_t)(y + rows);
      h = (int16_t)(h - rows);
    }
    static_cast<Self*>(this)->done();
    _target->endTransaction();
    gfx.resetClipRect();
    return true;
  }

  /// How many rows of `w` pixels the buffer holds, up to `h`. By subtraction,
  /// because a divide instruction cannot be assumed.
  int16_t rowsOf(int16_t w, int16_t h) const {
    int16_t rows = 0;
    if (w <= 0) return 0;
    for (uint32_t left = _bufPixels; left >= (uint16_t)w && rows < h; left -= (uint16_t)w) ++rows;
    return rows;
  }
  bool recalc() {
    _rows = rowsOf(_target->width(), _target->height());
    return _rows > 0;
  }

  TinyGFX _gfx;
  uint32_t _bufPixels;
  int16_t _rows = 0;
  uint16_t _bg = 0;
  bool _autoClear = true;
};

class TinyGFXTileCanvas : public TinyGFXTileCanvasOf<TinyGFXTileCanvas> {
  friend class TinyGFXTileCanvasOf<TinyGFXTileCanvas>;

 public:
  using TinyGFXTileCanvasOf<TinyGFXTileCanvas>::TinyGFXTileCanvasOf;
};
