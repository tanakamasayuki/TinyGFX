// TinyGFX - checking an AMOLED over QSPI (CO5300) on real hardware
//
//   board                 profile     before building
//   M5Stack StopWatch     stopwatch   take the // off #define BOARD_STOPWATCH below. It needs
//                                     the library TinyM5Board beside this repository, which
//                                     switches the panel on and lets go of its reset
//   a module              module      your pins and size, under "a module"
//
// **The driver was written from the datasheet and has not been seen on glass**;
// this is where that is made good.
//
// Pages follow one another every 5 seconds, forever. Serial (115200) says what to
// look at too.
//
//   0-3 rotations 0..3  the frame touches all four edges (on round glass: the circle),
//                       the block is at the top left of the middle, the digits read
//                       normally, and the bars say what colour they are: R G B
//   4   shades          grey, red, green and blue from dark to bright, in even steps
//   5   a part          the number counts in its box, and nothing outside it moves.
//                       The slanted lines that run into the box are not broken at its edges
//   6   motion          the ball goes across without a flicker; the time for one frame is
//                       on serial
//   7   the panel       bright, half, dim; colours inverted; dark for 3 seconds, and back
//
// This is a manual sketch. pytest only compiles it (tests/build_matrix/).
#include <TinyGFX.h>
#include <TinyGFX/BusQSPI.h>
#include <TinyGFX/DriverCO5300.h>
#include <TinyGFX/FontCell.h>
#include <tgfx_ascii.h>

// #define BOARD_STOPWATCH

#if defined(BOARD_STOPWATCH)
#include <TinyM5BoardStopWatch.h>
static const int16_t W = 468, H = 468, OFFSET_X = 6, OFFSET_Y = 0;
static const int8_t SCK_PIN = 40, D0_PIN = 41, D1_PIN = 42, D2_PIN = 46, D3_PIN = 45, CS_PIN = 39, RST_PIN = -1;
#else  // a module
static const int16_t W = 466, H = 466, OFFSET_X = 6, OFFSET_Y = 0;
static const int8_t SCK_PIN = 12, D0_PIN = 11, D1_PIN = 13, D2_PIN = 14, D3_PIN = 15, CS_PIN = 10, RST_PIN = 9;
#endif

static const int16_t ROWS = 16;
static uint16_t buffer[W * ROWS];
static TinyGFXBusQSPI bus(SCK_PIN, D0_PIN, D1_PIN, D2_PIN, D3_PIN, CS_PIN);
static TinyGFXDriverCO5300 panel(bus, buffer, W, H, RST_PIN, ROWS);
static TinyGFX lcd(panel);
static const TinyGFXFontRef font = {&tgfxAscii, &tinygfxFontCellOps};

// What is written stays inside the square that fits into round glass.
static const int16_t IN = (int16_t)(W * 15L / 100);
static const int16_t SIDE = (int16_t)(W - 2 * IN);

static int step = 0;
static char title[16] = "";

static void frame(TinyGFX& g) {
  g.drawRect(0, 0, g.width(), g.height(), TFT_WHITE);
  g.drawCircle(W / 2, H / 2, W / 2 - 1, TFT_YELLOW);
  g.fillRect(IN, IN, 24, 24, TFT_WHITE);
  g.setFont(&font);
  g.setTextColor(TFT_WHITE);
  g.setTextSize(3);
  g.drawString(title, IN + 36, IN);
}

static void rotations(TinyGFX& g) {
  frame(g);
  g.drawString("0123456789", IN, IN + 60);
  static const uint16_t color[] = {TFT_RED, TFT_GREEN, TFT_BLUE};
  static const char* const name[] = {"R", "G", "B"};
  for (int16_t i = 0; i < 3; ++i) {
    const int16_t x = (int16_t)(IN + i * (SIDE / 3));
    g.fillRect(x, IN + 120, SIDE / 3, 100, color[i]);
    g.drawString(name[i], x + 8, IN + 130);
  }
}

