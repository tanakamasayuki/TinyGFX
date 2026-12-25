// TinyGFX - checking the e-paper panels on real hardware
//
//   board                 profile     before building             driver
//   M5Stack CoreInk       coreink     nothing                     it asks the panel:
//   M5Stack AirQ          airq        uncomment BOARD_AIRQ          SSD1681 or JD79653A
//   a 1.54 inch module    module      your pins, under "a module"   (200x200)
//   M5Stack PaperMono     papermono   uncomment BOARD_PAPERMONO   SSD1677 (800x480)
//   a 4.26 inch module    module      MODULE_426, and your pins   SSD1677 (800x480)
//
// **These drivers were written from datasheets and other people's code and have
// not been seen on glass**; this is where that is made good. CoreInk and AirQ
// come with either of two panels, and nothing outside tells which.
//
// It goes through these once and stops, to spare the panel; press reset for
// another round. Serial (115200) says what to look at and how long BUSY took.
//
//   1  rotations 0..3    the frame touches all four edges, the block is at the
//                        top left, the digits read normally
//   2  fast, 8 times     **the ring moves and leaves nothing behind**, without
//                        the flash. Traces of old rings mean that the two
//                        pictures in the panel do not change places as the
//                        driver thinks (refresh() in the driver)
//   3  full, then fast   the same after a full refresh
//   4  bands             the picture of step 3 again, drawn 8 rows at a time
//   5  asleep            the picture stays for 10 seconds, then "awake" appears
//
// This is a manual sketch. pytest only compiles it (tests/build_matrix/).
#include <SPI.h>
#include <Wire.h>

#include <TinyGFX.h>
#include <TinyGFX/BusSPI.h>
#include <TinyGFX/DriverJD79653A.h>
#include <TinyGFX/DriverSSD1677.h>
#include <TinyGFX/DriverSSD1681.h>
#include <TinyGFX/FontCell.h>
#include <tgfx_ascii.h>

// The esp32 core has no boards of these names yet (their profiles build for a
// plain ESP32-S3).
// #define BOARD_AIRQ
// #define BOARD_PAPERMONO
// #define MODULE_426

enum Panel : uint8_t { ASK_200X200, SSD1677_800X480 };
struct Board {
  const char* name;
  Panel panel;
  int8_t sck, mosi, dc, cs, busy, rst;
  int8_t power;      // held high: keeps the board on when it runs from its battery
  int8_t sda, scl;   // the I2C of the power chips
};

#if defined(ARDUINO_M5STACK_COREINK)
static const Board B = {"CoreInk", ASK_200X200, 18, 23, 15, 9, 4, 0, 12, -1, -1};
#elif defined(BOARD_AIRQ)
static const Board B = {"AirQ", ASK_200X200, 5, 6, 3, 4, 1, 2, 46, -1, -1};
#elif defined(BOARD_PAPERMONO)  // RST hangs on a chip on the I2C
static const Board B = {"PaperMono", SSD1677_800X480, 15, 14, 17, 16, 18, -1, -1, 47, 48};
#elif defined(MODULE_426)       // a module
static const Board B = {"4.26 inch module", SSD1677_800X480, 18, 23, 17, 5, 4, 16, -1, -1, -1};
#else                           // a module
static const Board B = {"1.54 inch module", ASK_200X200, 18, 23, 17, 5, 4, 16, -1, -1, -1};
#endif

static uint8_t buffer[800 / 8 * 480];
static uint8_t small[800 / 8 * 8];
static const TinyGFXFontRef font = {&tgfxAscii, &tinygfxFontCellOps};

// ---------------------------------------------------------------------------
// PaperMono: power and reset, in the order of M5GFX 0.3.2
// (src/board_detect/m5/pmic_ops.hpp).
// ---------------------------------------------------------------------------
struct Chip {
  uint8_t addr;

