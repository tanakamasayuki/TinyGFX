// TinyGFX - checking an e-paper panel (SSD1681, 200x200) on real hardware
//
//   board               profile   before building
//   M5Stack CoreInk     coreink   nothing
//   M5Stack AirQ        airq      uncomment BOARD_AIRQ
//   a 1.54 inch module  module    your pins under "a module" below
//
// **This panel was written from its datasheet and other people's code and has
// not been seen on glass**; this is where that is made good. CoreInk and AirQ
// come with either of two panels, and nothing outside tells which: the sketch
// asks, and stops if it is the other one (GDEW0154M09), which TinyGFX cannot
// drive yet.
//
// It goes through these once and stops, to spare the panel; press reset for
// another round. Serial (115200) says what to look at and how long BUSY took.
//
//   1  rotations 0..3    the frame touches all four edges, the block is at the
//                        top left, the digits read normally
//   2  fast, 8 times     **the ring moves and leaves nothing behind**, without
//                        the flash. Traces of old rings mean that the panel does
//                        not swap its two pictures by itself (DriverSSD1681.h)
//   3  full, then fast   the same after a full refresh
//   4  bands             the picture of step 3 again, drawn 8 rows at a time
//   5  asleep            the picture stays for 10 seconds, then "awake" appears
//
// This is a manual sketch. pytest only compiles it (tests/build_matrix/).
#include <SPI.h>

#include <TinyGFX.h>
#include <TinyGFX/BusSPI.h>
#include <TinyGFX/DriverSSD1681.h>
#include <TinyGFX/FontCell.h>
#include <tgfx_ascii.h>

// The esp32 core has no board of this name yet (the profile builds for a plain
// ESP32-S3).
// #define BOARD_AIRQ

struct Pins { int8_t sck, mosi, dc, cs, busy, rst, power; };

#if defined(ARDUINO_M5STACK_COREINK)
static const char NAME[] = "CoreInk";
static const Pins PIN = {18, 23, 15, 9, 4, 0, 12};
#elif defined(BOARD_AIRQ)
static const char NAME[] = "AirQ";
static const Pins PIN = {5, 6, 3, 4, 1, 2, 46};
#else  // a module
static const char NAME[] = "module";
static const Pins PIN = {18, 23, 17, 5, 4, 16, -1};
#endif

static const int16_t W = 200, H = 200;
static uint8_t buffer[W / 8 * H];
static uint8_t small[W / 8 * 8];

TinyGFXBusSPI bus(SPI, PIN.dc, PIN.cs, /*freq*/ 20000000UL);
TinyGFXDriverSSD1681 panel(bus, buffer, W, H, PIN.busy, PIN.rst);
TinyGFX lcd(panel);
static const TinyGFXFontRef font = {&tgfxAscii, &tinygfxFontCellOps};

// ---------------------------------------------------------------------------
// Which panel is it? Four bytes after a command, back over the data line. By
// hand and slowly: the controller reads out at 2.5 MHz at most. The commands and
// the answers are those of M5GFX 0.3.2 (src/board_detect/).
// ---------------------------------------------------------------------------
static uint32_t ask(uint8_t cmd) {
  pinMode(PIN.sck, OUTPUT);
  pinMode(PIN.mosi, OUTPUT);
  pinMode(PIN.dc, OUTPUT);
  pinMode(PIN.cs, OUTPUT);
  digitalWrite(PIN.sck, LOW);
  digitalWrite(PIN.dc, LOW);
  digitalWrite(PIN.cs, LOW);
  for (int8_t i = 7; i >= 0; --i) {
    digitalWrite(PIN.mosi, (cmd >> i) & 1);
    delayMicroseconds(1);
    digitalWrite(PIN.sck, HIGH);
    delayMicroseconds(1);
    digitalWrite(PIN.sck, LOW);
  }
  digitalWrite(PIN.dc, HIGH);
  pinMode(PIN.mosi, INPUT);
  uint32_t v = 0;
  for (uint8_t k = 0; k < 4; ++k) {
    uint8_t b = 0;
    for (uint8_t i = 0; i < 8; ++i) {
      delayMicroseconds(1);
      digitalWrite(PIN.sck, HIGH);
      b = (uint8_t)((b << 1) | digitalRead(PIN.mosi));
      delayMicroseconds(1);
      digitalWrite(PIN.sck, LOW);
    }
    v |= (uint32_t)b << (8 * k);
  }
  digitalWrite(PIN.cs, HIGH);
  return v;
}

