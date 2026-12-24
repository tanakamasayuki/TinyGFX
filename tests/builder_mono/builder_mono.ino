// A sketch TinyGFXBuilder has written, run whole: setup() starts the panel and
// draws a page at a time, through the real I2C bus, into a model of the panel.
#include <TinyGFX.h>
#define TINYGFX_MONO_BUFFER_PAGES 1  // the same as the panel below is given; for less code
#include <TinyGFX/BusI2C.h>
#include <TinyGFX/panels/SSD1306_128x64.h>
#include <TinyGFX/FontCell.h>
#include <tgfx_test.h>

// What the page gives, byte for byte (tests/builder_gen/builder.mjs samples).
// Everything it includes is above, so nothing of it lands in here.
namespace made {
#include "MonoDisplay.h"
}
// The same project, as a class.
namespace classes {
#include "MonoClass.h"
}

static const int W = 128, H = 64;

// A model of an SSD1306: the column / page window, and the bytes put in it.
static uint8_t model[W * H / 8];
static uint8_t cmd = 0, arg = 0, args[2];
static int c0 = 0, c1 = W - 1, p0 = 0, col = 0, page = 0;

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

static uint16_t image[W * H];
static void shot(const char* name) {
  for (int y = 0; y < H; ++y)
    for (int x = 0; x < W; ++x)
      image[y * W + x] = ((model[(y >> 3) * W + x] >> (y & 7)) & 1) ? 0xFFFF : 0x0000;
  tgfxShot(name, image, W, H);
}

void setup() {
  Serial.begin(115200);
  tgfxTestBegin("builder_mono");
  Wire.setWriteHook(onWire, nullptr);
  for (unsigned i = 0; i < sizeof(model); ++i) model[i] = 0xA5;  // anything at power-on
  made::setup();
  shot("setup");
  for (unsigned i = 0; i < sizeof(model); ++i) model[i] = 0xA5;
  classes::setup();
  shot("class");
  classes::mainScreen.temp("7");
  shot("changed");
  tgfxTestDone();
}
void loop() {}