  bool there() const {
    Wire.beginTransmission(addr);
    return Wire.endTransmission() == 0;
  }
  bool write(uint8_t reg, uint8_t v) const {
    Wire.beginTransmission(addr);
    Wire.write(reg);
    Wire.write(v);
    return Wire.endTransmission() == 0;
  }
  /// The bits of `mask` become those of `v`. Nothing is written when the
  /// register cannot be read: the other bits would be lost.
  void change(uint8_t reg, uint8_t mask, uint8_t v) const {
    Wire.beginTransmission(addr);
    Wire.write(reg);
    if (Wire.endTransmission(false) != 0 || Wire.requestFrom(addr, (uint8_t)1) != 1) {
      Serial.printf("  I2C: no answer from 0x%02X\n", addr);
      return;
    }
    const uint8_t old = (uint8_t)Wire.read();
    write(reg, (uint8_t)((old & ~mask) | v));
  }
  void on(uint8_t reg, uint8_t bits) const { change(reg, bits, bits); }
  void off(uint8_t reg, uint8_t bits) const { change(reg, bits, 0); }
};
static const Chip pm = {0x6E}, io = {0x4F};

/// The reset lines of the panel and of the touch chip, down and up again.
static void resetByI2C() {
  io.off(0x05, 0x30);
  delay(8);
  io.on(0x05, 0x30);
  delay(10);
}

static bool powerPaperMono() {
  Wire.begin(B.sda, B.scl, 100000);
  for (int i = 0; i < 20 && !pm.there(); ++i) delay(5);
  pm.write(0x09, 0x00);  // stay awake on I2C
  pm.write(0x0A, 0x00);
  pm.on(0x06, 0x17);
  pinMode(B.cs, OUTPUT);
  digitalWrite(B.cs, HIGH);
  const uint32_t from = millis();
  while (!io.there()) {  // it starts later than the other
    if (millis() - from > 2000) {
      Serial.println(F("  power: no answer from 0x4F, nothing sent"));
      return false;
    }
    delay(1);
  }
  io.on(0x03, 0x34);
  io.on(0x04, 0x30);
  io.on(0x05, 0x04);
  io.on(0x06, 0x30);
  io.off(0x13, 0x34);
  io.off(0x14, 0x34);
  resetByI2C();
  return true;
}

// ---------------------------------------------------------------------------
// Which 200x200 is it? Four bytes after a command, back over the data line. By
// hand and slowly: the controllers read out at 2.5 MHz at most. The commands and
// the answers are those of M5GFX 0.3.2 (src/board_detect/).
// ---------------------------------------------------------------------------
static uint32_t ask(uint8_t cmd) {
  pinMode(B.sck, OUTPUT);
  pinMode(B.mosi, OUTPUT);
  pinMode(B.dc, OUTPUT);
  pinMode(B.cs, OUTPUT);
  digitalWrite(B.sck, LOW);
  digitalWrite(B.dc, LOW);
  digitalWrite(B.cs, LOW);
  for (int8_t i = 7; i >= 0; --i) {
    digitalWrite(B.mosi, (cmd >> i) & 1);
    delayMicroseconds(1);
    digitalWrite(B.sck, HIGH);
    delayMicroseconds(1);
    digitalWrite(B.sck, LOW);
  }
  digitalWrite(B.dc, HIGH);
  pinMode(B.mosi, INPUT);
  uint32_t v = 0;
  for (uint8_t k = 0; k < 4; ++k) {
    uint8_t b = 0;
    for (uint8_t i = 0; i < 8; ++i) {
      delayMicroseconds(1);
      digitalWrite(B.sck, HIGH);
      b = (uint8_t)((b << 1) | digitalRead(B.mosi));
      delayMicroseconds(1);
      digitalWrite(B.sck, LOW);
    }
    v |= (uint32_t)b << (8 * k);
  }
  digitalWrite(B.cs, HIGH);
  return v;
}

static bool isJD79653A() {
  pinMode(B.rst, OUTPUT);
  digitalWrite(B.rst, LOW);
  delay(10);
  digitalWrite(B.rst, HIGH);
  delay(10);
  const uint32_t d67 = ask(0x2F), m09 = ask(0x70);
  Serial.printf("  asked: 2Fh %08lX  70h %08lX  -> ", (unsigned long)d67, (unsigned long)m09);
  if (d67 == 0x00010001UL) { Serial.println(F("GDEW0154D67 (SSD1681)")); return false; }
  if ((m09 & 0xFFFF00FFUL) == 0x00F00000UL) { Serial.println(F("GDEW0154M09 (JD79653A)")); return true; }
  Serial.println(F("no answer it knows; going on as an SSD1681"));
  return false;
}

