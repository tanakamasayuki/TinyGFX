// TinyGFX - OledText
//
// Text only, on a monochrome OLED, with no framebuffer and no font to make.
// TinyGFXText sends each character straight to the panel: the font is built
// in, stored the way the panel takes it, so a character is five bytes.
//
// It is the smallest way to put text on an SSD1306 / SH1106 - small enough for
// a CH32V003 - and it is deliberately limited: one 5x8 font (ASCII plus 32
// special symbols), lines on 8-pixel rows, no shapes. For anything more, use the
// ordinary TinyGFX drawing (see the OledI2C example).
//
// The special symbols (degree, arrows, battery, signal...) are compiled in only
// when asked for, before the include:
#define TINYGFX_TEXT_SYMBOLS 1
// The ASCII range can be cut down the same way, to save flash (a space always
// draws, even outside the range):
// #define TINYGFX_TEXT_FIRST '+'   // + , - . / 0-9 :
// #define TINYGFX_TEXT_LAST  ':'
#include <TinyGFX.h>
#include <TinyGFX/BusI2C.h>
#include <TinyGFX/panels/SSD1306_128x64.h>   // or panels/SH1106_128x64.h
#include <TinyGFX/Text.h>
#include <Wire.h>

TinyGFXBusI2C bus(Wire, /*address*/ 0x3C);
TinyGFXText<TINYGFX_PANEL> text(bus);   // 25 characters x 8 rows on a 128x64

void setup() {
  Wire.begin();  // the sketch owns the bus; TinyGFX never begins it
  text.begin();  // initialises the panel and clears it
  // Common adjustments - uncomment what you need:
  // text.setFlip(true);         // module mounted upside down
  // text.setContrast(0x40);     // dimmer (0-255)

  text.setCursor(0, 0);          // column, row - in characters
  text.print("TinyGFX text");
  text.setCursor(0, 2);
  text.print("Temp 23.5" TGFX_SYM_DEG "C");
  text.setCursor(0, 3);
  text.print("Batt " TGFX_SYM_BATTERY_HALF "  Sig " TGFX_SYM_SIGNAL_FULL);

  text.setInverted(true);        // dark on lit, for a highlighted line
  text.setCursor(0, 7);
  text.print(" OK " TGFX_SYM_CHECK " ");
  text.setInverted(false);
}

void loop() {
  static unsigned long count = 0;
  text.setCursor(0, 5);
  text.print("Count ");
  text.print(count++);
}
