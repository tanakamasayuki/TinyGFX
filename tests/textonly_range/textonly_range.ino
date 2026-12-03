// TinyGFXText and TinyGFXText16 with the built-in fonts cut down to '0'..':'
// at compile time. The tables must hold exactly those glyphs, in order, and
// anything else must draw nothing. The two ranges are set apart: the big one
// keeps '-' and '.' too.
#define TINYGFX_TEXT_FIRST '0'
#define TINYGFX_TEXT_LAST ':'
#define TINYGFX_TEXT16_FIRST '-'
#define TINYGFX_TEXT16_LAST ':'
#include <TinyGFX.h>
#include <TinyGFX/BusI2C.h>
#include <TinyGFX/panels/SSD1306_128x64.h>
#include <TinyGFX/Text.h>
#include <TinyGFX/Text16.h>
#include <tgfx_test.h>
#include <Wire.h>

TinyGFXBusI2C bus(Wire, 0x3C);
TinyGFXText<TinyGFXPanelSSD1306_128x64> text(bus);
TinyGFXText16<TinyGFXPanelSSD1306_128x64> big(bus);

static uint8_t sent[64];
static uint32_t n = 0;

static uint8_t onWire(uint8_t addr, const uint8_t* d, size_t len, bool, void*) {
  if (addr != 0x3C || len == 0) return 2;
  if (d[0] == 0x40) for (size_t i = 1; i < len; ++i) { if (n < sizeof(sent)) sent[n] = d[i]; ++n; }
  return 0;
}

void setup() {
  Serial.begin(115200);
  tgfxTestBegin("textonly_range");
  Wire.setWriteHook(onWire, nullptr);
  Wire.begin();
  text.begin();

  tgfxReport("table_bytes", (long)sizeof(tinygfxTextFont5x8));

  // '0' must be the misc-fixed zero: the first five bytes of the full table
  // for 0x30 are the first five here
  n = 0;
  text.print("0");
  // The 5x8 zero, column by column (bit 0 the top row)
  static const uint8_t zero[5] = {0x00, 0x3C, 0x42, 0x3C, 0x00};
  long bad = 0;
  for (int i = 0; i < 5; ++i) bad += sent[i] != zero[i];
  tgfxReport("zero_sent", (long)n);
  tgfxReport("zero_bad", bad);

  n = 0;
  text.print(":");
  tgfxReport("colon_sent", (long)n);

  n = 0;
  text.print("A/;");
  tgfxReport("outside_sent", (long)n);

  // The space is below the range, yet it still draws: five blank columns
  n = 0;
  for (int i = 0; i < 5; ++i) sent[i] = 0xAA;
  text.print(" ");
  long notBlank = 0;
  for (int i = 0; i < 5; ++i) notBlank += sent[i] != 0;
  tgfxReport("space_sent", (long)n);
  tgfxReport("space_not_blank", notBlank);

  // --- TinyGFXText16: its own range, '-'..':' -------------------------------
  tgfxReport("big_table_bytes", (long)sizeof(tinygfxTextFont7x14));
  big.setCursor(0, 4);
  n = 0;
  big.print("-.0:");
  tgfxReport("big_inside_sent", (long)n);
  n = 0;
  big.print("A;");
  tgfxReport("big_outside_sent", (long)n);
  n = 0;
  for (int i = 0; i < 14; ++i) sent[i] = 0xAA;
  big.print(" ");
  notBlank = 0;
  for (int i = 0; i < 14; ++i) notBlank += sent[i] != 0;
  tgfxReport("big_space_sent", (long)n);
  tgfxReport("big_space_not_blank", notBlank);

  tgfxTestDone();
}

void loop() {}
