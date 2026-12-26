// The tiled-rendering invariant:
//   whatever the band height, not one pixel differs from drawing directly
#include <TinyGFX.h>
#include <TinyGFX/BusCapture.h>
#include <TinyGFX/DriverST7789.h>
#include <TinyGFX/Bands.h>
#include <TinyGFX/MemoryTarget.h>
#include <TinyGFX/TileCanvas.h>
#include <tgfx_test.h>

static const int W = 48, H = 48;
static uint16_t gram[W * H];
TinyGFXBusCapture bus(gram, W, H);
TinyGFXDriverST7789 panel(bus, W, H);
TinyGFX lcd(panel);

static uint16_t band[W * 8];
static const uint16_t BG = 0x0841;

static void scene(TinyGFX& g, void* ctx) {
  (void)ctx;
  g.fillCircle(24, 24, 18, 0x001F);
  g.drawLine(0, 0, 47, 47, 0xF800);
  g.fillRect(4, 20, 40, 6, 0x07E0);
  g.drawRect(1, 1, 46, 46, 0xFFE0);
  g.fillTriangle(2, 46, 24, 10, 46, 40, 0xF81F);
}

static const int ROWS[] = {1, 2, 3, 5, 7, 8};

static uint16_t ref[W * H];
static void snapshot() { for (int i = 0; i < W * H; ++i) ref[i] = gram[i]; }
static long diffFromSnapshot() {
  long d = 0;
  for (int i = 0; i < W * H; ++i) { if (gram[i] != ref[i]) ++d; }
  return d;
}

