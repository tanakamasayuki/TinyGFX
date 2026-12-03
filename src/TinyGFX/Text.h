// TinyGFX - TinyGFXText: text only, on a monochrome OLED, with no buffer
//
// For when all a sketch shows is a few lines of text and the part is a
// CH32V003: no framebuffer, no TinyGFX object, no font to make. Characters go
// straight from flash to the controller's memory.
//
//   #define TINYGFX_TEXT_SYMBOLS 1   // special symbols, TGFX_SYM_*; without it they are not defined
//   #include <TinyGFX.h>
//   #include <TinyGFX/BusI2C.h>
//   #include <TinyGFX/panels/SH1106_128x64.h>
//   #include <TinyGFX/Text.h>
//
//   TinyGFXBusI2C bus(Wire, 0x3C);
//   TinyGFXText<TinyGFXPanelSH1106_128x64> text(bus);
//
//   Wire.begin();
//   text.begin();
//   text.setCursor(0, 0);
//   text.print("23.5" TGFX_SYM_DEG "C");
//
// What it gives up, on purpose - the ordinary TinyGFX drawing does all of it:
//   - one font, 5x8, built in (TextFont5x8.h): ASCII (letters, digits,
//     punctuation) and 32 special symbols. Bigger: TinyGFXText16 (Text16.h)
//   - lines on 8-pixel rows (a panel page); characters 5 pixels apart
//   - characters overwrite what was there; no shapes, no images
//   - no UTF-8: bytes are characters. The special symbols live at 0x80-0x9F
//   - TINYGFX_TEXT_FIRST / LAST cut the ASCII range; a space draws even when
//     the range leaves it out
//
// Why it is small: the font is stored the way the panel takes it - one byte a
// column, eight pixels tall - so a character is "set the position, send five
// bytes". Consecutive characters do not even set the position: the
// controller's column already moved on. Nothing is drawn pixel by pixel and
// the deepest call is a bus write.
//
// Works with the SSD1306 and SH1106 panels (any of panels/SSD1306_*.h and
// panels/SH1106_*.h), over any bus. The panel is a type here, not an object:
// its size and init sequence are all that is used.
#pragma once
#include "TextBase.h"
#include "TextFont5x8.h"

/// The 5x8 font, as TinyGFXTextBase takes it.
struct TinyGFXTextFont5x8 {
  static const uint8_t kWidth = 5;
  static const uint8_t kPages = 1;
  static const bool kHasSpace = TINYGFX_TEXT_FIRST <= 0x20;

  /// The glyph's five bytes, or nullptr. Two ranges, so two subtractions: the
  /// ASCII part that was compiled in, then the special symbols after it.
  static const uint8_t* glyph(uint8_t c) {
    if (c >= TINYGFX_TEXT_FIRST && c <= TINYGFX_TEXT_LAST) {
      return &tinygfxTextFont5x8[(uint16_t)(c - TINYGFX_TEXT_FIRST) * 5];
    }
#if TINYGFX_TEXT_SYMBOLS
    if (c >= 0x80 && c <= 0x9F) {
      return &tinygfxTextFont5x8[(uint16_t)(TINYGFX_TEXT_LAST - TINYGFX_TEXT_FIRST + 1 + (c - 0x80)) * 5];
    }
#endif
    return nullptr;
  }
};

/// Text only, 5x8: 25 characters x 8 rows on a 128x64.
template <class Panel>
using TinyGFXText = TinyGFXTextBase<Panel, TinyGFXTextFont5x8>;