// ---------------------------------------------------------------------------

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
  g.drawLine(4, (int16_t)(g.height() - 5), (int16_t)(g.width() - 5), (int16_t)(g.height() - 40), TFT_BLACK);
}

/// All of it, whichever driver it is.
template <class Driver>
static void check(int16_t w, int16_t h, uint32_t freq) {
  TinyGFXBusSPI bus(SPI, B.dc, B.cs, freq);
  Driver panel(bus, buffer, w, h, B.busy, B.rst);
  TinyGFX lcd(panel);
  uint32_t t = 0;
  // Wait for the refresh and say how long it took.
  auto done = [&](const char* what, bool ok) {
    const uint32_t sent = millis() - t;
    const bool idle = panel.waitIdle();
    Serial.printf("  %-12s %s  sent in %lu ms, ready after %lu ms\n", what, ok && idle ? "ok" : "NG: BUSY",
                  (unsigned long)sent, (unsigned long)(millis() - t));
  };

  SPI.begin(B.sck, -1, B.mosi, -1);
  if (!lcd.begin()) {
    Serial.println(F("  begin() failed: BUSY never let go. Check the pins"));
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
    t = millis();
    done("display", panel.display());
    delay(2000);
  }
  lcd.setRotation(0);

  Serial.println(F("2  fast: the ring moves, no flash, NOTHING LEFT of the rings before"));
  for (int n = 0; n < 8; ++n) {
    lcd.fillScreen(TFT_WHITE);
    frame(lcd, "2 fast");
    ring(lcd, n);
    t = millis();
    done("displayFast", panel.displayFast());
    delay(500);
  }
  delay(3000);

  Serial.println(F("3  full, then fast: only the slanted line and the last ring"));
  lcd.fillScreen(TFT_WHITE);
  frame(lcd, "3 full");
  ring(lcd, 1);
  t = millis();
  done("display", panel.display());
  delay(1000);
  lcd.fillScreen(TFT_WHITE);
  last(lcd);
  t = millis();
  done("displayFast", panel.displayFast());
  delay(3000);

  Serial.println(F("4  bands: the same picture again, after a flash and then without"));
  Driver banded(bus, small, w, h, B.busy, B.rst, 8);
  TinyGFX g(banded);
  g.begin();
  t = millis();
  done("render", banded.render(g, last));
  delay(1000);
  t = millis();
  done("renderFast", banded.renderFast(g, last));
  delay(3000);

  Serial.println(F("5  asleep for 10 seconds: the picture stays"));
  Serial.println(panel.setSleep(true) ? F("  asleep") : F("  NG: BUSY"));
  delay(10000);
  if (B.sda >= 0) resetByI2C();  // only a reset wakes it, and the driver has no pin for that here
  Serial.println(panel.setSleep(false) ? F("  awake") : F("  NG: BUSY"));
  lcd.fillScreen(TFT_WHITE);
  frame(lcd, "5 awake");
  t = millis();
  done("display", panel.display());
  panel.setSleep(true);
  Serial.println(F("done; press reset for another round"));
}

void setup() {
  Serial.begin(115200);
  delay(500);
  Serial.printf("\nTinyGFX e-paper check: %s\n", B.name);
  if (B.power >= 0) {
    pinMode(B.power, OUTPUT);
    digitalWrite(B.power, HIGH);
  }
  if (B.sda >= 0 && !powerPaperMono()) return;

  if (B.panel == SSD1677_800X480) check<TinyGFXDriverSSD1677>(800, 480, 20000000UL);
  else if (isJD79653A()) check<TinyGFXDriverJD79653A>(200, 200, 10000000UL);
  else check<TinyGFXDriverSSD1681>(200, 200, 20000000UL);
}

void loop() { delay(1000); }
