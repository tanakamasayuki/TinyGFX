// TinyGFX - SH1106 (monochrome OLED, I2C or SPI)
//
// Sold as an "SSD1306" more often than not, and mostly is one - same 128x64
// glass, same page-addressed 1bpp memory, nearly the same init. Everything it
// shares with the SSD1306 is in DriverPaged.h.
//
// Two things are genuinely different, and both are here.
//
//   1. **132 columns of RAM behind a 128-column panel.** The glass sits in the
//      middle, so column 0 of the picture is column 2 of the memory. Get this
//      wrong and the image is shifted two pixels with a stripe of rubbish down
//      one edge - the classic "my SSD1306 library almost works on this screen".
//   2. **No column/page range commands.** An SSD1306 is handed 0x21 / 0x22 and
//      then streamed the whole run. An SH1106 has neither, so the cursor is
//      set per page (0xB0 | page, then the column split across 0x00 / 0x10)
//      and each page is written on its own. Costs three command bytes a page -
//      24 bytes on a full 128x64 frame, against 1,024 bytes of pixels.
//
// It also uses a different charge pump command (0xAD 0x8B, against the
// SSD1306's 0x8D 0x14) and wants its pump voltage set.
//
// **Not yet confirmed on real hardware** (docs/DEVELOPMENT.md lists what has
// been). The shared half is exercised by the SSD1306 tests; what is untested
// is this file. If the picture is shifted, setColumnOffset() is the one line
// to try.
#pragma once
#include <stdint.h>

#include "DriverPaged.h"

// ---- what a panel header sets ---------------------------------------------
//
// A panel header (TinyGFX/panels/) defines these before including this file.
// Every default below is **the controller's own reset value**, taken from the
// datasheet - not the 0xF1 / 0x40 pair that circulates through most libraries,
// which appears in no datasheet table at all (docs/GLOSSARY.md 4).
//
// COM_PINS is the one value that cannot be derived or defaulted away: it says
// how the glass's COM lines are wired, sequential (0x02) or alternative
// (0x12). **Every other row coming out as a stripe is what the wrong one looks
// like.**
#ifndef TINYGFX_SH1106_COM_PINS
#define TINYGFX_SH1106_COM_PINS 0x12   // datasheet reset: alternative
#endif
#ifndef TINYGFX_SH1106_PRECHARGE
#define TINYGFX_SH1106_PRECHARGE 0x22  // datasheet reset: phase1 = 2, phase2 = 2
#endif
#ifndef TINYGFX_SH1106_VCOMH
#define TINYGFX_SH1106_VCOMH 0x20      // datasheet reset: 0.77 x Vcc
#endif
#ifndef TINYGFX_SH1106_CONTRAST
#define TINYGFX_SH1106_CONTRAST 0xCF
#endif
#ifndef TINYGFX_SH1106_CLOCKDIV
#define TINYGFX_SH1106_CLOCKDIV 0x80
#endif

// Marks that this driver is in the build. A panel header refuses to be the
// second one for the same driver (docs/GLOSSARY.md 3).
#define TINYGFX_DRIVER_SH1106_INCLUDED 1


class TinyGFXDriverSH1106 : public TinyGFXDriverPaged {
 public:
  /// `buffer` is w * h / 8 bytes - 1,024 for 128x64. See TinyGFXDriverPaged for
  /// what `bufferPages` does.
  TinyGFXDriverSH1106(TinyGFXBus& bus, uint8_t* buffer, int16_t w = 128, int16_t h = 64,
                     int16_t bufferPages = 0)
      : TinyGFXDriverPaged(bus, buffer, w, h, bufferPages, kRamWidth) {}

  bool init() override;

  /// Columns of memory behind the glass. The glass is centred in it unless a
  /// panel says otherwise.
  static const uint8_t kRamWidth = 132;

  /// The initialisation sequence, as one run of commands. Static so that
  /// TinyGFXText can bring the panel up without a panel object or a buffer.
  static void sendInit(TinyGFXBus& bus, uint8_t mux);

  /// Point the controller's write position at `page`, column `col` (memory
  /// columns, so the column offset is already in it). Call inside a
  /// transaction. The column advances with each byte written.
  static void setPosition(TinyGFXBus& bus, uint8_t page, uint8_t col) {
    bus.writeCommand((uint8_t)(0xB0 | page));
    bus.writeCommand((uint8_t)(0x00 | (col & 0x0F)));
    bus.writeCommand((uint8_t)(0x10 | (col >> 4)));
  }

  /// Push only the pages that changed. Nothing reaches the screen until this
  /// is called.
  void display();

  /// Draw a whole frame and push it: `draw(gfx)` is called once per band (once
  /// with a whole-screen buffer), in whole-screen coordinates; whatever falls
  /// outside the band is dropped. The loop of setBandPage / clearBuffer /
  /// display() a sketch would otherwise write.
  ///
  ///   panel.render(lcd, [&](TinyGFX& g) { g.drawString("Hello", 0, 0); });
  ///
  /// The scene is drawn from scratch every time, so the whole screen is sent
  /// every time; to send only what changed, use a whole-screen buffer, draw,
  /// and call display() yourself.
  template <class G, class F>
  void render(G& gfx, F draw) { renderBands(*this, gfx, draw); }

