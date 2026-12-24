// TinyGFX - what TinyGFXBuilder gives, looked at on an M5Stack Core / BASIC
//
// No wiring needed. The same screens drawn straight to the panel and in bands,
// one after another: a computer can hold the pictures to each other, but only
// eyes can tell flicker. Btn A (left) goes on, Btn C (right) goes back, and
// without either it goes on by itself every 6 seconds. How it is drawn is in the
// bar at the top, with the time for one round; serial (115200) has it as well.
//
//   what the bar says         what to look for
//   whole screen, straight    everything again, each time. **It should flicker**
//   whole screen, in bands    the same. **It should not flicker**
//   values, straight          the values on black: no flicker. The one on the
//                             ball blinks, as the ball is drawn again under it
//   values, in bands          no flicker, the ball included
//   dialog, straight          opens and closes; nothing of it stays behind, and
//   dialog, in bands          the values have moved on when it closes
//
// In all of them: the colours of the ball run from red to blue, no digit is left
// over when a value gets shorter, and the graph keeps its frame.
//
// Straight.h and Bands.h are what the page writes for web/samples/CheckColor,
// each with a class for a screen (tests/builder_gen/builder.mjs samples).
#include <TinyGFX.h>
#include <TinyGFX/BusSPI.h>
#include <TinyGFX/panels/ILI9342_320x240.h>
#include <TinyGFX/TileCanvas.h>
#include <TinyGFX/FontCell.h>
#include <TinyGFX/Image.h>

namespace straight {
#include "Straight.h"
}
namespace bands {
#include "Bands.h"
}

static const int8_t BTN_A = 39, BTN_C = 37;  // active LOW, pulled up outside
static const uint8_t WAYS = 6;
static uint8_t way = 0;
static uint32_t since = 0;
static uint32_t rounds = 0, spent = 0;  // microseconds
static int16_t tenths = 215;

static const char* oneDecimal(int32_t v, const char* unit, char* out, size_t room) {
  const long a = v < 0 ? -v : v;
  snprintf(out, room, "%s%ld.%ld%s", v < 0 ? "-" : "", a / 10, a % 10, unit);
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
  char s[12];
  screen.temp(oneDecimal(tenths, "", s, sizeof s));
  screen.onBall(s);
  screen.humidity(oneDecimal(tenths < 0 ? 0 : tenths, "%", s, sizeof s));
}

/// One bar more, straight to the panel whatever the way: only its own column.
static void addToGraph() {
  static int16_t x = 0;
  const int16_t h = (int16_t)((tenths + 125) / 12);
  TinyGFX& lcd = straight::lcd;
  lcd.fillRect((int16_t)(straight::graphX + x), straight::graphY, 4, (int16_t)(straight::graphH - h), TFT_BLACK);
  lcd.fillRect((int16_t)(straight::graphX + x), (int16_t)(straight::graphY + straight::graphH - h), 3, h, TFT_GREEN);
  x = (int16_t)(x + 4);
  if (x >= straight::graphW) x = 0;
}

template <class Main>
void enter(Main& screen, const char* name) {
  screen.way(name);
  screen.time("");
  screen.show();
}

static void start(uint8_t next) {
  static const char* const names[WAYS] = {"whole screen, straight", "whole screen, in bands", "values, straight",
                                          "values, in bands", "dialog, straight", "dialog, in bands"};
  way = next;
  rounds = spent = 0;
  since = millis();
  if (way & 1) enter(bands::mainScreen, names[way]);
  else enter(straight::mainScreen, names[way]);
  Serial.printf("%u: %s\n", (unsigned)way, names[way]);
}

/// Everything again, every time.
template <class Main>
void whole(Main& screen) {
  const uint32_t t = micros();
  screen.show();
  spent += micros() - t;
  setValues(screen);
}

template <class Main>
void values(Main& screen) {
  const uint32_t t = micros();
  setValues(screen);
  spent += micros() - t;
  addToGraph();
}

/// Open for a second and a half, closed for as long. The values below move on.
template <class Main, class Alert>
void dialog(Main& screen, Alert& alert, bool now) {
  static bool open = false;
  static uint32_t turned = 0;
  if (now) {
    open = false;
    turned = millis();
  }
  if (millis() - turned >= 1500) {
    turned = millis();
    open = !open;
    const uint32_t t = micros();
    if (open) alert.show();
    else screen.show();
    spent += micros() - t;
    ++rounds;
  }
  setValues(screen);
  char s[4];
  snprintf(s, sizeof s, "%d", (int)(15 - (millis() - turned) / 100) % 16);
  alert.seconds(s);
}

static void showTime() {
  if (rounds == 0) return;
  char s[12];
  oneDecimal((int32_t)(spent / rounds / 100), " ms", s, sizeof s);
  Serial.printf("   %s\n", s);
  if (way & 1) bands::mainScreen.time(s);
  else straight::mainScreen.time(s);
}

void setup() {
  Serial.begin(115200);
  pinMode(BTN_A, INPUT);
  pinMode(BTN_C, INPUT);
  straight::setup();
  bands::setup();  // the same panel, started again
  start(0);
}

void loop() {
  static uint8_t shownWay = 0xFF;
  static uint32_t told = 0;
  const bool now = way != shownWay;
  shownWay = way;

  readSensor();
  switch (way) {
    case 0: whole(straight::mainScreen); break;
    case 1: whole(bands::mainScreen); break;
    case 2: values(straight::mainScreen); break;
    case 3: values(bands::mainScreen); break;
    case 4: dialog(straight::mainScreen, straight::alertScreen, now); break;
    default: dialog(bands::mainScreen, bands::alertScreen, now); break;
  }
  if (way < 4) ++rounds;
  if (now || millis() - told >= 1000) {
    told = millis();
    if (!now) showTime();
  }
  delay(way < 2 ? 50 : 100);

  static bool wasPressed = false;
  const bool a = digitalRead(BTN_A) == LOW, c = digitalRead(BTN_C) == LOW;
  if ((a || c) && !wasPressed) start((uint8_t)((way + (a ? 1 : WAYS - 1)) % WAYS));
  else if (millis() - since >= 6000) start((uint8_t)((way + 1) % WAYS));
  wasPressed = a || c;
}
