// TinyGFX - checking the panels of M5Stack's boards on real hardware
//
//   board                profile        panel
//   Dial                 dial           GC9A01, round
//   ChainCaptain         chaincaptain   JD9853
//   Core2                core2          ILI9342C or ILI9342E: asked, not chosen
//   Tough                tough          the same
//   CoreS3 / CoreS3 SE   cores3         the same
//
// No wiring needed. **These panels were written from other people's register
// values and have not been seen on glass**; this is where that is made good.
//
// Pages follow one another every 5 seconds, forever. What to look at is also
// printed on serial (115200).
//
//   0-3 rotations 0..3  the frame touches all four edges (a circle on the Dial),
//                       the block is at the top left, the digits read normally,
//                       and the bars say what colour they are: R G B
//   4   shades          grey, red, green and blue from dark to bright: even
//                       steps, and white is white. A wrong gamma shows here
//   5   read-back       drawn, read again and compared. Needs no eyes: ok or NG
//
// This is a manual sketch. pytest only compiles it (tests/build_matrix/).
#include <SPI.h>
#include <Wire.h>

#include <TinyGFX.h>
#include <TinyGFX/BusSPI.h>
#include <TinyGFX/FontCell.h>
#include <tgfx_ascii.h>

// The esp32 core has no board of this name yet. Uncomment it for a ChainCaptain
// (the profile builds for a plain ESP32-S3).
// #define BOARD_CHAINCAPTAIN

struct Pins { int8_t sck, mosi, dc, cs, rst, sda, scl; };

#if defined(ARDUINO_M5STACK_DIAL)
#include <TinyGFX/panels/GC9A01_240x240.h>
typedef TINYGFX_PANEL Panel;
static const char NAME[] = "Dial";
static const Pins PIN = {6, 5, 4, 7, 8, 11, 12};
static const bool ROUND = true;
#elif defined(BOARD_CHAINCAPTAIN)
#include <TinyGFX/panels/JD9853_240x240.h>
typedef TINYGFX_PANEL Panel;
static const char NAME[] = "ChainCaptain";
static const Pins PIN = {15, 16, 46, 45, -1, 3, 2};
static const bool ROUND = false;
#elif defined(ARDUINO_M5STACK_CORE2) || defined(ARDUINO_M5STACK_TOUGH)
#include <TinyGFX/DriverILI9342Auto.h>
typedef TinyGFXDriverILI9342Auto Panel;
#define ASKS_WHICH 1
#if defined(ARDUINO_M5STACK_TOUGH)
static const char NAME[] = "Tough";
#else
static const char NAME[] = "Core2";
#endif
static const Pins PIN = {18, 23, 15, 5, -1, 21, 22};
static const bool ROUND = false;
#elif defined(ARDUINO_M5STACK_CORES3)
#include <TinyGFX/DriverILI9342Auto.h>
typedef TinyGFXDriverILI9342Auto Panel;
#define ASKS_WHICH 1
static const char NAME[] = "CoreS3";
static const Pins PIN = {36, 37, 35, 3, -1, 12, 11};
static const bool ROUND = false;
#else
#error "Choose one of the boards above, or uncomment BOARD_CHAINCAPTAIN"
#endif

TinyGFXBusSPI bus(SPI, PIN.dc, PIN.cs, /*freq*/ 24000000UL);
#if defined(ASKS_WHICH)
Panel panel(bus);  // 320x240, and the reset line is not on a pin
#else
Panel panel(bus, PIN.rst);
#endif
TinyGFX lcd(panel);
static const TinyGFXFontRef font = {&tgfxAscii, &tinygfxFontCellOps};

// ---------------------------------------------------------------------------
// Power, reset and backlight. On most of these boards they hang on chips on the
// internal I2C bus. The registers and their order are those of M5GFX 0.3.2
// (src/board_detect/m5/pmic_ops.hpp and src/M5GFX.cpp).
// ---------------------------------------------------------------------------

struct Chip {
  uint8_t addr;

