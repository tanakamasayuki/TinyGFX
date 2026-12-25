// TinyGFX - JD9853 (the 240x240 of an M5Stack ChainCaptain)
//
// Another DCS controller, but one that has to be sent registers of its own
// first. RGB order and inversion off. The memory is 240x320, so a 240x240 needs
// setGramSize(240, 320) - panels/JD9853_240x240.h has it.
//
// NOT SEEN ON REAL GLASS YET. The register values are those of LovyanGFX, by way
// of M5GFX 0.3.2 (src/lgfx/v1/panel/Panel_JD9853.hpp); its licence is in
// LICENSE-LovyanGFX.txt.
//
// Include a panel from TinyGFX/panels/ rather than this header directly.
#pragma once
#include <stdint.h>

#include "DriverDcs.h"

// Marks that this driver is in the build. A panel header refuses to be the
// second one for the same driver (docs/GLOSSARY.md 3).
#define TINYGFX_DRIVER_JD9853_INCLUDED 1

class TinyGFXDriverJD9853 : public TinyGFXDriverDcs {
 public:
  TinyGFXDriverJD9853(TinyGFXBus& bus, int16_t w = 240, int16_t h = 240, int16_t rst = -1)
      : TinyGFXDriverDcs(bus, w, h, rst, /*bgr*/ false, /*invert*/ false) {}

  bool init() override {
    // Command, number of arguments, arguments.
    static const uint8_t kInit[] TINYGFX_FONT_PROGMEM = {
      0xDF, 2, 0x98, 0x53,
      0xDE, 1, 0x00,
      0xB2, 1, 0x38,
      0xB7, 4, 0x00, 0x29, 0x00, 0x51,
      0xBB, 6, 0x28, 0x2F, 0x55, 0x73, 0x63, 0xF0,
      0xC0, 2, 0x22, 0xA2,
      0xC1, 1, 0x12,
      0xC3, 8, 0x7D, 0x08, 0x08, 0x0C, 0xC2, 0x72, 0x22, 0x88,
      0xC4, 12, 0x00, 0x00, 0xA0, 0x79, 0x0A, 0x0B, 0x16, 0x79, 0x0A, 0x0B, 0x16, 0x82,
      0xC8, 32, 0x3F, 0x29, 0x23, 0x20, 0x27, 0x2D, 0x2A, 0x2B, 0x2A, 0x28, 0x25, 0x17, 0x12, 0x0D,
        0x07, 0x02, 0x3F, 0x29, 0x23, 0x20, 0x27, 0x2D, 0x2A, 0x2B, 0x2A, 0x28, 0x25, 0x17, 0x12,
        0x0D, 0x07, 0x02,
      0xD0, 5, 0x04, 0x04, 0x6A, 0x1C, 0x03,
      0xD7, 2, 0x00, 0x20,
      0xE6, 1, 0x10,
      0xDE, 1, 0x01,
      0xBB, 1, 0x04,
      0xD7, 1, 0x12,
      0xB7, 5, 0x03, 0x13, 0xE5, 0x38, 0x38,
      0xC1, 3, 0x14, 0x15, 0xC0,
      0xC2, 2, 0x06, 0x3A,
      0xC4, 2, 0x72, 0x12,
      0xBE, 1, 0x00,
      0xDE, 1, 0x00,
      0x35, 1, 0x00,
    };
    startInit();
    sendTable(kInit, sizeof(kInit));
    finishInit();
    // 16bit/pixel is 0x05 for this one in LovyanGFX, not the usual 0x55.
    const uint8_t colmod = 0x05;
    _bus->beginTransaction();
    cmdData(0x3A, &colmod, 1);
    _bus->endTransaction();
    return true;
  }

  /// In the two rotations that swap the axes it wants its rows set to the end
  /// first, before the columns (as LovyanGFX does for this family).
  void setWindow(uint16_t xs, uint16_t ys, uint16_t xe, uint16_t ye) override {
    if (_rot & 1) {
      const uint8_t far4[4] = {0xFF, 0xFF, 0xFF, 0xFF};
      cmdData(0x2B, far4, 4);
    }
    TinyGFXDriverDcs::setWindow(xs, ys, xe, ye);
  }
};
