// E-paper (SSD1681), against a model of the controller.
//
// The model does what the datasheet says with the bytes on the wire: two
// memories of the picture, windows and address counters, BUSY, deep sleep. A
// full refresh shows the 24h memory. **A fast one only moves the pixels in which
// the two memories differ, and then swaps them** - so if the driver loses track
// of what is on the glass, the traces of an old picture stay in the model as
// they would on the panel.
//
// The picture is compared with the same scene drawn into RGB565 memory.
#define TGFX_HOST_PROBE_SPI 1
#define TINYGFX_EPD_TIMEOUT 2000  // waited out twice below; short, and a busy PC looks like a dead panel
#include <SPI.h>
#include <TinyGFX.h>
#include <TinyGFX/BusSPI.h>
#include <TinyGFX/DriverSSD1681.h>
#include <TinyGFX/FontCell.h>
#include <TinyGFX/MemoryTarget.h>
#include <tgfx_ascii.h>
#include <tgfx_host_probe.h>
#include <tgfx_test.h>

static const TinyGFXFontRef asciiFont = {&tgfxAscii, &tinygfxFontCellOps};

static const uint8_t PIN_DC = 5, PIN_CS = 15, PIN_BUSY = 4, PIN_RST = 2;
static const int MAXW = 200, MAXH = 250;

#if TGFX_HOST_PROBE

// ---- the controller --------------------------------------------------------
struct Model {
  int w = 200, h = 200;
  uint8_t mem[2][MAXW / 8 * MAXH];
  int bw = 0;                     // which of the two is 24h now
  uint8_t glass[MAXW * MAXH];     // 1 = white
  uint8_t reg[256][8];
  int cmd = -1, args = 0;
  int x = 0, y = 0;
  bool asleep = false, stuck = false;
  int busyReads = 0;
  long bytes = 0, pixelBytes = 0, whileBusy = 0, outsideTxn = 0, csHigh = 0, past = 0;
  long full = 0, fast = 0;

  void powerOn() {  // whatever happens to be in it
    for (int m = 0; m < 2; ++m) for (size_t i = 0; i < sizeof(mem[m]); ++i) mem[m][i] = (uint8_t)(i * 37 + m * 91);
    for (int i = 0; i < MAXW * MAXH; ++i) glass[i] = (uint8_t)((i / 5) & 1);
    bw = 0;
  }
  void clearCounts() { bytes = pixelBytes = full = fast = 0; }
  bool isBusy() {
    if (stuck || asleep) return true;
    if (busyReads > 0) { --busyReads; return true; }
    return false;
  }
  bool white(int m, int px, int py) const { return (mem[m][py * ((w + 7) / 8) + (px >> 3)] >> (7 - (px & 7))) & 1; }

  void command(uint8_t c) {
    cmd = c;
    args = 0;
    if (c == 0x12) busyReads = 3;
    if (c == 0x20) refresh();
  }
  void data(uint8_t v) {
    if (cmd == 0x24 || cmd == 0x26) {
      ++pixelBytes;
      const int stride = (w + 7) / 8;
      if (x < stride && y < h) mem[cmd == 0x24 ? bw : 1 - bw][y * stride + x] = v;
      else ++past;
      if (x >= reg[0x44][1]) { x = reg[0x44][0]; ++y; } else ++x;
      return;
    }
    if (args < 8) reg[cmd][args] = v;
    ++args;
    if (cmd == 0x4E) x = v;
    if (cmd == 0x4F) y = reg[0x4F][0] | (args > 1 ? reg[0x4F][1] << 8 : 0);
    if (cmd == 0x10 && v != 0) asleep = true;
  }
  void refresh() {
    busyReads = 7;
    const uint8_t how = reg[0x22][0];
    if (how == 0xF7) {
      ++full;
      for (int py = 0; py < h; ++py) for (int px = 0; px < w; ++px) glass[py * w + px] = white(bw, px, py);
    } else if (how == 0xFF) {
      ++fast;
      for (int py = 0; py < h; ++py) for (int px = 0; px < w; ++px) {
        if (white(bw, px, py) != white(1 - bw, px, py)) glass[py * w + px] = white(bw, px, py);
      }
      bw = 1 - bw;
    }
  }
};
static Model epd;