static void shades(TinyGFX& g) {
  frame(g);
  for (int16_t i = 0; i < 16; ++i) {
    const uint8_t v = (uint8_t)(i * 17);
    const int16_t x = (int16_t)(IN + i * (SIDE / 16));
    g.fillRect(x, IN + 50, SIDE / 16, 50, g.color565(v, v, v));
    g.fillRect(x, IN + 110, SIDE / 16, 50, g.color565(v, 0, 0));
    g.fillRect(x, IN + 170, SIDE / 16, 50, g.color565(0, v, 0));
    g.fillRect(x, IN + 230, SIDE / 16, 50, g.color565(0, 0, v));
  }
}

// Odd on purpose: the panel takes pixels by pairs.
static const int16_t BOX_X = W / 2 - 71, BOX_Y = H / 2 - 31, BOX_W = 143, BOX_H = 61;
static void counter(TinyGFX& g) {
  frame(g);
  for (int16_t i = 0; i < 8; ++i) g.drawLine(IN, (int16_t)(IN + 60 + i * 20), (int16_t)(IN + SIDE), (int16_t)(IN + 120 + i * 20), TFT_CYAN);
  g.drawRect(BOX_X, BOX_Y, BOX_W, BOX_H, TFT_WHITE);
  char text[8];
  snprintf(text, sizeof(text), "%d", 1000 + step);
  g.setTextColor(TFT_YELLOW, TFT_BLACK);
  g.drawString(text, BOX_X + 20, BOX_Y + 18);
}

static void ball(TinyGFX& g) {
  frame(g);
  g.fillCircle((int16_t)(IN + 40 + step * 4), H / 2, 40, TFT_ORANGE);
}

static void show(void (*draw)(TinyGFX&), const char* name, const char* look) {
  strncpy(title, name, sizeof(title) - 1);
  Serial.printf("%s: %s\n", name, look);
  if (!panel.render(lcd, draw)) Serial.println("  NG: render()");
}

void setup() {
  Serial.begin(115200);
#if defined(BOARD_STOPWATCH)
  Board.begin();
#endif
  delay(500);
  Serial.println("\nTinyGFX CO5300 check");
  panel.setOffset(OFFSET_X, OFFSET_Y);
  if (!lcd.begin()) Serial.println("  NG: begin()");
  // Nothing comes back from this panel: whether it shows anything only you can see.
}

void loop() {
  for (uint8_t r = 0; r < 4; ++r) {
    char name[8];
    snprintf(name, sizeof(name), "%u rot", r);
    lcd.setRotation(r);
    show(rotations, name, "the frame on the edges, the block top left, digits upright, bars R G B");
    delay(5000);
  }
  lcd.setRotation(0);

  show(shades, "4 shades", "even steps from dark to bright");
  delay(5000);

  step = 0;
  show(counter, "5 a part", "the number counts, nothing outside its box moves, the lines stay whole");
  while (step < 25) {
    ++step;
    panel.render(lcd, counter, BOX_X, BOX_Y, BOX_W, BOX_H);
    delay(200);
  }

  step = 0;
  show(ball, "6 motion", "the ball moves without a flicker");
  const uint32_t from = millis();
  const int frames = (SIDE - 80) / 4;
  while (step < frames) {
    ++step;
    panel.render(lcd, ball);
  }
  Serial.printf("  %lu ms for a frame\n", (unsigned long)(millis() - from) / frames);
  delay(1000);

  show(rotations, "7 panel", "bright, half, dim; inverted; dark for 3 seconds, and back");
  static const uint8_t level[] = {255, 128, 40};
  for (uint8_t i = 0; i < 3; ++i) {
    panel.setBrightness(level[i]);
    delay(1500);
  }
  panel.setBrightness(128);
  panel.invertDisplay(true);
  delay(1500);
  panel.invertDisplay(false);
  panel.setSleep(true);
  delay(3000);
  panel.setSleep(false);
  delay(1500);
}
