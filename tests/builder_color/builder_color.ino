// Two sketches TinyGFXBuilder has written, run whole: setup() starts the panel
// and draws, through the real software SPI bus, into a model of the panel. The
// one draws straight to the panel, the other in bands of 7 rows.
#include <TinyGFX.h>
#include <TinyGFX/BusSoftSPI.h>
#include <TinyGFX/panels/ST7789_240x240.h>
#include <TinyGFX/TileCanvas.h>
#include <TinyGFX/FontCell.h>
#include <TinyGFX/BusCapture.h>
#include <tgfx_host_probe.h>
#include <tgfx_test.h>

// They are what the page gives, byte for byte (tests/builder_gen/builder.mjs
// samples). Everything they include is above, so nothing of it lands in here.
namespace straight {
#include "ColorDisplay.h"
}
namespace bands {
#include "ColorBands.h"
}

static const int W = 240, H = 240;
static uint16_t gram[W * H];
TinyGFXBusCapture sink(gram, W, H);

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
  straight::setup();
  tgfxShot("straight", gram, W, H);
  sink.fill(0xF81F);
  bands::setup();
  tgfxShot("bands", gram, W, H);

  // How docs/BUILDER.md writes a new value over the old one: the text on its
  // own background, then what is left of a longer one before it.
  TinyGFX& lcd = straight::lcd;
  const char* const texts[] = {"-12.5", "7"};
  for (const char* text : texts) {
    lcd.setFont(&straight::fontBig);
    lcd.setTextColor(0xFFFF, 0x0000);
    int16_t w = lcd.drawRightString(text, 200, 50);
    lcd.fillRect(68, 50, 132 - w, lcd.fontHeight(), 0x0000);
  }
  tgfxShot("over", gram, W, H);
  probe.detach();
  tgfxTestDone();
#endif
}
void loop() {}
