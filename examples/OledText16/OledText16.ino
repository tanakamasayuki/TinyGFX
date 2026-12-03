// TinyGFX - OledText16
//
// Big digits and small labels on a monochrome OLED, with no framebuffer.
// TinyGFXText16 is TinyGFXText at twice the height: a 7x14 font in a 7x16
// cell, 18 characters x 4 lines on a 128x64. The two share the panel and
// count rows the same way - 8 pixels - so a big line at row 2 takes rows 2
// and 3, and a small label can sit on either.
//
// Both fonts are built in. To save flash, keep only what the big font draws:
#define TINYGFX_TEXT16_FIRST '-'   // - . / 0-9 :  (a space always draws)
#define TINYGFX_TEXT16_LAST  ':'
// The special symbols (degree, arrows, battery...) are for both fonts:
#define TINYGFX_TEXT_SYMBOLS 1
#include <TinyGFX.h>
#include <TinyGFX/BusI2C.h>
#include <TinyGFX/panels/SSD1306_128x64.h>   // or panels/SH1106_128x64.h
#include <TinyGFX/Text.h>
#include <TinyGFX/Text16.h>
#include <Wire.h>

TinyGFXBusI2C bus(Wire, /*address*/ 0x3C);
TinyGFXText<TINYGFX_PANEL> small(bus);     // 25 characters x 8 rows
TinyGFXText16<TINYGFX_PANEL> big(bus);     // 18 characters x 4 lines

void setup() {
  Wire.begin();   // the sketch owns the bus; TinyGFX never begins it
  small.begin();  // initialises the panel and clears it - one of the two is enough
  // Common adjustments - uncomment what you need:
  // small.setFlip(true); big.setFlip(true);   // upside down: tell both
  // small.setContrast(0x40);                  // dimmer (0-255)

  small.setCursor(0, 0);          // column, row - rows are 8 pixels
  small.print("Temperature");
  small.setCursor(0, 7);
  small.print("Batt " TGFX_SYM_BATTERY_FULL);
}

void loop() {
  static int tenths = 200;        // a reading to show: 20.0 .. 29.9
  big.setCursor(0, 2);            // rows 2 and 3
  big.print(tenths / 10);
  big.print('.');
  big.print(tenths % 10);
  // The unit goes right after the number, on the lower half of the big line
  small.setCursorPixel(big.getCursorX(), 3);
  small.print(TGFX_SYM_DEG "C");
  small.clearToEndOfLine();       // nothing left over if the number got shorter
  tenths = tenths >= 299 ? 200 : tenths + 7;
  delay(500);
}