static uint8_t onByte(uint8_t out, void*) {
  ++epd.bytes;
  if (!SPI.inTransaction()) ++epd.outsideTxn;
  if (digitalRead(PIN_CS) != LOW) ++epd.csHigh;
  if (epd.stuck || epd.asleep || epd.busyReads > 0) ++epd.whileBusy;
  if (digitalRead(PIN_DC) == LOW) epd.command(out);
  else epd.data(out);
  return 0xFF;
}
static int onRead(uint8_t pin, uint8_t held, void*) {
  return pin == PIN_BUSY ? (epd.isBusy() ? 1 : 0) : held;
}
static void onWrite(uint8_t pin, uint8_t value, void*) {
  if (pin == PIN_RST && value == LOW) { epd.asleep = false; epd.busyReads = 2; }
}

// ---- the scene, and what it should look like --------------------------------
static int step = 0;
static void scene(TinyGFX& g) {
  static const uint16_t kColors[] = {TFT_BLACK, TFT_RED, TFT_BLUE, TFT_YELLOW, TFT_CYAN, TFT_WHITE};
  static uint16_t bits[9 * 5];
  for (int i = 0; i < 45; ++i) bits[i] = (i % 3) ? TFT_WHITE : TFT_BLACK;
  const int16_t w = g.width(), h = g.height();
  g.drawRect(0, 0, w, h, TFT_BLACK);
  for (int i = 0; i < 6; ++i) g.fillRect((int16_t)(5 + i * 13), 5, (int16_t)(9 + i), 11, kColors[i]);
  g.fillCircle((int16_t)(40 + step * 23), 60, 17, TFT_BLACK);
  g.fillCircle((int16_t)(40 + step * 23), 60, 9, TFT_WHITE);
  g.drawLine(3, (int16_t)(h - 4), (int16_t)(w - 4), 90, TFT_BLACK);
  g.pushImage((int16_t)(w - 14), (int16_t)(h - 9), 9, 5, bits);
  g.pushImage(-4, 30, 9, 5, bits);
  g.setFont(&asciiFont);
  g.setTextColor(TFT_BLACK);
  g.setTextSize(2);
  char text[8];
  snprintf(text, sizeof(text), "%d", 1234 * (step + 1));
  g.drawString(text, 11, 100);
  g.setTextColor(TFT_WHITE, TFT_BLACK);
  g.drawString("ABC", (int16_t)(w - 50), 120);
}

static uint16_t want[MAXW * MAXH];

/// Pixels of the glass that are not what the scene says, at rotation `rot`.
static long wrong(uint8_t rot) {
  const int lw = (rot & 1) ? epd.h : epd.w, lh = (rot & 1) ? epd.w : epd.h;
  TinyGFXMemoryTarget mem(want, (int16_t)lw, (int16_t)lh);
  TinyGFX ref(mem);
  ref.begin();
  ref.fillScreen(TFT_WHITE);
  scene(ref);
  long bad = 0;
  for (int y = 0; y < lh; ++y) for (int x = 0; x < lw; ++x) {
    const uint16_t c = want[y * lw + x];
    const int r = (c >> 11) * 255 / 31, g = ((c >> 5) & 63) * 255 / 63, b = (c & 31) * 255 / 31;
    const bool paper = (30 * r + 59 * g + 11 * b) / 100 >= 128;
    int px = x, py = y;  // a quarter turn clockwise each time
    if (rot == 1) { px = epd.w - 1 - y; py = x; }
    if (rot == 2) { px = epd.w - 1 - x; py = epd.h - 1 - y; }
    if (rot == 3) { px = y; py = epd.h - 1 - x; }
    if ((epd.glass[py * epd.w + px] != 0) != paper) ++bad;
  }
  return bad;
}

static uint16_t image[MAXW * MAXH];
static void shot(const char* name) {
  for (int i = 0; i < epd.w * epd.h; ++i) image[i] = epd.glass[i] ? 0xFFFF : 0x0000;
  tgfxShot(name, image, epd.w, epd.h);
}

static void report(const char* name, bool ok, long bad) {
  tgfxReport2(name, "ok", ok ? 1 : 0);
  tgfxReport2(name, "wrong", bad);
  tgfxReport2(name, "full", epd.full);
  tgfxReport2(name, "fast", epd.fast);
  tgfxReport2(name, "pixels", epd.pixelBytes);
  epd.clearCounts();
}

static uint8_t buffer[MAXW / 8 * MAXH];

