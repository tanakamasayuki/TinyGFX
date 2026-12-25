// TinyGFX - checking e-paper with greys (IT8951) on real hardware
//
//   board                 profile   before building
//   M5Stack Paper         paper     nothing (960x540)
//   an IT8951 board       module    your pins and size, under "a module"
//
// **The driver was written from the maker's guide and has not been seen on
// glass**; this is where that is made good.
//
// It goes through these once and stops, to spare the panel; press reset for
// another round. Serial (115200) says what to look at and how long it took.
//
//   1  rotations 0..3    the frame touches all four edges, the block is at the top
//                        left, the digits read normally. The first one clears the
//                        glass before it, about two seconds
//   2  greys             sixteen steps from black to white, no two the same
//   3  fast, 8 times     the ring moves without a flash; faint traces are normal,
//                        whole rings are not
//   4  a part            the number counts in its box, and **nothing outside the box
//                        moves or flashes**
//   5  asleep            the picture stays for 10 seconds, then "awake" appears
//
// This is a manual sketch. pytest only compiles it (tests/build_matrix/).
#include <SPI.h>

#include <TinyGFX.h>
#include <TinyGFX/DriverIT8951.h>
#include <TinyGFX/FontCell.h>
#include <tgfx_ascii.h>

#if defined(ARDUINO_M5STACK_PAPER)
static const int16_t W = 960, H = 540;
static const int8_t SCK_PIN = 14, MISO_PIN = 13, MOSI_PIN = 12, CS_PIN = 15, BUSY_PIN = 27, RST_PIN = 23;
static const int8_t POWER_PIN = 2;    // held high: keeps the board on when it runs from its battery
static const int8_t CARD_PIN = 4;     // the CS of the card, which is on the same SPI
#else                                 // a module
static const int16_t W = 800, H = 600;
static const int8_t SCK_PIN = 18, MISO_PIN = 19, MOSI_PIN = 23, CS_PIN = 5, BUSY_PIN = 4, RST_PIN = 16;
static const int8_t POWER_PIN = -1;
static const int8_t CARD_PIN = -1;
#endif

static const int16_t ROWS = 48;
static uint8_t buffer[W / 2 * ROWS];
static TinyGFXDriverIT8951 panel(SPI, buffer, W, H, CS_PIN, BUSY_PIN, RST_PIN, ROWS);
static TinyGFX lcd(panel);
static const TinyGFXFontRef font = {&tgfxAscii, &tinygfxFontCellOps};

static int step = 0;
static char title[16] = "";

static void frame(TinyGFX& g) {
  g.drawRect(0, 0, g.width(), g.height(), TFT_BLACK);
  g.fillRect(8, 8, 32, 32, TFT_BLACK);
  g.setFont(&font);
  g.setTextColor(TFT_BLACK);
  g.setTextSize(5);
  g.drawString(title, 60, 10);
}
static void rotations(TinyGFX& g) {
  frame(g);
  g.drawString("0123456789", 60, 100);
}
static void greys(TinyGFX& g) {
  frame(g);
  for (int16_t i = 0; i < 16; ++i) {
    const uint8_t v = (uint8_t)(i * 17);
    g.fillRect((int16_t)(40 + i * 45), 120, 45, 200, g.color565(v, v, v));
  }
}
static void rings(TinyGFX& g) {
  frame(g);
  g.fillCircle((int16_t)(120 + step * 80), 260, 90, TFT_BLACK);
  g.fillCircle((int16_t)(120 + step * 80), 260, 60, TFT_WHITE);
}
static void counter(TinyGFX& g) {
  rings(g);
  g.fillRect(300, 420, 200, 60, TFT_WHITE);
  g.drawRect(300, 420, 200, 60, TFT_BLACK);
  char text[8];
  snprintf(text, sizeof(text), "%d", 1000 + step);
  g.drawString(text, 320, 430);
}

/// Wait for the refresh and say how long it took.
static void done(const char* what, uint32_t from, bool ok) {
  const uint32_t sent = millis() - from;
  const bool idle = panel.waitIdle();
  Serial.printf("  %-12s %s  sent in %lu ms, ready after %lu ms\n", what, ok && idle ? "ok" : "NG: no answer",
                (unsigned long)sent, (unsigned long)(millis() - from));
}

void setup() {
  if (POWER_PIN >= 0) {
    pinMode(POWER_PIN, OUTPUT);
    digitalWrite(POWER_PIN, HIGH);
  }
  if (CARD_PIN >= 0) {
    pinMode(CARD_PIN, OUTPUT);
    digitalWrite(CARD_PIN, HIGH);
  }
  Serial.begin(115200);
  delay(500);
  Serial.println(F("\nTinyGFX IT8951 check"));
  SPI.begin(SCK_PIN, MISO_PIN, MOSI_PIN, -1);
  if (!lcd.begin()) {
    Serial.println(F("  begin() failed: no answer. Check the pins, MISO and BUSY too"));
    return;
  }

  Serial.println(F("1  rotations: the frame on all edges, the block top left, digits upright"));
  for (uint8_t r = 0; r < 4; ++r) {
    lcd.setRotation(r);
    snprintf(title, sizeof(title), "1 rot %u", r);
    const uint32_t t = millis();
    done("render", t, panel.render(lcd, rotations));
    delay(2000);
  }
  lcd.setRotation(0);

  Serial.println(F("2  greys: sixteen steps, no two the same"));
  strcpy(title, "2 greys");
  uint32_t t = millis();
  done("render", t, panel.render(lcd, greys));
  delay(4000);

  Serial.println(F("3  fast: the ring moves without a flash"));
  strcpy(title, "3 fast");
  for (step = 0; step < 8; ++step) {
    t = millis();
    done("renderFast", t, panel.renderFast(lcd, rings));
    delay(500);
  }
  delay(2000);

  Serial.println(F("4  a part: the number counts, nothing outside its box moves"));
  strcpy(title, "4 a part");
  step = 1;
  t = millis();
  done("render", t, panel.render(lcd, counter));
  delay(1000);
  for (int i = 0; i < 10; ++i) {
    // Only the number is new: the ring would move as well if more than the box
    // were drawn.
    ++step;
    t = millis();
    done("a part", t, panel.renderFast(lcd, counter, 304, 424, 192, 52));
  }
  delay(2000);

  Serial.println(F("5  asleep for 10 seconds: the picture stays"));
  Serial.println(panel.setSleep(true) ? F("  asleep") : F("  NG: no answer"));
  delay(10000);
  Serial.println(panel.setSleep(false) ? F("  awake") : F("  NG: no answer"));
  strcpy(title, "5 awake");
  t = millis();
  done("render", t, panel.render(lcd, frame));
  panel.setSleep(true);
  Serial.println(F("done; press reset for another round"));
}

void loop() { delay(1000); }
