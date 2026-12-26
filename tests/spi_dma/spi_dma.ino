// TinyGFXBusDmaSPI, the one for an ESP32, and TinyGFXDmaCanvas on a stand-in for
// ESP-IDF's SPI driver (common_libs/tgfx_idf) that reads a buffer as late as DMA may.
//
// A model of an ST7789 watches SCK, MOSI, DC and CS and keeps the picture, which is
// compared with the same scene drawn into memory.
#include <TinyGFX.h>
#include <TinyGFX/DriverST7789.h>
#include <TinyGFX/MemoryTarget.h>
#include <tgfx_host_probe.h>
#include <tgfx_idf.h>
#include <tgfx_test.h>

#define TINYGFX_DMA_CHUNK 50  // not a divisor of a row
#define ARDUINO_ARCH_ESP32
#include <TinyGFX/BusDmaSPI.h>
#include <TinyGFX/DmaCanvas.h>
#undef ARDUINO_ARCH_ESP32

#if TGFX_HOST_PROBE
static const uint8_t SCK_ = 18, MOSI_ = 23, DC_ = 27, CS_ = 14;
static const int W = 140, H = 116;

static uint16_t glass[H][W], want[H][W], whole[W * H];
static uint8_t level[256], cmd, args[4];
static int bits, nargs, win[4];
static uint32_t in;
static long pixel, sent, past, stray;

static void byteIn(uint8_t v) {
  if (!level[DC_]) { cmd = v; nargs = 0; pixel = 0; return; }
  if (cmd == 0x2C) {
    if (!(nargs++ & 1)) { args[0] = v; return; }
    const int w = win[1] - win[0] + 1;
    const long x = win[0] + pixel % w, y = win[2] + pixel / w;
    ++pixel;
    ++sent;
    if (x >= W || y > win[3] || y >= H) { ++past; return; }
    glass[y][x] = (uint16_t)(args[0] << 8 | v);
  } else if ((cmd == 0x2A || cmd == 0x2B) && nargs < 4) {
    args[nargs++] = v;
    if (nargs < 4) return;
    int* o = win + (cmd == 0x2B ? 2 : 0);
    o[0] = args[0] << 8 | args[1];
    o[1] = args[2] << 8 | args[3];
  }
}
static void onWrite(uint8_t pin, uint8_t value, void*) {
  const uint8_t was = level[pin];
  level[pin] = value;
  if ((pin == CS_ || pin == DC_) && value != was && bits) { ++stray; bits = 0; }
  if (pin != SCK_ || !value || was) return;
  if (level[CS_]) { ++stray; return; }
  in = in << 1 | level[MOSI_];
  if (++bits == 8) { bits = 0; byteIn((uint8_t)in); }
}

static int step = 0;
static long together = 0;  // bands that were drawn while another was on its way
static void scene(TinyGFX& g) {
  if (tgfxIdf.waiting) ++together;
  g.fillRect(5, 5, 31, 9, (uint16_t)(0x1234 * (step + 1)));
  g.fillCircle((int16_t)(40 + step * 11), 60, 27, TFT_RED);
  g.drawLine(3, H - 4, W - 4, 19, TFT_GREEN);
  g.drawRect(0, 0, W, H, TFT_CYAN);
}
static void expect(int x0, int y0, int w, int h) {
  TinyGFXMemoryTarget mem(whole, W, H);
  TinyGFX ref(mem);
  ref.begin();
  ref.fillScreen(TFT_BLACK);
  scene(ref);
  for (int y = y0; y < y0 + h; ++y) for (int x = x0; x < x0 + w; ++x) want[y][x] = whole[y * W + x];
}
static void report(const char* name, bool ok) {
  long wrong = 0;
  for (int y = 0; y < H; ++y) for (int x = 0; x < W; ++x) wrong += glass[y][x] != want[y][x];
  tgfxReport2(name, "ok", ok ? 1 : 0);
  tgfxReport2(name, "wrong", wrong);
  tgfxReport2(name, "pixels", sent);
  tgfxReport2(name, "together", together);
  sent = together = 0;
}

static TinyGFXBusDmaSPI bus(SCK_, MOSI_, DC_, CS_);
static TinyGFXDriverST7789 panel(bus, W, H);
static TinyGFX lcd(panel);
alignas(4) static uint16_t buffer[W * H * 2 + 2];

struct Try {  // in a struct, so that the IDE writes no prototype for a template
  template <class C>
  static void both(const char* name, C& canvas) {
  char what[24];
  ++step;
  expect(0, 0, W, H);
  report(name, canvas.render(lcd, scene));
  ++step;
  expect(17, 11, 51, 43);
  snprintf(what, sizeof(what), "%s_part", name);
  report(what, canvas.render(lcd, scene, 17, 11, 51, 43));
}
};
#endif

void setup() {
  Serial.begin(115200);
#if !TGFX_HOST_PROBE
  Serial.println("TEST skip spi_dma");
  Serial.println("TEST done");
#else
  tgfxTestBegin("spi_dma");
  HostArduino::setPinWriteHook(onWrite, nullptr);
  tgfxReport("begin", lcd.begin() && bus.ready() ? 1 : 0);
  sent = 0;

  // Straight to the panel: colours and pixels in turn.
  lcd.fillScreen(TFT_BLACK);
  scene(lcd);
  together = 0;
  for (int i = 0; i < 90 * 5; ++i) whole[i] = (uint16_t)(i * 397 + 5);
  lcd.pushImage(20, 90, 90, 5, whole);
  uint16_t kept[90 * 5];
  memcpy(kept, whole, sizeof(kept));
  expect(0, 0, W, H);
  for (int y = 0; y < 5; ++y) for (int x = 0; x < 90; ++x) want[90 + y][20 + x] = kept[y * 90 + x];
  report("direct", true);

  { TinyGFXTileCanvas c(panel, buffer, W * 16); Try::both("one", c); }
  { TinyGFXDmaCanvas c(panel, bus, buffer, W * 16 * 2); Try::both("two", c); }
  { TinyGFXDmaCanvas c(panel, bus, buffer, W * 1 * 2); Try::both("rows1", c); }
  {
    TinyGFXDmaCanvas c(panel, bus, nullptr, 0);
    tgfxReport("none", c.render(lcd, scene) ? 1 : 0);
    c.setBuffer(buffer, W * H * 2);  // one transfer has room for 16,000 pixels: this takes two
    Try::both("large", c);
  }
  buffer[W * 9 * 2] = 0xA5A5;
  { TinyGFXDmaCanvas c(panel, bus, buffer, W * 9 * 2); Try::both("nine", c); }
  tgfxReport("past_buffer", buffer[W * 9 * 2] == 0xA5A5 ? 0 : 1);
  // Memory that DMA does not reach, as PSRAM.
  tgfxIdf.beyond = buffer;
  tgfxIdf.beyondEnd = buffer + W * H * 2;
  { TinyGFXDmaCanvas c(panel, bus, buffer, W * 16 * 2); Try::both("psram", c); }

  tgfxReport("bad_past", past);
  tgfxReport("bad_stray", stray);
  tgfxReport("bad_overwritten", tgfxIdf.overwritten);
  tgfxReport("bad_idf", tgfxIdf.broken);
  tgfxTestDone();
#endif
}
void loop() {}
