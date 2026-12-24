// TinyGFX - TinyGFXTextBase: what TinyGFXText and TinyGFXText16 share
//
// Not included on its own: include TinyGFX/Text.h (5x8) or TinyGFX/Text16.h
// (7x16). Each is this class with one font fixed at compile time, so the
// height is a constant and nothing is spent on handling the other one.
//
// A font here is a type:
//
//   struct Font {
//     static const uint8_t kWidth;   // columns a character takes, spacing included
//     static const uint8_t kPages;   // 8-pixel rows a character takes
//     static const bool kHasSpace;   // ' ' is in the table (else drawn blank)
//     static const uint8_t* glyph(uint8_t c);  // kPages * kWidth bytes, or nullptr
//   };
//
// with the glyph bytes the way the panel takes them: a page at a time, top
// page first, one byte a column, bit 0 the top row.
//
// Rows are pages - 8 pixels - whatever the font, so that a TinyGFXText and a
// TinyGFXText16 on the same panel agree on where row 2 is, and big digits and
// small labels can share a screen. A character of TinyGFXText16 takes its row
// and the one below.
#pragma once
#include <Arduino.h>  // Print

#include "Bus.h"

template <class Panel, class Font>
class TinyGFXTextBase : public Print {
 public:
  /// Characters across, and rows (of 8 pixels) down.
  static const uint8_t kColumns = (uint8_t)(Panel::kWidth / Font::kWidth);
  static const uint8_t kRows = (uint8_t)(Panel::kHeight / 8);

  /// The bus is the sketch's, as anywhere in TinyGFX: begin Wire or SPI first.
  explicit TinyGFXTextBase(TinyGFXBus& bus) : _bus(&bus) {}

  /// Initialise the panel and clear it. The cursor goes to the top left.
  ///
  /// With two text objects on one panel (a TinyGFXText and a TinyGFXText16),
  /// call it on one of them only: the other needs nothing.
  void begin() {
    _bus->init();
    Panel::sendInit(*_bus, (uint8_t)(Panel::kHeight - 1));
    clear();
  }

  /// Clear the whole screen. The cursor goes to the top left.
  void clear() {
    for (uint8_t p = 0; p < kRows; ++p) clearPage(p, 0, Panel::kWidth);
    setCursor(0, 0);
  }

  /// Clear the line a character at `row` takes (one row for TinyGFXText, two
  /// for TinyGFXText16). The cursor goes to the start of it.
  void clearLine(uint8_t row) {
    setCursor(0, row);
    clearToEndOfLine();
  }

  /// Clear from the cursor to the end of its line; the cursor stays put. For a
  /// number that got shorter: print it, then clear the rest, and nothing the
  /// old one left behind remains - without clearing the line first, which
  /// flickers.
  ///
  /// Cleared means the background of the current mode: dark, or lit after
  /// setInverted(true) - which makes a highlighted line run to the edge.
  void clearToEndOfLine() {
    for (uint8_t p = 0; p < Font::kPages; ++p) clearPage((uint8_t)(_row + p), _x, Panel::kWidth);
  }

  /// Clear from the cursor up to character column `col`, not included; the
  /// cursor stays put. Enough for a value whose longest form is known, and what
  /// stands to the right of it stays:
  ///
  ///     text.setCursor(5, 2);
  ///     text.print(value);       // 3 characters at most
  ///     text.clearTo(8);         // 5 + 3
  ///
  /// It sends only those columns, where clearToEndOfLine() sends the whole rest
  /// of the line. Nothing is cleared when the cursor is there already.
  void clearTo(uint8_t col) {
    const uint8_t end = col < kColumns ? (uint8_t)(col * Font::kWidth) : (uint8_t)Panel::kWidth;
    for (uint8_t p = 0; p < Font::kPages; ++p) clearPage((uint8_t)(_row + p), _x, end);
  }

  /// Move to character `col` of row `row` (both from 0). Rows are 8 pixels.
  void setCursor(uint8_t col, uint8_t row) { setCursorPixel((uint8_t)(col * Font::kWidth), row); }