  /// The same, over `pageCount` pages (8 rows each) from `firstPage` only. The
  /// pages outside are not touched, so text written there with TinyGFXText
  /// stays. **Needs a one-page buffer** (bufferPages 1), whatever the range;
  /// with any other buffer it does nothing and returns false. A whole-screen
  /// buffer has no need of it: draw, then display() sends only the pages that
  /// changed.
  ///
  ///   panel.render(lcd, [](TinyGFX& g) { drawGraph(g); }, 3, 5);   // pages 3-7
  ///
  /// Pages count in the panel's own memory: at rotation 0, page p is rows
  /// 8p to 8p + 7.
  template <class G, class F>
  bool render(G& gfx, F draw, int16_t firstPage, int16_t pageCount) {
    return renderPageRange(*this, gfx, draw, firstPage, pageCount);
  }

  /// The same, over a part of the screen given in pixels, with any buffer and
  /// at any rotation: the way to change a value without drawing the rest. A
  /// colour panel in bands (TinyGFX/Bands.h) takes the same call.
  ///
  ///   panel.render(lcd, drawMain, 68, 48, 60, 16);
  ///
  /// Only the pages (8 rows) it touches are sent, over the full width. With a
  /// whole-screen buffer the part is a clip rectangle, so there the drawing
  /// function must not set the clip itself.
  template <class G, class F>
  bool render(G& gfx, F draw, int16_t x, int16_t y, int16_t w, int16_t h) {
    renderPart(*this, gfx, draw, x, y, w, h);
    return true;
  }

  // Deliberately not virtual - not worth charging everyone for
  void invertDisplay(bool invert) { cmd(invert ? 0xA7 : 0xA6); }
  void setSleep(bool sleep) { cmd(sleep ? 0xAE : 0xAF); }
  void displayOn(bool on) { setSleep(!on); }  // the same command here; a colour panel has both
  void setContrast(uint8_t value) { cmd(0x81); cmd(value); }
};

inline bool TinyGFXDriverSH1106::init() {
  if (!configOk()) return false;
  _bus->init();
  sendInit(*_bus, multiplexRatio());
  clearBuffer(false);
  return true;
}

inline void TinyGFXDriverSH1106::sendInit(TinyGFXBus& bus, uint8_t mux) {
  // One table, sent as one run of commands (one I2C transmission on an I2C
  // bus). The multiplex ratio is the only byte that is not a constant - it is
  // the height minus one - so its slot is patched on the way out. Sending the
  // 64-row value to a 32-row panel squeezes the picture into half the glass,
  // which is the usual symptom of a library that hardcodes it.
  static const uint8_t kInit[] = {
      0xAE,        // display off
      0xD5, TINYGFX_SH1106_CLOCKDIV,  // clock
      0xA8, 0x00,  // multiplex ratio - patched below
      0xD3, 0x00,  // display offset
      0x40,        // start line 0
      0xAD, 0x8B,  // DC-DC on (the SSD1306 spells this 0x8D 0x14)
      0x33,        // pump voltage 9.0V - SH1106 only
      0xA1,        // segment remap
      0xC8,        // com scan dec
      0xDA, TINYGFX_SH1106_COM_PINS,  // COM pin layout
      0x81, TINYGFX_SH1106_CONTRAST,  // contrast
      0xD9, TINYGFX_SH1106_PRECHARGE,  // precharge
      0xDB, TINYGFX_SH1106_VCOMH,  // vcom detect
      0xA4,        // resume from RAM
      0xA6,        // normal (not inverted)
      0xAF,        // display on
  };
  static const uint8_t kMuxAt = 4;
  // One transaction around the whole sequence; SPI.beginTransaction() does not
  // nest, so cmd() cannot be used here.
  bus.beginTransaction();
  for (uint8_t i = 0; i < sizeof(kInit); ++i) {
    bus.writeCommand(i == kMuxAt ? mux : kInit[i]);
  }
  bus.endTransaction();
}

inline void TinyGFXDriverSH1106::display() {
  if (_dirtyHi < _dirtyLo) return;  // nothing changed
  // Dirty pages are tracked in buffer space; the screen may be further down.
  const int16_t base = (_bandPages != 0) ? _pageFirst : 0;
  _bus->beginTransaction();
  for (int16_t p = _dirtyLo; p <= _dirtyHi; ++p) {
    setPosition(*_bus, (uint8_t)(base + p), _col0);
    _bus->writeData(&_buf[(int32_t)p * _natW], (size_t)_natW);
  }
  _bus->endTransaction();
  _dirtyLo = 32767;
  _dirtyHi = -1;
}
