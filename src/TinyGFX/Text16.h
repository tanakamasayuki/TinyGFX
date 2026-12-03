// TinyGFX - TinyGFXText16: big text only, on a monochrome OLED, with no buffer
//
// TinyGFXText at twice the height: a 7x14 font, drawn in a 7x16 cell - two
// 8-pixel rows. 18 characters x 4 lines on a 128x64. Everything else is as in
// TinyGFXText (Text.h): built in, no framebuffer, bytes straight to the panel.
//
//   #define TINYGFX_TEXT_SYMBOLS 1     // special symbols, TGFX_SYM_*
//   #define TINYGFX_TEXT16_FIRST ' '   // the ASCII range kept; digits only:
//   #define TINYGFX_TEXT16_LAST  ':'   //   '0' .. ':' (a space always draws)
//   #include <TinyGFX.h>
//   #include <TinyGFX/BusI2C.h>
//   #include <TinyGFX/panels/SH1106_128x64.h>
//   #include <TinyGFX/Text16.h>
//
//   TinyGFXBusI2C bus(Wire, 0x3C);
//   TinyGFXText16<TinyGFXPanelSH1106_128x64> big(bus);
//
//   big.begin();
//   big.setCursor(0, 2);              // rows are 8 pixels: this is the second line
//   big.print("23.5" TGFX_SYM_DEG "C");
//
// Rows are counted in 8 pixels, as in TinyGFXText, so a TinyGFXText and a
// TinyGFXText16 can share a panel - big digits, small labels - and agree on
// where everything is. A character here takes its row and the one below.
//
// A glyph is 14 bytes (the full ASCII table: 1.3 KB). Cut the range with
// TINYGFX_TEXT16_FIRST / LAST - its own pair, so the small font's range is
// not tied to it. TINYGFX_TEXT_SYMBOLS is shared: the special symbols have the
// same codes in both fonts.
//
// Each character costs two positionings, one per row, where TinyGFXText sends
// one per run of characters.
#pragma once
#include "TextBase.h"
#include "TextFont7x14.h"

/// The 7x14 font in a 7x16 cell, as TinyGFXTextBase takes it.
struct TinyGFXTextFont7x16 {
  static const uint8_t kWidth = 7;
  static const uint8_t kPages = 2;
  static const bool kHasSpace = TINYGFX_TEXT16_FIRST <= 0x20;

  /// The glyph's 14 bytes (top row of the cell, then the bottom), or nullptr.
  static const uint8_t* glyph(uint8_t c) {
    if (c >= TINYGFX_TEXT16_FIRST && c <= TINYGFX_TEXT16_LAST) {
      return &tinygfxTextFont7x14[(uint16_t)(c - TINYGFX_TEXT16_FIRST) * 14];
    }
#if TINYGFX_TEXT_SYMBOLS
    if (c >= 0x80 && c <= 0x9F) {
      return &tinygfxTextFont7x14[(uint16_t)(TINYGFX_TEXT16_LAST - TINYGFX_TEXT16_FIRST + 1 + (c - 0x80)) * 14];
    }
#endif
    return nullptr;
  }
};

/// Text only, 7x16: 18 characters x 4 lines on a 128x64.
template <class Panel>
using TinyGFXText16 = TinyGFXTextBase<Panel, TinyGFXTextFont7x16>;
