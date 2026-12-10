// TinyGFX - OledTextGraph
//
// Text on top, a graph below, on one monochrome OLED. The text is
// TinyGFXText (no buffer, font built in); the graph is ordinary TinyGFX
// drawing.
//
// The two split the screen by page - an 8-pixel row - because that is how
// the panel is written: display() sends whole pages, full width. So the
// buffer here covers only the graph's pages, not the screen:
//
//   rows 0-2   text    TinyGFXText writes them straight to the panel
//   pages 3-7  graph   a 5-page band buffer (640 B instead of 1 KB)
//
// Nothing drawn through `lcd` can reach the text: the band drops whatever
// falls outside it, and display() sends only the band's pages. Do not call
// panel.render() - it walks every page of the screen, the text rows too.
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

// The buffer holds the graph's pages only.
static uint8_t band[WIDTH * GRAPH_PAGES];

TinyGFXBusI2C bus(Wire, /*address*/ 0x3C);
TINYGFX_PANEL panel(bus, band, GRAPH_PAGES);
TinyGFX lcd(panel);                        // the graph
TinyGFXText<TINYGFX_PANEL> text(bus);      // the text: 25 characters x 8 rows

// The last readings, oldest first: one per pixel column inside the frame.
static const int16_t SAMPLES = WIDTH - 2;
static uint8_t samples[SAMPLES];
static int16_t count = 0;

// A reading to plot, 0-100. Stands in for a sensor: replace it with yours.
// (A random walk, by hand: not every core has random().)
static uint8_t readLevel() {
  static int16_t level = 50;
  static uint16_t seed = 1;
  seed = (uint16_t)(seed * 25173u + 13849u);
  level += (int16_t)((seed >> 8) % 13) - 6;   // -6 .. +6
  if (level < 0) level = 0;
  if (level > 100) level = 100;
  return (uint8_t)level;
}

static int16_t levelToY(uint8_t v) {
  // Inside the frame: GRAPH_Y + 1 (100) down to GRAPH_Y + GRAPH_H - 2 (0)
  return (int16_t)(GRAPH_Y + GRAPH_H - 2 - (int16_t)v * (GRAPH_H - 3) / 100);
}

// Redraw the whole graph into the band and send it: pages 3-7 only.
static void drawGraph() {
  panel.clearBuffer();
  lcd.drawRect(0, GRAPH_Y, WIDTH, GRAPH_H, TFT_WHITE);
  const int16_t x0 = (int16_t)(1 + SAMPLES - count);   // newest at the right edge
  for (int16_t i = 1; i < count; ++i) {
    lcd.drawLine((int16_t)(x0 + i - 1), levelToY(samples[i - 1]),
                 (int16_t)(x0 + i), levelToY(samples[i]), TFT_WHITE);
  }
  panel.display();
}

void setup() {
  Wire.begin();             // the sketch owns the bus; TinyGFX never begins it
  lcd.begin();              // initialises the panel - once, for both
  panel.setBandPage(GRAPH_PAGE);   // the band stands for pages 3-7 from now on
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

  // The text: print over the old value, then clear what is left of it.
  text.setCursor(0, 1);
  text.print("now ");
  text.print(v);
  text.clearToEndOfLine();
  text.setCursor(0, 2);
  text.print("min ");
  text.print(lo);
  text.print("  max ");
  text.print(hi);
  text.clearToEndOfLine();

  drawGraph();
  delay(200);
}
