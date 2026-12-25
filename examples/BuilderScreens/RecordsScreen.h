// The screen "Records", made with TinyGFXBuilder and written again by it. Your own code goes into the .ino.
#pragma once
#include "Display.h"

class RecordsScreen {
 public:
  void show() { shown = this; redraw(0, 0, lcd.width(), lcd.height()); }
  void highest(const char* text) {
    if (keep(highestText, text, sizeof(highestText))) redraw(72, 22, 56, 14);
  }
  void lowest(const char* text) {
    if (keep(lowestText, text, sizeof(lowestText))) redraw(72, 42, 56, 14);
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
    g.drawString("Since power-on", 0, 0);
    g.drawFastHLine(0, 16, 128, 0xFFFF);
    g.drawString("Highest", 0, 22);
    g.setTextColor(0xFFFF, 0x0000);
    g.drawRightString(highestText, 128, 22);  // highest
    g.setTextColor(0xFFFF);
    g.drawString("Lowest", 0, 42);
    g.setTextColor(0xFFFF, 0x0000);
    g.drawRightString(lowestText, 128, 42);  // lowest
  }

 private:
  char highestText[8] = "-12.5";
  char lowestText[8] = "-12.5";
};
RecordsScreen recordsScreen;

// TinyGFXBuilder bb6b8f4f