/// True unless it is certainly the other one.
static bool rightPanel() {
  pinMode(PIN.rst, OUTPUT);
  digitalWrite(PIN.rst, LOW);
  delay(10);
  digitalWrite(PIN.rst, HIGH);
  delay(10);
  const uint32_t d67 = ask(0x2F), m09 = ask(0x70);
  Serial.printf("  asked: 2Fh %08lX  70h %08lX  -> ", (unsigned long)d67, (unsigned long)m09);
  if (d67 == 0x00010001UL) { Serial.println(F("GDEW0154D67 (SSD1681)")); return true; }
  if ((m09 & 0xFFFF00FFUL) == 0x00F00000UL) { Serial.println(F("GDEW0154M09: not this driver")); return false; }
  Serial.println(F("no answer it knows; going on as an SSD1681"));
  return true;
}

// ---------------------------------------------------------------------------

/// Wait for the refresh and say how long it took.
static void done(const char* what, bool ok, uint32_t start) {
  const uint32_t sent = millis() - start;
  const bool idle = panel.waitIdle();
  Serial.printf("  %-12s %s  sent in %lu ms, ready after %lu ms\n", what, ok && idle ? "ok" : "NG: BUSY",
                (unsigned long)sent, (unsigned long)(millis() - start));
}

static void frame(TinyGFX& g, const char* title) {
  g.drawRect(0, 0, g.width(), g.height(), TFT_BLACK);
  g.fillRect(4, 4, 12, 12, TFT_BLACK);
  g.setFont(&font);
  g.setTextColor(TFT_BLACK);
  g.setTextSize(2);
  g.drawString(title, 24, 6);
}
static void ring(TinyGFX& g, int n) {
  g.fillCircle((int16_t)(30 + n * 20), 110, 26, TFT_BLACK);
  g.fillCircle((int16_t)(30 + n * 20), 110, 16, TFT_WHITE);
}
static void last(TinyGFX& g) {
  frame(g, "3 and 4");
  ring(g, 5);
  g.drawLine(4, 195, 195, 160, TFT_BLACK);
}

void setup() {
  Serial.begin(115200);
  delay(500);
  Serial.printf("\nTinyGFX e-paper check: %s\n", NAME);
  if (PIN.power >= 0) {  // this pin keeps the board on when it runs from its battery
    pinMode(PIN.power, OUTPUT);
    digitalWrite(PIN.power, HIGH);
  }
  if (!rightPanel()) return;

  SPI.begin(PIN.sck, -1, PIN.mosi, -1);
  if (!lcd.begin()) {
    Serial.println(F("  begin() failed: BUSY never went low. Check the pins"));
    return;
  }

  Serial.println(F("1  rotations: the frame on all edges, the block top left, digits upright"));
  for (uint8_t r = 0; r < 4; ++r) {
    lcd.setRotation(r);
    lcd.fillScreen(TFT_WHITE);
    char title[16];
    snprintf(title, sizeof(title), "1 rot %u", r);
    frame(lcd, title);
    lcd.setTextSize(3);
    lcd.drawString("0123456789", 20, 80);
    const uint32_t t = millis();
    done("display", panel.display(), t);
    delay(2000);
  }
  lcd.setRotation(0);

  Serial.println(F("2  fast: the ring moves, no flash, NOTHING LEFT of the rings before"));
  for (int n = 0; n < 8; ++n) {
    lcd.fillScreen(TFT_WHITE);
    frame(lcd, "2 fast");
    ring(lcd, n);
    const uint32_t t = millis();
    done("displayFast", panel.displayFast(), t);
    delay(500);
  }
  delay(3000);

  Serial.println(F("3  full, then fast: only the slanted line and the last ring"));
  lcd.fillScreen(TFT_WHITE);
  frame(lcd, "3 full");
  ring(lcd, 1);
  uint32_t t = millis();
  done("display", panel.display(), t);
  delay(1000);
  lcd.fillScreen(TFT_WHITE);
  last(lcd);
  t = millis();
  done("displayFast", panel.displayFast(), t);
  delay(3000);

  Serial.println(F("4  bands: the same picture again, after a flash and then without"));
  TinyGFXDriverSSD1681 banded(bus, small, W, H, PIN.busy, PIN.rst, 8);
  TinyGFX g(banded);
  g.begin();
  t = millis();
  done("render", banded.render(g, last), t);
  delay(1000);
  t = millis();
  done("renderFast", banded.renderFast(g, last), t);
  delay(3000);

  Serial.println(F("5  asleep for 10 seconds: the picture stays"));
  Serial.println(panel.setSleep(true) ? F("  asleep") : F("  NG: BUSY"));
  delay(10000);
  Serial.println(panel.setSleep(false) ? F("  awake") : F("  NG: BUSY"));
  lcd.fillScreen(TFT_WHITE);
  frame(lcd, "5 awake");
  t = millis();
  done("display", panel.display(), t);
  panel.setSleep(true);
  Serial.println(F("done; press reset for another round"));
}

void loop() { delay(1000); }