static void wholeBuffer(TinyGFXBus& bus) {
  epd.w = 200; epd.h = 200;
  epd.powerOn();
  TinyGFXDriverSSD1681 panel(bus, buffer, 200, 200, PIN_BUSY, PIN_RST);
  TinyGFX lcd(panel);
  step = 0;
  epd.clearCounts();
  report("begin", lcd.begin(), 0);
  tgfxReport("reg01", epd.reg[0x01][0] | epd.reg[0x01][1] << 8 | (long)epd.reg[0x01][2] << 16);
  tgfxReport("reg11", epd.reg[0x11][0]);
  tgfxReport("reg44", epd.reg[0x44][0] | epd.reg[0x44][1] << 8);
  tgfxReport("reg45", epd.reg[0x45][0] | epd.reg[0x45][1] << 8);
  tgfxReport("reg45end", epd.reg[0x45][2] | epd.reg[0x45][3] << 8);
  tgfxReport("reg3C", epd.reg[0x3C][0]);
  tgfxReport("reg18", epd.reg[0x18][0]);

  auto draw = [&](int s) { step = s; lcd.fillScreen(TFT_WHITE); scene(lcd); };
  draw(0);
  bool ok = panel.displayFast();  // nothing is known of the panel: has to be a full one
  report("first", ok, wrong(0));
  shot("first");
  for (int s = 1; s <= 4; ++s) {
    draw(s);
    ok = panel.displayFast();
    char name[8];
    snprintf(name, sizeof(name), "fast%d", s);
    report(name, ok, wrong(0));
  }
  shot("fast4");
  draw(2);
  ok = panel.display();
  report("full", ok, wrong(0));
  draw(3);
  ok = panel.displayFast();
  report("again", ok, wrong(0));

  // Asleep nothing answers, and nothing may be sent.
  tgfxReport("sleep_ok", panel.setSleep(true) ? 1 : 0);
  tgfxReport("sleep_reg", epd.reg[0x10][0]);
  epd.clearCounts();
  ok = panel.displayFast();
  tgfxReport("asleep_bytes", epd.bytes);
  report("asleep", ok, 0);
  ok = panel.setSleep(false);
  draw(1);
  ok = panel.displayFast() && ok;
  report("awake", ok, wrong(0));

  epd.stuck = true;
  report("stuck", lcd.begin(), 0);
  epd.stuck = false;
}

/// The same scene through a buffer of `rows` rows, at every rotation.
static void bands(TinyGFXBus& bus, const char* name, int w, int h, int rows) {
  epd.w = w; epd.h = h;
  epd.powerOn();
  TinyGFXDriverSSD1681 panel(bus, buffer, (int16_t)w, (int16_t)h, PIN_BUSY, PIN_RST, (int16_t)rows);
  TinyGFX lcd(panel);
  const size_t used = (size_t)((w + 7) / 8 * rows);
  buffer[used] = 0xA5;
  bool ok = lcd.begin();
  epd.clearCounts();
  long bad = 0;
  for (uint8_t rot = 0; rot < 4; ++rot) {
    lcd.setRotation(rot);
    step = rot;
    ok = panel.renderFast(lcd, scene) && ok;
    bad += wrong(rot);
    if (rot == 1) shot(name);
  }
  step = 1;
  ok = panel.render(lcd, [](TinyGFX& g) { scene(g); }) && ok;
  bad += wrong(3);
  report(name, ok, bad);
  tgfxReport2(name, "display", panel.display() ? 1 : 0);  // refused: the buffer is only a band
  tgfxReport2(name, "past_buffer", buffer[used] == 0xA5 ? 0 : 1);
}
#endif

void setup() {
  Serial.begin(115200);
#if !TGFX_HOST_PROBE
  Serial.println("TEST skip epd");
  Serial.println("TEST done");
#else
  tgfxTestBegin("epd");
  SPI.begin();
  TinyGFXBusSPI bus(SPI, PIN_DC, PIN_CS, 20000000UL);
  SPI.setTransferHook(onByte, nullptr);
  HostArduino::setPinReadHook(onRead, nullptr);
  HostArduino::setPinWriteHook(onWrite, nullptr);

  wholeBuffer(bus);
  bands(bus, "band8", 200, 200, 8);
  bands(bus, "band7", 200, 200, 7);    // the last band is short
  bands(bus, "odd", 122, 250, 16);     // a width that is not whole bytes, two-byte row numbers

  tgfxReport("while_busy", epd.whileBusy);
  tgfxReport("outside_txn", epd.outsideTxn);
  tgfxReport("cs_high", epd.csHigh);
  tgfxReport("past_memory", epd.past);
  tgfxReport("open", SPI.inTransaction() || digitalRead(PIN_CS) != HIGH ? 1 : 0);
  HostArduino::clearPinHooks();
  SPI.setTransferHook(nullptr);
  tgfxTestDone();
#endif
}
void loop() {}
