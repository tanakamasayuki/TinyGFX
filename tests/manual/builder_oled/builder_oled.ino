// TinyGFX - what TinyGFXBuilder gives, looked at on a 128x64 I2C OLED
//
// Wiring: SDA and SCL to the board's own I2C pins (21 and 22 on an ESP32), 3V3
// and GND. The address is 0x3C. The same screens with a buffer for the whole
// screen and with one of 8 rows, one after another, 6 seconds each. How it is
// drawn is at the top left, the milliseconds for one round at the top right;
// serial (115200) has it as well.
//
//   what the top says     what to look for
//   all, whole            everything again, each time. No flicker
//   all, bands            the same, slower
//   values, whole         only the values: much faster
//   values, bands         the same
//   dialog, whole / bands opens and closes; nothing of it stays behind
//
// In all of them: no digit is left over when a value gets shorter, and the dark
// figures stay inside their light box. A picture two columns off, with rubbish
// at one edge, means an SH1106: take the // off the next line.
// #define IS_SH1106
//
// Whole.h and Bands.h are what the page writes for web/samples/CheckOled, each
// with a class for a screen (tests/builder_gen/builder.mjs samples).
#include <TinyGFX.h>
#include <TinyGFX/BusI2C.h>
#ifdef IS_SH1106
#include <TinyGFX/panels/SH1106_128x64.h>
#endif
#include <TinyGFX/panels/SSD1306_128x64.h>
#include <TinyGFX/FontCell.h>
#ifdef IS_SH1106
#define TinyGFXPanelSSD1306_128x64 TinyGFXPanelSH1106_128x64
#endif

// Both sizes of buffer are used here, so the setting each file makes for less
// code comes too late to count: what it is for is included above.
namespace whole {
#include "Whole.h"
}
#undef TINYGFX_MONO_BUFFER_PAGES
namespace bands {
#include "Bands.h"
}

static const uint8_t WAYS = 6;
static uint8_t way = 0;
static uint32_t since = 0;
static uint32_t rounds = 0, spent = 0;  // milliseconds
static int16_t tenths = 215;

static const char* oneDecimal(int32_t v, char* out) {
  char* p = out;
  if (v < 0) { *p++ = '-'; v = -v; }
  if (v >= 1000) *p++ = (char)('0' + v / 1000 % 10);
  if (v >= 100) *p++ = (char)('0' + v / 100 % 10);
  *p++ = (char)('0' + v / 10 % 10);
  *p++ = '.';
  *p++ = (char)('0' + v % 10);
  *p = 0;
  return out;
}

/// A reading that comes and goes between -12.5 and 100.0, so its length changes.
static void readSensor() {
  static int16_t step = 37;
  tenths = (int16_t)(tenths + step);
  if (tenths > 1000 || tenths < -125) {
    step = (int16_t)-step;
    tenths = (int16_t)(tenths + step);
  }
}

template <class Main>
void setValues(Main& screen) {
  char s[8];
  screen.temp(oneDecimal(tenths, s));
  screen.inverse(s);
}

template <class Main>
void enter(Main& screen, const char* name) {
  screen.way(name);
  screen.time("");
  screen.show();
}

static void start(uint8_t next) {
  static const char* const names[WAYS] = {"all, whole", "all, bands", "values, whole", "values, bands", "dialog, whole", "dialog, bands"};
  way = next;
  rounds = spent = 0;
  since = millis();
  if (way & 1) enter(bands::mainScreen, names[way]);
  else enter(whole::mainScreen, names[way]);
  Serial.println(names[way]);
}

template <class Main, class Alert>
void run(Main& screen, Alert& alert) {
  static bool open = false;
  static uint32_t turned = 0;
  static uint8_t shownWay = 0xFF;
  if (shownWay != way) {
    shownWay = way;
    open = false;
    turned = millis();
  }
  uint32_t t = millis();
  if (way < 2) {
    screen.show();
  } else if (way >= 4) {
    char s[4] = {(char)('0' + (t - turned) / 200 % 10), 0};
    alert.seconds(s);
    if (t - turned >= 1500) {
      turned = t;
      open = !open;
      if (open) alert.show();
      else screen.show();
    }
  }
  setValues(screen);  // while the dialog is open, only remembered
  spent += millis() - t;
  ++rounds;

  static uint32_t told = 0;
  if (millis() - told < 1000) return;
  told = millis();
  char s[12];
  screen.time(oneDecimal((int32_t)(spent * 10 / rounds), s));
  Serial.println(s);
}

void setup() {
  Serial.begin(115200);
  whole::setup();
  bands::setup();  // the same panel, started again
  start(0);
}

void loop() {
  readSensor();
  if (way & 1) run(bands::mainScreen, bands::alertScreen);
  else run(whole::mainScreen, whole::alertScreen);
  delay(50);
  if (millis() - since >= 6000) start((uint8_t)((way + 1) % WAYS));
}
