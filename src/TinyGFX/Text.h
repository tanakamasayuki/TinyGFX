// TinyGFX - TinyGFXText: text only, on a monochrome OLED, with no buffer
//
// For when all a sketch shows is a few lines of text and the part is a
// CH32V003: no framebuffer, no TinyGFX object, no font to make. Characters go
// straight from flash to the controller's memory.
//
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
//   - one font, 5x8, built in (TextFont5x8.h): ASCII and 32 symbols
//   - lines on 8-pixel rows (a panel page); characters 5 pixels apart
//   - characters overwrite what was there; no shapes, no images
//   - no UTF-8: bytes are characters. The symbols live at 0x80-0x9F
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
#include <Arduino.h>  // Print

#include "Bus.h"
#include "TextFont5x8.h"

template <class Panel>
class TinyGFXText : public Print {
 public:
  /// Characters across and rows down.
  static const uint8_t kColumns = (uint8_t)(Panel::kWidth / 5);
  static const uint8_t kRows = (uint8_t)(Panel::kHeight / 8);

  /// The bus is the sketch's, as anywhere in TinyGFX: begin Wire or SPI first.
  explicit TinyGFXText(TinyGFXBus& bus) : _bus(&bus) {}

  /// Initialise the panel and clear it. The cursor goes to the top left.
  void begin() {
    _bus->init();
    Panel::sendInit(*_bus, (uint8_t)(Panel::kHeight - 1));
    clear();
  }

  /// Clear the whole screen. The cursor goes to the top left.
  void clear() {
    for (uint8_t r = 0; r < kRows; ++r) clearLine(r);
    setCursor(0, 0);
  }

  /// Clear one row. The cursor goes to the start of it.
  void clearLine(uint8_t row) {
    uint8_t zeros[8] = {0, 0, 0, 0, 0, 0, 0, 0};
    _bus->beginTransaction();
    Panel::setPosition(*_bus, row, column(0));
    for (uint8_t n = 0; n < Panel::kWidth / 8; ++n) _bus->writeData(zeros, sizeof(zeros));
    _bus->endTransaction();
    setCursor(0, row);
  }

  /// Move to character `col` of row `row` (both from 0).
  void setCursor(uint8_t col, uint8_t row) {
    _x = (uint8_t)(col * 5);
    _row = row;
    _synced = false;
  }

  /// Draw what follows lit-on-dark (false, the default) or dark-on-lit (true).
  void setInverted(bool on) { _invert = on ? 0xFF : 0x00; }

  /// Turn the picture upside down (true) or back (false). It is the panel that
  /// turns it, so this costs nothing per character. Clears the screen, since
  /// what was there is now in the wrong place.
  void setFlip(bool on) {
    _flip = on;
    _bus->beginTransaction();
    _bus->writeCommand(on ? 0xA0 : 0xA1);   // segment remap
    _bus->writeCommand(on ? 0xC0 : 0xC8);   // COM scan direction
    _bus->endTransaction();
    clear();
  }

  /// Brightness, 0-255.
  void setContrast(uint8_t value) {
    _bus->beginTransaction();
    _bus->writeCommand(0x81);
    _bus->writeCommand(value);
    _bus->endTransaction();
  }

  using Print::write;

  /// One byte, one character. '\n' goes to the start of the next row, '\r' to
  /// the start of this one. A code the font does not have draws nothing. A
  /// character that would run off the right edge goes to the next row; past
  /// the last row, nothing is drawn.
  size_t write(uint8_t c) override {
    if (c == '\n') {
      setCursor(0, (uint8_t)(_row + 1));
      return 1;
    }
    if (c == '\r') {
      setCursor(0, _row);
      return 1;
    }
    const uint8_t* g = glyph(c);
    if (g == nullptr) return 1;
    if (_x + 5 > Panel::kWidth) setCursor(0, (uint8_t)(_row + 1));
    if (_row >= kRows) return 1;
    uint8_t cols[5];
    for (uint8_t i = 0; i < 5; ++i) cols[i] = (uint8_t)(tinygfx_rd8(g + i) ^ _invert);
    _bus->beginTransaction();
    if (!_synced) {
      Panel::setPosition(*_bus, _row, column(_x));
      _synced = true;
    }
    _bus->writeData(cols, sizeof(cols));
    _bus->endTransaction();
    _x = (uint8_t)(_x + 5);
    return 1;
  }

 private:
  /// The glyph's five bytes, or nullptr. Two ranges, so two subtractions: the
  /// ASCII part that was compiled in, then the symbols after it.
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

  /// A pixel column on the glass to a column of the controller's memory. Turned
  /// upside down, the glass sits at the other end of the memory.
  uint8_t column(uint8_t x) const {
    const uint8_t off = _flip ? (uint8_t)(Panel::kRamWidth - Panel::kWidth - Panel::kColumnOffset)
                              : Panel::kColumnOffset;
    return (uint8_t)(off + x);
  }

  TinyGFXBus* _bus;
  uint8_t _x = 0;        // pixel column of the next character
  uint8_t _row = 0;      // page of the next character
  uint8_t _invert = 0;   // XORed into every column sent
  bool _synced = false;  // the controller's write position is already at _x / _row
  bool _flip = false;
};
