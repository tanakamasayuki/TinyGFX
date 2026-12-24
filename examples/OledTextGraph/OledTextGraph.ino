// TinyGFX - OledTextGraph
//
// Text on top, a graph below, on one monochrome OLED. The text is
// TinyGFXText (no buffer, font built in); the graph is ordinary TinyGFX
// drawing.
//
// The two split the screen by page - an 8-pixel row - because that is how
// the panel is written: whole pages, full width.
//
//   rows 0-2   text    TinyGFXText writes them straight to the panel
//   pages 3-7  graph   render() over those pages, a page at a time
//
// render(gfx, draw, firstPage, pageCount) draws and sends only its pages, so
// the text rows are never touched. It needs a one-page buffer (128 B),
// whatever the range; with any other it draws nothing. Plain render(gfx, draw) would walk every page of the
// screen and clear the text too.
#include <TinyGFX.h>
#include <TinyGFX/BusI2C.h>
#include <TinyGFX/panels/SSD1306_128x64.h>   // or panels/SH1106_128x64.h
#include <TinyGFX/Text.h>
#include <Wire.h>

// Where the graph goes, in pages (8 pixels). Everything above is text.
static const int16_t GRAPH_PAGE = 3;
static const int16_t GRAPH_PAGES = 5;
static const int16_t GRAPH_Y = GRAPH_PAGE * 8;    // 24
static const int16_t GRAPH_H = GRAPH_PAGES * 8;   // 40
static const int16_t WIDTH = TINYGFX_PANEL::kWidth;

// One page of buffer: render() reuses it for each page of the graph.
static uint8_t band[WIDTH];

TinyGFXBusI2C bus(Wire, /*address*/ 0x3C);
TINYGFX_PANEL panel(bus, band, /*bufferPages*/ 1);
TinyGFX lcd(panel);                        // the graph
TinyGFXText<TINYGFX_PANEL> text(bus);      // the text: 25 characters x 8 rows

// The last readings, oldest first: one per pixel column inside the frame.
static const int16_t SAMPLES = WIDTH - 2;
static uint8_t samples[SAMPLES];
static int16_t count = 0;

// A reading to plot, 0-100. Stands in for a sensor: replace it with yours.
static uint8_t readLevel() {
  static int16_t level = 50;
  level += (int16_t)random(-6, 7);   // -6 .. +6
  if (level < 0) level = 0;
  if (level > 100) level = 100;
  return (uint8_t)level;
}

static int16_t levelToY(uint8_t v) {
  // Inside the frame: GRAPH_Y + 1 (100) down to GRAPH_Y + GRAPH_H - 2 (0)
  return (int16_t)(GRAPH_Y + GRAPH_H - 2 - (int16_t)v * (GRAPH_H - 3) / 100);
}

// The whole graph, in whole-screen coordinates. render() calls it once per
// page and keeps only what lands on that page.
static void drawGraph(TinyGFX& lcd) {
  lcd.drawRect(0, GRAPH_Y, WIDTH, GRAPH_H, TFT_WHITE);
  const int16_t x0 = (int16_t)(1 + SAMPLES - count);   // newest at the right edge
  for (int16_t i = 1; i < count; ++i) {
    lcd.drawLine((int16_t)(x0 + i - 1), levelToY(samples[i - 1]),
                 (int16_t)(x0 + i), levelToY(samples[i]), TFT_WHITE);
  }
}

void setup() {
  Wire.begin();             // the sketch owns the bus; TinyGFX never begins it
  lcd.begin();              // initialises the panel - once, for both
  text.clear();             // the whole screen, text rows and graph alike

  text.setCursor(0, 0);     // column, row - rows are 8 pixels
  text.print("Level");
}

void loop() {
  const uint8_t v = readLevel();
  if (count == SAMPLES) {
    for (int16_t i = 1; i < SAMPLES; ++i) samples[i - 1] = samples[i];
    --count;
  }
  samples[count++] = v;

  uint8_t lo = 100;
  uint8_t hi = 0;
  for (int16_t i = 0; i < count; ++i) {
    if (samples[i] < lo) lo = samples[i];
    if (samples[i] > hi) hi = samples[i];
  }

  // The text: print over the old value, then clear what is left of it, up to
  // the column where the longest one ends ("100" is three characters).
  text.setCursor(0, 1);
  text.print("now ");
  text.print(v);
  text.clearTo(4 + 3);
  text.setCursor(0, 2);
  text.print("min ");
  text.print(lo);
  text.print("  max ");
  text.print(hi);
  text.clearTo(4 + 3 + 6 + 3);

  // Pages 3-7 only. A lambda rather than the bare function name lets the
  // compiler inline the drawing (about 70 B smaller on a CH32V003).
  panel.render(lcd, [](TinyGFX& g) { drawGraph(g); }, GRAPH_PAGE, GRAPH_PAGES);
  delay(200);
}
