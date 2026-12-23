#include <MinimalDisplay.h>
using MinimalDisplay::lcd;

void setup() {
  MinimalDisplay::begin();
  lcd.setFont(&MinimalDisplay::fonts::body);
  lcd.drawString("Hello", 8, 8);
}
void loop() {}
