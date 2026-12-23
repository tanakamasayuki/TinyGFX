// The colour reference header (common_libs/tgfx_builder), end to end:
// ColorDisplay::begin() and its screen functions, through the real software SPI
// bus, into a model of the panel.
#include <ColorDisplay.h>
#include <TinyGFX/BusCapture.h>
#include <TinyGFX/TileCanvas.h>
#include <tgfx_host_probe.h>
#include <tgfx_test.h>

using ColorDisplay::lcd;

static const int W = 240, H = 240;
static uint16_t gram[W * H];
TinyGFXBusCapture sink(gram, W, H);
static uint16_t band[W * 16];

static void scene(TinyGFX& g, const char* battery, const char* temp, const char* humidity) {
  ColorDisplay::Main::draw(g);
  ColorDisplay::Main::battery(g, battery);
  ColorDisplay::Main::temp(g, temp);
  ColorDisplay::Main::humidity(g, humidity);
}

static void values(const char* battery, const char* temp, const char* humidity) {
  ColorDisplay::Main::battery(lcd, battery);
  ColorDisplay::Main::temp(lcd, temp);
  ColorDisplay::Main::humidity(lcd, humidity);
}

void setup() {
  Serial.begin(115200);
#if !TGFX_HOST_PROBE
  Serial.println("TEST skip builder_color");
  Serial.println("TEST done");
#else
  tgfxTestBegin("builder_color");
  TgfxPinProbe probe(sink, /*sck*/ 5, /*mosi*/ 6, /*dc*/ 3, /*cs*/ 4);
  probe.attach();

  sink.fill(0xF81F);  // what a panel holds at power-on is anything
  tgfxReport("begin", ColorDisplay::begin() ? 1 : 0);
  tgfxShot("begin", gram, W, H);

  ColorDisplay::Main::draw(lcd);
  tgfxShot("fixed", gram, W, H);

  // Long values, short ones over them, then the short ones on a fresh screen.
  values("100%", "-12.5", "45.6%");
  tgfxShot("long", gram, W, H);
  values("5%", "7", "8%");
  tgfxShot("short", gram, W, H);
  scene(lcd, "5%", "7", "8%");
  tgfxShot("fresh", gram, W, H);
  values("", "", "");
  tgfxShot("empty", gram, W, H);

  // The same functions through TileCanvas. begin() has already started the
  // panel, so setRotation() is what sizes the canvas - canvas.begin() would
  // reset the panel a second time.
  const int rows[] = {1, 7, 16};
  for (int i = 0; i < 3; ++i) {
    TinyGFXTileCanvas canvas(ColorDisplay::panel, band, (uint32_t)(W * rows[i]));
    canvas.setRotation(lcd.getRotation());
    sink.fill(0xF81F);
    const bool ok = canvas.render([](TinyGFX& g) { scene(g, "5%", "7", "8%"); });
    char name[16];
    snprintf(name, sizeof(name), "tile%d", rows[i]);
    tgfxReport(name, ok ? 1 : 0);
    tgfxShot(name, gram, W, H);
  }
  probe.detach();
  tgfxTestDone();
#endif
}
void loop() {}
