// TinyGFX - ILI9342C or ILI9342E, whichever answers
//
// The same M5Stack Core2, Tough or CoreS3 has come with either, and nothing on
// the outside tells which. init() asks: it writes two registers only the E has
// and reads them back. An E is then sent its own registers, a C is not. For a
// board that is known to have the one or the other, take its panel header from
// TinyGFX/panels/ instead: that saves the question.
//
//   #include <TinyGFX/DriverILI9342Auto.h>
//   TinyGFXBusSPI bus(SPI, /*dc*/ 15, /*cs*/ 5);      // a Core2
//   TinyGFXDriverILI9342Auto panel(bus);
//   TinyGFX lcd(panel);
//
//   SPI.begin();
//   bus.setReadPins(/*sck*/ 18, /*sda*/ 23);          // before lcd.begin()
//   lcd.begin();
//
// It reads through the data line, so TinyGFXBusSPI has to know the pins. On a
// bus that cannot read, nothing answers and the panel is taken for a C.
//
// NOT SEEN ON REAL GLASS YET. The question is the one M5GFX 0.3.2 asks
// (src/board_detect/m5/board_registry.inl).
#pragma once
#include <stdint.h>

#include "DriverILI9342E.h"

class TinyGFXDriverILI9342Auto : public TinyGFXDriverILI9342E {
 public:
  TinyGFXDriverILI9342Auto(TinyGFXBus& bus, int16_t w = 320, int16_t h = 240, int16_t rst = -1)
      : TinyGFXDriverILI9342E(bus, w, h, rst) {}

  bool init() override {
    startInit();
    ask();
    if (_e) sendOwnRegisters();
    finishInit();
    return true;
  }

  /// Which one it was. Known once lcd.begin() has returned.
  bool isE() const { return _e; }

 private:
  void ask() {
    static const uint8_t kWrite[] TINYGFX_FONT_PROGMEM = {0xD9, 1, 0x00, 0xDD, 1, 0x01, 0xCB, 1, 0x1C};
    static const uint8_t kDone[] TINYGFX_FONT_PROGMEM = {0xD9, 1, 0x00};
    sendTable(kWrite, sizeof(kWrite));
    _e = parameter(0xDD) == 0x01 && parameter(0xCB) == 0x1C;
    sendTable(kDone, sizeof(kDone));
  }

  /// The first parameter of a register, by way of D9h: no dummy byte comes
  /// first, and the top bit is not to be relied on.
  uint8_t parameter(uint8_t reg) {
    const uint8_t script[5] = {0xD9, 1, 0x11, reg, 0};
    uint8_t v = 0;
    _bus->readSequence(script, 5, 0, &v, 1);
    return (uint8_t)(v & 0x7F);
  }

  bool _e = false;
};
