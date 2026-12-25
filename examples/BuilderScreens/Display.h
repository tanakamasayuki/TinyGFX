// The display, 128x64, and what the screens share, made with TinyGFXBuilder and written again by it. Your own code goes into the .ino.
#pragma once
#define TINYGFX_MONO_BUFFER_PAGES 1  // the same as the panel below is given; for less code
#include <TinyGFX.h>
#include <TinyGFX/BusI2C.h>
#include <TinyGFX/panels/SSD1306_128x64.h>
#include <TinyGFX/FontCell.h>
#include "DisplayData.h"

uint8_t buffer[128 * 1];  // 8 of the rows at a time
TinyGFXBusI2C bus(Wire, /*address*/ 0x3C);
TinyGFXPanelSSD1306_128x64 panel(bus, buffer, /*bufferPages*/ 1);
TinyGFX lcd(panel);

// Call this first in setup().
inline void startDisplay() {
  Wire.begin();
  lcd.begin();
}

// The screen that is on the display.
const void* shown = nullptr;

// Takes over a text, as much of it as there is room for. False when it is the same as before.
bool keep(char* to, const char* from, uint16_t room) {
  bool changed = false;
  while (--room) {
    if (*to != *from) changed = true;
    *to++ = *from;
    if (!*from++) break;
  }
  return changed;
}

// TinyGFXBuilder 47c0c122
