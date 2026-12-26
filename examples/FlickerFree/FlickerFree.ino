// TinyGFX - FlickerFree
//
// With no framebuffer, clearing and then drawing flickers. TinyGFXBands
// splits the screen into horizontal bands, draws one band at a time into a
// small RAM buffer and sends it. All it needs is width * rows * 2 bytes.
//
// The drawing function runs once per band, but its coordinates are always
// whole-screen.
#include <TinyGFX.h>
#include <TinyGFX/BusSoftSPI.h>
#include <TinyGFX/panels/ST7789_240x240.h>
#include <TinyGFX/Bands.h>

static const int16_t WIDTH = 240;
static const int16_t HEIGHT = 240;

TinyGFXBusSoftSPI bus(/*sck*/5, /*mosi*/6, /*dc*/3, /*cs*/4);
TinyGFXPanelST7789_240x240 panel(bus, /*rst*/2);

// The buffer of one band. All it costs is width * rows * 2 bytes.
//
//    1 row  =   480 B  <- where a CH32V003 (2 KB of RAM) has to sit
//    4 rows = 1,920 B  <- already tight on an Uno R3
//   16 rows = 7,680 B  <- comfortable on an ESP32, and faster: fewer transfers
//
// Changing the row count does not change the image by a single pixel
// (tests/tile/ checks exactly that). It trades speed against RAM, nothing more.
#if defined(__AVR__) || defined(__riscv)
static const int16_t BAND_ROWS = 1;
#else
static const int16_t BAND_ROWS = 16;
#endif
static uint16_t buffer[WIDTH * BAND_ROWS];
TinyGFXBands bands(panel, buffer);
TinyGFX lcd(panel);

struct Ball {
  int16_t x;
  int16_t y;
  int16_t dx;
  int16_t dy;
};
static Ball ball = {40, 40, 3, 2};

// Runs once per band, on black. It should only draw: anything expensive in here
// runs that many times.
void drawScene(TinyGFX& g) {
  g.drawRect(0, 0, WIDTH, HEIGHT, TFT_DARKGREY);
  g.fillCircle(ball.x, ball.y, 16, TFT_CYAN);
}

void setup() {
  lcd.begin();
  // Common panel adjustments - uncomment what your module needs
  // (docs/PANEL_TUNING.md):
  // panel.invertDisplay(false);     // colours come out inverted
  // panel.setRgbOrder(false);       // red and blue swapped
  // panel.setMirror(true, false);   // mirrored left-right
  // lcd.setRotation(1);             // landscape
}

void loop() {
  ball.x += ball.dx;
  ball.y += ball.dy;
  if (ball.x < 17 || ball.x > WIDTH - 18) ball.dx = -ball.dx;
  if (ball.y < 17 || ball.y > HEIGHT - 18) ball.dy = -ball.dy;

  bands.render(lcd, drawScene);
  // Only around the circle, which sends far less:
  // bands.render(lcd, drawScene, ball.x - 19, ball.y - 19, 39, 39);
  delay(16);
}