void setup() {
  Serial.begin(115200);
  tgfxTestBegin("tile");
  lcd.begin();

  // Drawn directly (the baseline)
  bus.fill(0);
  bus.resetCounters();
  lcd.fillScreen(BG);
  scene(lcd, nullptr);
  tgfxReport("direct_pixels", (long)bus.pixelCount());
  tgfxShot("direct", gram, W, H);

  for (unsigned i = 0; i < sizeof(ROWS) / sizeof(ROWS[0]); ++i) {
    const int rows = ROWS[i];
    TinyGFXTileCanvas canvas(panel, band, (uint32_t)(W * rows));
    canvas.setBackgroundColor(BG);
    canvas.begin();

    char key[16], name[16];
    snprintf(key, sizeof(key), "rows%d", rows);
    snprintf(name, sizeof(name), "tile%d", rows);

    tgfxReport2(key, "tilerows", (long)canvas.tileRows());
    bus.fill(0);
    bus.resetCounters();
    const bool ok = canvas.render(scene);
    tgfxReport2(key, "ok", ok ? 1 : 0);
    tgfxReport2(key, "pixels", (long)bus.pixelCount());
    tgfxShot(name, gram, W, H);
  }

  // A lambda must draw exactly what the function pointer + void* form draws.
  // The code path differs (a trampoline sits in between), so pin it here.
  {
    TinyGFXTileCanvas c(panel, band, (uint32_t)(W * 4));
    c.setBackgroundColor(BG);
    c.begin();
    bus.fill(0);
    bus.resetCounters();
    c.render(scene);
    tgfxReport("fnptr_pixels", (long)bus.pixelCount());
    snapshot();

    // With a capture. Count the calls too, and check they match the bands.
    int bands = 0;
    TinyGFXTileCanvas c2(panel, band, (uint32_t)(W * 4));
    c2.setBackgroundColor(BG);
    c2.begin();
    bus.fill(0);
    bus.resetCounters();
    c2.render([&](TinyGFX& g) { ++bands; scene(g, nullptr); });
    tgfxReport("lambda_pixels", (long)bus.pixelCount());
    tgfxReport("lambda_diff", diffFromSnapshot());
    tgfxReport("lambda_bands", (long)bands);
    tgfxReport("lambda_tilerows", (long)c2.tileRows());
  }

  // The sketch's own lcd drawn into RAM for a while (docs/API.md, TinyGFXMemoryTarget):
  // its settings go along, the panel gets nothing, and the copy looks as drawn at once.
  {
    auto stamp = [](TinyGFX& g, int16_t x, int16_t y) {
      g.fillRect(x, y, 20, 12, BG);
      g.fillCircle((int16_t)(x + 9), (int16_t)(y + 5), 5, 0xF800);
      g.drawRect(x, y, 20, 12, 0xFFE0);
    };
    bus.fill(0);
    stamp(lcd, 13, 17);
    snapshot();
    bus.fill(0);
    bus.resetCounters();
    static uint16_t box[20 * 12];
    TinyGFXMemoryTarget mem(box, 20, 12);
    TinyGFXTarget& was = lcd.setTarget(mem);
    lcd.resetClipRect();
    stamp(lcd, 0, 0);
    tgfxReport("aside_width", lcd.width());
    tgfxReport("aside_sent", (long)bus.pixelCount());
    lcd.setTarget(was);
    lcd.resetClipRect();
    lcd.pushImage(13, 17, 20, 12, box);
    tgfxReport("aside_diff", diffFromSnapshot());
    tgfxReport("aside_back", lcd.width());

    // A window of the screen: what is drawn outside it is dropped.
    mem.setSize(W, H);
    mem.setBufferRegion(17, 12);
    mem.setBufferColumns(13, 20);
    mem.fillBuffer(0);
    lcd.setTarget(mem);
    lcd.resetClipRect();
    stamp(lcd, 13, 17);
    lcd.fillRect(0, 0, W, 17, 0x07E0);
    lcd.fillRect(33, 0, 15, H, 0x07E0);
    lcd.drawLine(0, 29, W - 1, 47, 0x07E0);
    lcd.setTarget(was);
    lcd.resetClipRect();
    bus.fill(0);
    lcd.pushImage(13, 17, 20, 12, mem.buffer());
    tgfxReport("window_diff", diffFromSnapshot());
  }

  // A buffer too small for even one row cannot draw
  {
    TinyGFXTileCanvas tiny(panel, band, 4);
    tiny.begin();
    tgfxReport("toosmall_rows", (long)tiny.tileRows());
    tgfxReport("toosmall_ok", tiny.render(scene) ? 1 : 0);
  }

  // TinyGFXBands: the same scene with the sketch's own lcd
  {
    auto draw = [](TinyGFX& g) { g.fillScreen(BG); scene(g, nullptr); };
    for (uint8_t r = 0; r < 4; ++r) {
      lcd.setRotation(r);
      bus.fill(0);
      draw(lcd);
      snapshot();
      long diff = 0;
      for (unsigned i = 0; i < sizeof(ROWS) / sizeof(ROWS[0]); ++i) {
        TinyGFXBands bands(panel, band, (uint32_t)(W * ROWS[i]));
        bus.fill(0);
        if (!bands.render(lcd, draw)) ++diff;
        diff += diffFromSnapshot();
      }
      char key[16];
      snprintf(key, sizeof(key), "bands%d", r);
      tgfxReport2(key, "diff", diff);
    }
    lcd.setRotation(0);
    bus.fill(0);
    draw(lcd);
    snapshot();

    // A part, half of it off the screen: nothing else is sent. The array tells its size.
    TinyGFXBands bands(panel, band);
    bus.resetCounters();
    tgfxReport("part_ok", bands.render(lcd, draw, -4, 40, 12, 20) ? 1 : 0);
    tgfxReport("part_pixels", (long)bus.pixelCount());
    tgfxReport("part_outside", bands.render(lcd, draw, W, 0, 5, 5) ? 1 : 0);
    tgfxReport("part_diff", diffFromSnapshot());
    // It draws straight to the panel again, with nothing cut off, and on black.
    bands.render(lcd, [](TinyGFX&) {});
    long lit = 0;
    for (int i = 0; i < W * H; ++i) if (gram[i]) ++lit;
    tgfxReport("empty_lit", lit);
    draw(lcd);
    tgfxReport("after_diff", diffFromSnapshot());

    // Its buffer given later, and one that could not be had
    TinyGFXBands late(panel, nullptr, 0);
    tgfxReport("later_before", late.render(lcd, draw) ? 1 : 0);
    late.setBuffer(nullptr, (uint32_t)(W * 4));
    tgfxReport("later_none", late.render(lcd, draw) ? 1 : 0);
    late.setBuffer(band, (uint32_t)(W * 4));
    bus.fill(0);
    tgfxReport("later_ok", late.render(lcd, draw) ? 1 : 0);
    tgfxReport("later_diff", diffFromSnapshot());
    late.setBuffer(band, W - 1);
    tgfxReport("later_small", late.render(lcd, draw) ? 1 : 0);
  }

  // With auto-clear off, the background is not repainted
  {
    TinyGFXTileCanvas c(panel, band, (uint32_t)(W * 4));
    c.setBackgroundColor(BG);
    c.begin();
    c.setAutoClear(false);
    bus.fill(0);
    bus.resetCounters();
    c.render(scene);
    tgfxShot("noautoclear", gram, W, H);
  }

  tgfxTestDone();
}
void loop() {}
