#include <MonoDisplay.h>

static char text[] = "20.0";

void setup() { MonoDisplay::begin(); }
void loop() {
  text[3] = (char)(text[3] == '9' ? '0' : text[3] + 1);
  MonoDisplay::panel.render(MonoDisplay::lcd, [](TinyGFX& g) {
    MonoDisplay::Main::draw(g);
    MonoDisplay::Main::temp(g, text);
  });
  delay(1000);
}