  bool there() const {
    Wire.beginTransmission(addr);
    return Wire.endTransmission() == 0;
  }
  uint8_t read(uint8_t reg) const {
    Wire.beginTransmission(addr);
    Wire.write(reg);
    if (Wire.endTransmission(false) != 0 || Wire.requestFrom(addr, (uint8_t)1) != 1) {
      failed = true;
      return 0;
    }
    return (uint8_t)Wire.read();
  }
  void write(uint8_t reg, uint8_t v) const {
    Wire.beginTransmission(addr);
    Wire.write(reg);
    Wire.write(v);
    if (Wire.endTransmission() != 0) failed = true;
  }
  /// The bits of `mask` become those of `v`. Nothing is written when the
  /// register cannot be read: the other bits would be lost.
  void change(uint8_t reg, uint8_t mask, uint8_t v) const {
    failed = false;
    const uint8_t old = read(reg);
    if (failed) {
      Serial.print(F("  I2C: no answer from 0x"));
      Serial.println(addr, HEX);
      return;
    }
    write(reg, (uint8_t)((old & ~mask) | v));
  }
  void on(uint8_t reg, uint8_t bits) const { change(reg, bits, bits); }
  void off(uint8_t reg, uint8_t bits) const { change(reg, bits, 0); }

  static bool failed;
};
bool Chip::failed = false;

/// Core2 with either power chip, and Tough. True when it was one of them.
[[maybe_unused]] static bool powerCore2(bool tough) {
  const Chip axp = {0x34};
  const uint8_t id = axp.read(0x03);
  Serial.print(F("  power  "));
  if (id == 0x03) {
    Serial.println(F("AXP192"));
    axp.change(0x95, 0x8D, 0x84);  // GPIO4: the reset of the panel
    axp.on(0x28, 0xF0);            // LDO2, the panel: 3.3 V
    axp.on(0x12, 0x04);            //   and on
    axp.off(0x92, 0x07);
    axp.off(0x96, 0x02);  // reset
    axp.off(0x94, 0x02);
    delay(10);
    axp.on(0x96, 0x02);
    axp.on(0x94, 0x02);
    delay(120);
    if (tough) {
      axp.change(0x28, 0x0F, 11);  // LDO3, the backlight: 2.9 V
      axp.on(0x12, 0x08);
    } else {
      axp.change(0x27, 0x7F, 88);  // DC3, the backlight: 2.9 V
      axp.on(0x12, 0x02);
    }
    return true;
  }
  if (id == 0x4A && !tough) {
    Serial.println(F("AXP2101"));
    axp.off(0x23, 0x1F);
    axp.on(0x90, 0x08);  // ALDO4, the panel
    axp.on(0x80, 0x05);
    axp.write(0x82, 0x12);
    axp.write(0x84, 0x6A);
    axp.off(0x90, 0x02);  // reset
    delay(10);
    axp.on(0x90, 0x02);
    delay(120);
    axp.write(0x96, 24);  // BLDO1, the backlight: 2.9 V
    axp.on(0x90, 0x10);
    return true;
  }
  // Never send one chip the registers of another.
  Serial.print(F("unknown chip, nothing sent: 0x"));
  Serial.println(id, HEX);
  return false;
}

[[maybe_unused]] static bool powerCoreS3() {
  const Chip axp = {0x34}, io = {0x58};
  const uint8_t id = axp.read(0x03), ioId = io.read(0x10);
  if (id != 0x4A || ioId != 0x23) {
    Serial.println(F("  power  not an AXP2101 and an AW9523B, nothing sent"));
    return false;
  }
  Serial.println(F("  power  AXP2101 + AW9523B"));
  axp.off(0x23, 0x1F);
  io.on(0x02, 0x05);
  io.on(0x03, 0x03);
  io.write(0x04, 0x18);
  io.write(0x05, 0x0C);
  io.write(0x11, 0x10);
  io.write(0x12, 0xFF);
  io.write(0x13, 0xFF);
  axp.write(0x90, 0x3F);
  axp.write(0x94, 28);
  axp.write(0x95, 28);
  io.off(0x03, 0x02);  // reset
  delay(10);
  io.on(0x03, 0x02);
  delay(120);
  axp.write(0x99, 24);  // DLDO1, the backlight: 2.9 V
  axp.on(0x90, 0x80);
  return true;
}

