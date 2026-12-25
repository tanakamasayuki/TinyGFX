// Every example, run whole - setup(), then loop() as often as it takes - through
// its real bus into a model of its panel. The pictures in docs/images/examples
// are what comes out here, so what the documentation shows is what is drawn.
#define TINYGFX_TEXT16_FIRST '-'
#define TINYGFX_TEXT16_LAST ':'
#define TINYGFX_TEXT_SYMBOLS 1
#define TGFX_HOST_PROBE_SPI 1
#include <TinyGFX.h>
#include <TinyGFX/BusCapture.h>
#include <TinyGFX/BusI2C.h>
#include <TinyGFX/BusSPI.h>
#include <TinyGFX/BusSoftSPI.h>
#include <TinyGFX/FontCell.h>
#include <TinyGFX/MemoryTarget.h>
#include <TinyGFX/Text.h>
#include <TinyGFX/Text16.h>
#include <TinyGFX/TileCanvas.h>
#include <TinyGFX/panels/ILI9342_320x240.h>
#include <TinyGFX/panels/SSD1306_128x64.h>
#include <TinyGFX/panels/ST7789_240x240.h>
#include <tgfx_host_probe.h>
#include <tgfx_test.h>

// Three examples bring the same tgfx_clock.h. #pragma once lets one of the
// copies in, which has to be outside of all the namespaces then.
#include <../examples/HelloWorld/tgfx_clock.h>

// More than one panel is included here; in the examples there is one.
#undef TINYGFX_PANEL
#define TINYGFX_PANEL TinyGFXPanelSSD1306_128x64
// They wait between two readings, and one changes its screen by the clock.
#define delay(ms) ((void)(ms))
#define millis() 0UL

// All they include is above, so nothing of it lands in the namespaces. The path
// is from src/, which is where the library is included from.
namespace hello {
#include <../examples/HelloWorld/HelloWorld.ino>
}
namespace shapes {
#include <../examples/Shapes/Shapes.ino>
}
namespace flicker {
#include <../examples/FlickerFree/FlickerFree.ino>
}
namespace hardware {
#include <../examples/HardwareSPI/HardwareSPI.ino>
}
namespace display {
#include <../examples/BuilderDisplay/BuilderDisplay.ino>
}
namespace m5stack {
#include <../examples/M5StackBasic/M5StackBasic.ino>
}
namespace oled {
#include <../examples/OledI2C/OledI2C.ino>
}
namespace oledtext {
#include <../examples/OledText/OledText.ino>
}
namespace oledtext16 {
#include <../examples/OledText16/OledText16.ino>
}
namespace oledgraph {
#include <../examples/OledTextGraph/OledTextGraph.ino>
}
namespace screens {
#undef TINYGFX_MONO_BUFFER_PAGES
#include <../examples/BuilderScreens/BuilderScreens.ino>
}

static uint16_t gram[320 * 240];
// What a panel holds at power-on: a color that none of the examples draws.
static const uint16_t UNTOUCHED = 0xA815;

static void run(void (*setup)(), void (*loop)(), int times) {
  setup();
  for (int i = 0; i < times; ++i) loop();
}

static void color(const char* name, void (*setup)(), void (*loop)(), int times) {
  TinyGFXBusCapture sink(gram, 240, 240);
  sink.fill(UNTOUCHED);
  TgfxPinProbe probe(sink, /*sck*/ 5, /*mosi*/ 6, /*dc*/ 3, /*cs*/ 4);
  probe.attach();
  run(setup, loop, times);
  probe.detach();
  tgfxShot(name, gram, 240, 240);
}

static void hardwareSpi(const char* name, void (*setup)(), void (*loop)(), uint8_t dc, int w, int h) {
  TinyGFXBusCapture sink(gram, (uint16_t)w, (uint16_t)h);
  sink.fill(UNTOUCHED);
  TgfxSpiProbe probe(sink, dc);
  probe.attach();
  run(setup, loop, 0);
  probe.detach();
  tgfxShot(name, gram, w, h);
}

// A model of an SSD1306: the column / page window, and the bytes put in it.
static const int W = 128, H = 64;
static uint8_t model[W * H / 8];
static uint8_t cmd, arg, args[2];
static int c0, c1, p0, col, page;

static uint8_t onWire(uint8_t addr, const uint8_t* d, size_t len, bool, void*) {
  if (addr != 0x3C || len == 0) return 2;
  for (size_t i = 1; i < len; ++i) {
    if (d[0] == 0x40) {
      if (page < H / 8 && col < W) model[page * W + col] = d[i];
      if (++col > c1) { col = c0; ++page; }
    } else if (cmd != 0) {
      args[arg++] = d[i];
      if (arg < 2) continue;
      if (cmd == 0x21) { c0 = col = args[0]; c1 = args[1]; }
      else             { p0 = page = args[0]; }
      cmd = arg = 0;
    } else if (d[i] == 0x21 || d[i] == 0x22) {
      cmd = d[i];
    }
  }
  return 0;
}

static void lookAt(const char* name) {
  for (int y = 0; y < H; ++y)
    for (int x = 0; x < W; ++x) gram[y * W + x] = ((model[(y >> 3) * W + x] >> (y & 7)) & 1) ? 0xFFFF : 0x0000;
  tgfxShot(name, gram, W, H);
}

static void mono(const char* name, void (*setup)(), void (*loop)(), int times) {
  memset(model, 0xA5, sizeof(model));
  cmd = arg = 0;
  c0 = p0 = col = page = 0;
  c1 = W - 1;
  run(setup, loop, times);
  lookAt(name);
}

void setup() {
  Serial.begin(115200);
#if !TGFX_HOST_PROBE
  Serial.println("TEST skip example_pictures");
  Serial.println("TEST done");
#else
  tgfxTestBegin("example_pictures");
  randomSeed(5);
  color("HelloWorld", hello::setup, hello::loop, 0);
  color("Shapes", shapes::setup, shapes::loop, 0);
  color("FlickerFree", flicker::setup, flicker::loop, 40);
  color("BuilderDisplay", display::setup, display::loop, 45);
  hardwareSpi("HardwareSPI", hardware::setup, hardware::loop, /*dc*/ 3, 240, 240);
  hardwareSpi("M5StackBasic", m5stack::setup, m5stack::loop, /*dc*/ 27, 320, 240);
  Wire.setWriteHook(onWire, nullptr);
  mono("OledI2C", oled::setup, oled::loop, 0);
  mono("OledText", oledtext::setup, oledtext::loop, 43);
  mono("OledText16", oledtext16::setup, oledtext16::loop, 6);
  randomSeed(99);  // a walk that uses the height of the graph
  mono("OledTextGraph", oledgraph::setup, oledgraph::loop, 126);
  mono("BuilderScreens", screens::setup, screens::loop, 1);
  screens::recordsScreen.show();  // comes by itself after a while
  lookAt("BuilderScreens-2");
  for (int i = 0; i < 40; ++i) screens::loop();  // until it is too hot
  lookAt("BuilderScreens-3");
  tgfxTestDone();
#endif
}
void loop() {}
