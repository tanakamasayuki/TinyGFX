// Every kind of item TinyGFXBuilder has, in every variation, drawn by TinyGFX
// from the generated header. The test holds the page's preview to this.
#include <EveryDisplay.h>
#include <TinyGFX/MemoryTarget.h>
#include <tgfx_test.h>

using EveryDisplay::lcd;

static const int W = 320, H = 240;
static uint16_t mem[W * H];
TinyGFXMemoryTarget target(mem, W, H);
TinyGFX g(target);

void setup() {
  Serial.begin(115200);
  tgfxTestBegin("builder_every");
  g.begin();
  EveryDisplay::Shapes::draw(g);
  tgfxShot("Shapes", mem, W, H);
  EveryDisplay::Texts::draw(g);
  EveryDisplay::Texts::left(g, "12:34");
  EveryDisplay::Texts::middle(g, "jy 7");
  EveryDisplay::Texts::right(g, "99");
  EveryDisplay::Texts::narrow(g, "wide");
  tgfxShot("Texts", mem, W, H);
  g.fillScreen(0x0000);
  EveryDisplay::Dialog::draw(g);
  EveryDisplay::Dialog::count(g, "42");
  tgfxShot("Dialog", mem, W, H);
  tgfxReport("begin", EveryDisplay::begin() ? 1 : 0);
  tgfxReport("width", lcd.width());
  tgfxReport("height", lcd.height());
  tgfxTestDone();
}
void loop() {}