[[maybe_unused]] static bool powerChainCaptain() {
  const Chip pm = {0x6E}, io = {0x4F};
  for (int i = 0; i < 20 && !pm.there(); ++i) delay(5);
  pm.write(0x09, 0x00);  // stay awake on I2C
  pm.write(0x0A, 0x00);
  const uint32_t from = millis();
  while (!io.there()) {  // it starts later than the other
    if (millis() - from > 2000) {
      Serial.println(F("  power  no answer from 0x4F, nothing sent"));
      return false;
    }
    delay(1);
  }
  Serial.println(F("  power  M5PM1 + M5IOE1"));
  io.write(0x23, 0x00);
  io.off(0x14, 0x08);
  io.on(0x04, 0x08);
  io.on(0x06, 0x08);
  io.off(0x13, 0x01);
  io.on(0x03, 0x01);
  io.off(0x05, 0x01);  // reset
  delay(10);
  io.on(0x05, 0x01);
  delay(120);
  io.off(0x14, 0x04);  // the backlight: 1 kHz, about half
  io.on(0x04, 0x04);
  io.write(0x25, (uint8_t)1000);
  io.write(0x26, (uint8_t)(1000 >> 8));
  io.write(0x1F, (uint8_t)2000);
  io.write(0x20, (uint8_t)((2000 >> 8) | 0x80));
  return true;
}

static bool power() {
#if defined(ARDUINO_M5STACK_DIAL)
  pinMode(46, OUTPUT);  // keeps the board on
  digitalWrite(46, HIGH);
  pinMode(9, OUTPUT);  // the backlight
  digitalWrite(9, HIGH);
  return true;
#else
  Wire.begin(PIN.sda, PIN.scl, 100000);
#if defined(BOARD_CHAINCAPTAIN)
  return powerChainCaptain();
#else
  pinMode(4, OUTPUT);  // the SD card, on the same SPI
  digitalWrite(4, HIGH);
#if defined(ARDUINO_M5STACK_CORES3)
  return powerCoreS3();
#elif defined(ARDUINO_M5STACK_TOUGH)
  return powerCore2(true);
#else
  return powerCore2(false);
#endif
#endif
#endif
}

// ---------------------------------------------------------------------------

static void pageRotation(uint8_t r) {
  lcd.setRotation(r);
  const int16_t w = lcd.width(), h = lcd.height(), cx = w / 2;
  // On a round panel, what is told by the corners has to move in.
  const int16_t in = ROUND ? 36 : 0;
  lcd.fillScreen(TFT_BLACK);
  if (ROUND) lcd.drawCircle((int16_t)(w / 2 - 1), (int16_t)(h / 2 - 1), 119, TFT_WHITE);
  lcd.drawRect(in, in, (int16_t)(w - 2 * in), (int16_t)(h - 2 * in), TFT_WHITE);
  lcd.fillRect((int16_t)(in + 4), (int16_t)(in + 4), 24, 24, TFT_WHITE);

  lcd.setTextColor(TFT_WHITE);
  lcd.setTextSize(3);
  const char digit[2] = {(char)('0' + r), 0};
  lcd.drawCenterString(digit, cx, (int16_t)(in + 6));
  lcd.setTextSize(2);
  lcd.drawCenterString(NAME, cx, (int16_t)(in + 36));
#if defined(ASKS_WHICH)
  lcd.drawCenterString(panel.isE() ? "ILI9342E" : "ILI9342C", cx, (int16_t)(in + 56));
#endif

  static const uint16_t kBar[3] = {TFT_RED, TFT_GREEN, TFT_BLUE};
  static const char* const kName[3] = {"R", "G", "B"};
  const int16_t bw = (int16_t)((w - 2 * in - 16) / 3), y = (int16_t)(h / 2 + 4);
  for (int16_t i = 0; i < 3; ++i) {
    lcd.fillRect((int16_t)(in + 8 + i * bw), y, bw, 40, kBar[i]);
    lcd.drawCenterString(kName[i], (int16_t)(in + 8 + i * bw + bw / 2), (int16_t)(y + 12));
  }
}

