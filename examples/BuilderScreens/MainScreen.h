// The screen "Main", made with TinyGFXBuilder and written again by it. Your own code goes into the .ino.
#pragma once
#include "Display.h"

class MainScreen {
 public:
  void show() { shown = this; redraw(0, 0, lcd.width(), lcd.height()); }
  void humidity(const char* text) {
    if (keep(humidityText, text, sizeof(humidityText))) redraw(72, 0, 56, 14);
  }
  void temp(const char* text) {
    if (keep(tempText, text, sizeof(tempText))) redraw(0, 25, 108, 27);
  }

  // Draws a part again, if this screen is on the display.
  void redraw(int16_t x, int16_t y, int16_t w, int16_t h) {
    if (shown != this) return;
    panel.render(lcd, [this](TinyGFX& g) { draw(g); }, x, y, w, h);
  }

  void draw(TinyGFX& g) {
    g.fillScreen(0x0000);
    g.setFont(&fontBody);
    g.setTextColor(0xFFFF);
    g.drawString("Room", 0, 0);
    g.setTextColor(0xFFFF, 0x0000);
    g.drawRightString(humidityText, 128, 0);  // humidity
    g.drawFastHLine(0, 16, 128, 0xFFFF);
    g.setFont(&fontBig);
    g.drawRightString(tempText, 108, 25);  // temp
    g.setFont(&fontBody);
    g.setTextColor(0xFFFF);
    g.drawRightString("C", 127, 37);
  }

 private:
  char humidityText[8] = "100%";
  char tempText[8] = "-12.5";
};
MainScreen mainScreen;

// TinyGFXBuilder 22299e3b
