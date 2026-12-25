// The screen "Alert", made with TinyGFXBuilder and written again by it. Your own code goes into the .ino.
#pragma once
#include "Display.h"
#include "MainScreen.h"

// Goes over mainScreen.
class AlertScreen {
 public:
  void show() { shown = this; redraw(0, 0, lcd.width(), lcd.height()); }
  void over(const char* text) {
    if (keep(overText, text, sizeof(overText))) redraw(20, 31, 88, 18);
  }

  // Draws a part again, if this screen is on the display.
  void redraw(int16_t x, int16_t y, int16_t w, int16_t h) {
    if (shown != this) return;
    panel.render(lcd, [this](TinyGFX& g) { mainScreen.draw(g); draw(g); }, x, y, w, h);
  }

  void draw(TinyGFX& g) {
    g.fillRoundRect(12, 6, 104, 52, 5, 0xFFFF);
    g.setFont(&fontBody);
    g.setTextColor(0x0000);
    g.drawCenterString("Too hot", 64, 9);
    g.setFont(&fontMiddle);
    g.setTextColor(0x0000, 0xFFFF);
    g.drawCenterString(overText, 64, 31);  // over
  }

 private:
  char overText[8] = "88.8";
};
AlertScreen alertScreen;

// TinyGFXBuilder 8fd492e7