  /// Move to pixel column `x` of row `row`. With two text objects on one panel,
  /// `small.setCursorPixel(big.getCursorX(), row)` carries on where the other
  /// stopped.
  void setCursorPixel(uint8_t x, uint8_t row) {
    _x = x;
    _row = row;
    _synced = false;
  }

  /// The pixel column the next character goes to.
  uint8_t getCursorX() const { return _x; }
  /// The row the next character goes to.
  uint8_t getCursorY() const { return _row; }

  /// Draw what follows lit-on-dark (false, the default) or dark-on-lit (true).
  void setInverted(bool on) { _invert = on ? 0xFF : 0x00; }

  /// Turn the picture upside down (true) or back (false). It is the panel that
  /// turns it, so this costs nothing per character. Clears the screen, since
  /// what was there is now in the wrong place.
  ///
  /// With two text objects on one panel, call it on both: each keeps its own
  /// idea of where the glass is.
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

  /// One byte, one character. '\n' goes to the start of the next line, '\r' to
  /// the start of this one. A code the font does not have draws nothing. A
  /// character that would run off the right edge goes to the next line; past
  /// the bottom, nothing is drawn.
  size_t write(uint8_t c) override { return write(&c, 1); }

  /// A run of characters - what print() hands over for a string or a number -
  /// in one bus transaction, so that on I2C consecutive characters share
  /// transmissions instead of each paying for an address and a control byte.
  size_t write(const uint8_t* s, size_t n) override {
    _bus->beginTransaction();
    for (size_t i = 0; i < n; ++i) put(s[i]);
    _bus->endTransaction();
    return n;
  }

  using Print::write;

 private:
  /// Clear page `page` from pixel column `x` up to `end`, not included.
  void clearPage(uint8_t page, uint8_t x, uint8_t end) {
    if (page >= kRows) return;
    _bus->beginTransaction();
    Panel::setPosition(*_bus, page, column(x));
    // A byte at a time is the smallest code, and inside one transaction the
    // I2C buses join the bytes into full transmissions anyway.
    for (; x < end; ++x) _bus->writeData(&_invert, 1);
    _bus->endTransaction();
    _synced = false;  // the controller's position is at `end` now
  }

  /// One character, inside the caller's transaction.
  void put(uint8_t c) {
    if (c == '\n') {
      setCursor(0, (uint8_t)(_row + Font::kPages));
      return;
    }
    if (c == '\r') {
      setCursor(0, _row);
      return;
    }
    const uint8_t* g = Font::glyph(c);
    // With the table cut above the space, a space is still a space: a
    // character's width of background. Spacing numbers apart should not need
    // 0x20.. in the table. (Font::kHasSpace is a constant: one of the two
    // branches is all that is compiled.)
    if (g == nullptr && (Font::kHasSpace || c != ' ')) return;
    if (_x + Font::kWidth > Panel::kWidth) setCursor(0, (uint8_t)(_row + Font::kPages));
    if (_row + Font::kPages > kRows) return;
    uint8_t cols[Font::kWidth];
    for (uint8_t p = 0; p < Font::kPages; ++p) {
      for (uint8_t i = 0; i < Font::kWidth; ++i) {
        cols[i] = (uint8_t)(((Font::kHasSpace || g) ? tinygfx_rd8(g + p * Font::kWidth + i) : 0) ^ _invert);
      }
      // One page: consecutive characters follow on, as the controller's
      // column has moved on by itself. Taller: every page of every character
      // needs its own position.
      if (Font::kPages > 1 || !_synced) {
        Panel::setPosition(*_bus, (uint8_t)(_row + p), column(_x));
        _synced = true;
      }
      _bus->writeData(cols, sizeof(cols));
    }
    _x = (uint8_t)(_x + Font::kWidth);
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
  uint8_t _row = 0;      // page of the next character's top
  uint8_t _invert = 0;   // XORed into every column sent
  bool _synced = false;  // the controller's write position is already at _x / _row
  bool _flip = false;
};