static void pageShades() {
  lcd.setRotation(0);
  lcd.fillScreen(TFT_BLACK);
  const int16_t in = ROUND ? 36 : 0;
  const int16_t w = (int16_t)((lcd.width() - 2 * in) / 16), h = (int16_t)((lcd.height() - 2 * in) / 4);
  for (int16_t i = 0; i < 16; ++i) {
    const uint8_t v = (uint8_t)(i * 17);
    const int16_t x = (int16_t)(in + i * w);
    lcd.fillRect(x, in, w, h, TinyGFX::color565(v, v, v));
    lcd.fillRect(x, (int16_t)(in + h), w, h, TinyGFX::color565(v, 0, 0));
    lcd.fillRect(x, (int16_t)(in + 2 * h), w, h, TinyGFX::color565(0, v, 0));
    lcd.fillRect(x, (int16_t)(in + 3 * h), w, h, TinyGFX::color565(0, 0, v));
  }
}

/// Eight pixels of eight colours, read again. What cannot be read at all comes
/// back as one value for every pixel, and says so.
static void pageReadBack() {
  static const uint16_t kColor[8] = {TFT_RED, TFT_GREEN, TFT_BLUE, TFT_YELLOW, TFT_CYAN, TFT_MAGENTA, TFT_WHITE, TFT_BLACK};
  uint8_t good[4] = {0}, same = 0;
  uint16_t first = 0;
  for (uint8_t r = 0; r < 4; ++r) {
    lcd.setRotation(r);
    for (int16_t i = 0; i < 8; ++i) lcd.drawPixel((int16_t)(60 + 10 * i), (int16_t)(70 + 5 * i), kColor[i]);
    for (int16_t i = 0; i < 8; ++i) {
      uint16_t px = 0;
      panel.readPixels((uint16_t)(60 + 10 * i), (uint16_t)(70 + 5 * i), 1, 1, &px);
      if (r == 0 && i == 0) first = px;
      if (px == first) ++same;
      if (px == kColor[i]) ++good[r];
    }
  }
  uint8_t id[3] = {0, 0, 0};
  panel.readId(id);

  lcd.setRotation(0);
  lcd.fillScreen(TFT_NAVY);
  lcd.setTextColor(TFT_WHITE);
  lcd.setTextSize(2);
  char s[32];
  int16_t y = ROUND ? 60 : 40;
  const int16_t cx = (int16_t)(lcd.width() / 2);
  snprintf(s, sizeof(s), "ID %02X %02X %02X", id[0], id[1], id[2]);
  Serial.print(F("  "));
  Serial.println(s);
  lcd.drawCenterString(s, cx, y);
  if (same == 32) {
    Serial.println(F("  this panel cannot be read"));
    lcd.drawCenterString("cannot be read", cx, (int16_t)(y + 30));
    return;
  }
  for (uint8_t r = 0; r < 4; ++r) {
    snprintf(s, sizeof(s), "rotation %d  %d/8 %s", r, good[r], good[r] == 8 ? "ok" : "NG");
    Serial.print(F("  "));
    Serial.println(s);
    lcd.setTextColor(good[r] == 8 ? TFT_GREEN : TFT_RED);
    y = (int16_t)(y + 26);
    lcd.drawCenterString(s, cx, y);
  }
}

void setup() {
  Serial.begin(115200);
  delay(1500);
  Serial.println();
  Serial.print(F("TinyGFX on a "));
  Serial.println(NAME);
  if (!power()) Serial.println(F("  the panel may stay dark"));

  SPI.begin(PIN.sck, -1, PIN.mosi, -1);
  bus.setReadPins(PIN.sck, PIN.mosi, -1);
  lcd.begin();
  lcd.setFont(&font);
#if defined(ASKS_WHICH)
  Serial.print(F("  panel  "));
  Serial.println(panel.isE() ? F("ILI9342E") : F("ILI9342C"));
#endif
}

void loop() {
  static uint8_t page = 0;
  Serial.print(F("page "));
  Serial.println(page);
  if (page < 4) pageRotation(page);
  else if (page == 4) pageShades();
  else pageReadBack();
  page = (uint8_t)((page + 1) % 6);
  delay(5000);
}
