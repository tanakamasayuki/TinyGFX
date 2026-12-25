// TinyGFX - Hello World
//
// The smallest thing that puts a rectangle and some text on an ST7789.
//
// The bus is software SPI - nothing but pinMode and digitalWrite - so it runs
// on every Arduino core. Where hardware SPI is available, see the HardwareSPI
// example instead.
//
// The font is bundled with this sketch; TinyGFX ships no font data itself.
#include <TinyGFX.h>
#include <TinyGFX/BusSoftSPI.h>
#include <TinyGFX/panels/ST7789_240x240.h>

#include <TinyGFX/FontCell.h>
#include "tgfx_clock.h"

static const TinyGFXFontRef clockFont = {&tgfxClock, &tinygfxFontCellOps};

// Change these to match your wiring
static const int16_t PIN_SCK = 5;
static const int16_t PIN_MOSI = 6;
static const int16_t PIN_DC = 3;
static const int16_t PIN_CS = 4;
static const int16_t PIN_RST = 2;  // -1 if the module has no reset pin

TinyGFXBusSoftSPI bus(PIN_SCK, PIN_MOSI, PIN_DC, PIN_CS);
TinyGFXPanelST7789_240x240 panel(bus, PIN_RST);
TinyGFX lcd(panel);

void setup() {
  lcd.begin();
  // Common panel adjustments - uncomment what your module needs
  // (docs/PANEL_TUNING.md):
  // panel.invertDisplay(false);     // colours come out inverted
  // panel.setRgbOrder(false);       // red and blue swapped
  // panel.setMirror(true, false);   // mirrored left-right
  lcd.setRotation(1);
  lcd.fillScreen(TFT_BLACK);

  lcd.fillRect(20, 80, 200, 80, TFT_NAVY);
  lcd.drawRect(20, 80, 200, 80, TFT_WHITE);

  lcd.setFont(&clockFont);
  lcd.setTextColor(TFT_WHITE);
  lcd.setTextSize(6);
  lcd.drawString("12:34", 45, 102);
}

void loop() {}
