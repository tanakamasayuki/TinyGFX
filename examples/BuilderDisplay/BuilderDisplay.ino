// TinyGFX - BuilderDisplay
//
// A screen laid out in TinyGFXBuilder. ColorDisplay.h is what the page wrote:
// the panel, two fonts with only the characters in use, and the screen. Open
// "Examples > Colour" in the page to change it.
// https://tanakamasayuki.github.io/TinyGFX/builder/
//
// The page places things; this sketch supplies the values, and draws the graph
// itself inside the area reserved for it.
#include "ColorDisplay.h"
using ColorDisplay::lcd;

static int16_t tenths = 215;   // 21.5 degrees
static int16_t column = 0;

/// 215 -> "21.5". The screen functions take text, so how a number looks is
/// up to the sketch - and nothing here pulls in printf or floating point.
static const char* oneDecimal(int16_t v, const char* unit, char* out) {
  char* p = out;
  if (v < 0) { *p++ = '-'; v = -v; }
  if (v >= 1000) *p++ = (char)('0' + v / 1000 % 10);
  if (v >= 100) *p++ = (char)('0' + v / 100 % 10);
  *p++ = (char)('0' + v / 10 % 10);
  *p++ = '.';
  *p++ = (char)('0' + v % 10);
  while (*unit) *p++ = *unit++;
  *p = 0;
  return out;
}

void setup() {
  ColorDisplay::begin();
  ColorDisplay::Main::draw(lcd);               // everything that does not change
  ColorDisplay::Main::battery(lcd, "100%");
}

void loop() {
  tenths += random(-6, 7);
  if (tenths < 150) tenths = 150;
  if (tenths > 300) tenths = 300;

  char text[10];
  ColorDisplay::Main::temp(lcd, oneDecimal(tenths, "", text));       // only its own box is drawn
  ColorDisplay::Main::humidity(lcd, oneDecimal((int16_t)(800 - tenths), "%", text));

  // The reserved area: coordinates only, and the sketch does as it likes.
  const ColorDisplay::Area a = ColorDisplay::Main::graph;
  const int16_t h = (int16_t)((int32_t)(tenths - 150) * (a.h - 1) / 150);
  const int16_t x = (int16_t)(a.x + column);
  lcd.fillRect(x, a.y, 4, a.h, TFT_BLACK);
  lcd.fillRect(x, (int16_t)(a.y + a.h - 1 - h), 3, (int16_t)(h + 1), TFT_GREEN);
  column += 4;
  if (column > a.w - 4) column = 0;
  delay(500);
}
