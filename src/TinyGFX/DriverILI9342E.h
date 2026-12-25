// TinyGFX - ILI9342E (later M5Stack Core2 / Tough / CoreS3)
//
// Not a new revision of the ILI9342C as far as its registers go: power and
// gamma are elsewhere, and what a C is sent must not be sent to an E. Once
// they are set it draws the same: a landscape 320x240 memory, BGR order,
// inversion on. Nothing on the outside of a product tells which one it has;
// DriverILI9342Auto.h asks the controller.
//
// NOT SEEN ON REAL GLASS YET. The register values are those of LovyanGFX, by way
// of M5GFX 0.3.2 (src/lgfx/v1/panel/Panel_ILI9342.hpp); its licence is in
// LICENSE-LovyanGFX.txt.
//
// Include a panel from TinyGFX/panels/ rather than this header directly.
#pragma once
#include <stdint.h>

#include "DriverDcs.h"

// Marks that this driver is in the build. A panel header refuses to be the
// second one for the same driver (docs/GLOSSARY.md 3).
#define TINYGFX_DRIVER_ILI9342E_INCLUDED 1

class TinyGFXDriverILI9342E : public TinyGFXDriverDcs {
 public:
  TinyGFXDriverILI9342E(TinyGFXBus& bus, int16_t w = 320, int16_t h = 240, int16_t rst = -1)
      : TinyGFXDriverDcs(bus, w, h, rst, /*bgr*/ true, /*invert*/ true) {}

  bool init() override {
    startInit();
    sendOwnRegisters();
    finishInit();
    return true;
  }

 protected:
  void sendOwnRegisters() {
    // Command, number of arguments, arguments.
    static const uint8_t kInit[] TINYGFX_FONT_PROGMEM = {
      0xDD, 1, 0x01,
      0xD5, 1, 0x00,
      0xB1, 1, 0x22,
      0xC8, 1, 0x38,
      0xCB, 1, 0x1C,
      0xC9, 1, 0x1A,
      0xCA, 1, 0x1A,
      0xB7, 4, 0x5A, 0x41, 0x11, 0x19,
      0xE4, 15, 0x04, 0x08, 0x11, 0x06, 0x12, 0x07, 0x3A, 0x76, 0x47, 0x07, 0x0F, 0x0A, 0x11, 0x19,
        0x05,
      0xE5, 15, 0x02, 0x03, 0x07, 0x06, 0x12, 0x07, 0x36, 0x5F, 0x48, 0x06, 0x10, 0x0C, 0x16, 0x14,
        0x09,
    };
    sendTable(kInit, sizeof(kInit));
  }
};
