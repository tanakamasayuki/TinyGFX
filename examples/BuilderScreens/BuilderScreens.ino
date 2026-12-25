// TinyGFX - BuilderScreens
//
// Three screens on a 128x64 I2C OLED: the room now, the highest and lowest so
// far, and a warning that opens over the first when it gets too hot.
//
// Wiring: SDA and SCL to the board's own I2C pins, 3V3 and GND. Address 0x3C.
//
// Everything in this file is written by hand. The other files are from
// TinyGFXBuilder, with "A class for each screen" and "A file for each screen"
// chosen under "How it is made":
//
//   Screens.h       includes the others
//   MainScreen.h, RecordsScreen.h, AlertScreen.h   one screen each
//   Display.h       the panel, the wiring, startDisplay()
//   DisplayData.h   the fonts
//
// To change them, open the example "Several screens and a dialog" there and save
// into this folder: they are written again, and this file stays as it is.
// https://tanakamasayuki.github.io/TinyGFX/
//
// What to look for:
//
//   mainScreen.show()        puts a screen on the display
//   mainScreen.temp("21.5")  changes a value. On another screen it is only
//                            remembered, and is right when this one comes back
//
// So loop() gives every value to every screen each time and does not ask which
// one is showing. Only what has changed is drawn.
#include "Screens.h"

const int16_t HOT = 280;  // tenths of a degree, as all temperatures here

/// 215 -> "21.5". No float and no printf(): both are large on a small board.
const char* oneDecimal(int16_t v, char* out) {
  char* p = out;
  if (v < 0) { *p++ = '-'; v = (int16_t)-v; }
  if (v >= 100) *p++ = (char)('0' + v / 100 % 10);
  *p++ = (char)('0' + v / 10 % 10);
  *p++ = '.';
  *p++ = (char)('0' + v % 10);
  *p = 0;
  return out;
}

/// Stands in for a sensor: up to 32.0 degrees and back down to 20.0.
int16_t readTemp() {
  static int16_t temp = 215, step = 2;
  if (temp >= 320) step = -2;
  if (temp <= 200) step = 2;
  return temp = (int16_t)(temp + step);
}

/// Every value, to every screen that has it.
void giveValues(int16_t temp) {
  static int16_t highest = -999, lowest = 999;
  if (temp > highest) highest = temp;
  if (temp < lowest) lowest = temp;

  char text[8];
  oneDecimal(temp, text);
  mainScreen.temp(text);
  alertScreen.over(text);
  recordsScreen.highest(oneDecimal(highest, text));
  recordsScreen.lowest(oneDecimal(lowest, text));

  const int16_t humidity = (int16_t)(80 - temp / 10);  // the warmer, the drier
  const char percent[] = {(char)('0' + humidity / 10), (char)('0' + humidity % 10), '%', 0};
  mainScreen.humidity(percent);
}

/// Which screen is to be on the display. Put your own buttons here.
void chooseScreen(int16_t temp) {
  if (temp >= HOT) {
    if (shown != &alertScreen) alertScreen.show();
    return;
  }
  const bool records = millis() / 5000 % 2;  // the two take turns, 5 seconds each
  if (records && shown != &recordsScreen) recordsScreen.show();
  if (!records && shown != &mainScreen) mainScreen.show();
}

void setup() {
  startDisplay();
  giveValues(readTemp());  // first, so that the first picture is right already
  mainScreen.show();
}

void loop() {
  const int16_t temp = readTemp();
  giveValues(temp);
  chooseScreen(temp);
  delay(200);
}
