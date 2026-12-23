#include <ColorDisplay.h>
using ColorDisplay::lcd;

static char text[] = "20.0";

void setup() {
  ColorDisplay::begin();
  ColorDisplay::Main::draw(lcd);
}
void loop() {
  text[3] = (char)(text[3] == '9' ? '0' : text[3] + 1);
  ColorDisplay::Main::battery(lcd, text);
  ColorDisplay::Main::temp(lcd, text);
  ColorDisplay::Main::humidity(lcd, text);
  delay(1000);
}
