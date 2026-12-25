// E-paper with greys (IT8951), against a model of the controller.
//
// The model speaks the words on the wire: a preamble and a word at a time, BUSY
// between them, registers, and a memory of its own for the picture. It counts
// what the real one would answer with a hang or a wrong picture:
//
//   - bytes sent while BUSY is low, with CS high or outside a transaction
//   - a picture loaded, or a refresh started, while the last one is going on
//   - a load that is not four pixels to a word, not finished, or too long
//   - a refresh before it has been told what is on the glass (after a reset)
//
// The glass is compared with the same scene drawn into RGB565 memory, after
// every refresh and over the whole screen: what lies outside a part has to be
// what it was.
#define TINYGFX_EPD_TIMEOUT 1500  // waited out below; short, and a busy PC looks like a dead panel
#include <SPI.h>
#include <TinyGFX.h>
#include <TinyGFX/DriverIT8951.h>
#include <TinyGFX/FontCell.h>
#include <TinyGFX/MemoryTarget.h>
#include <tgfx_ascii.h>
#include <tgfx_host_probe.h>
#include <tgfx_test.h>

static const TinyGFXFontRef asciiFont = {&tgfxAscii, &tinygfxFontCellOps};

static const uint8_t PIN_CS = 15, PIN_BUSY = 27, PIN_RST = 23;
static const int W = 960, H = 540;

#if TGFX_HOST_PROBE

enum { INIT = 0, DU = 1, GC16 = 2 };
static const uint8_t UNKNOWN = 99;  // on the glass, from before

struct Controller {
  uint8_t memory[H][W];  // 0 black to 15 white
  uint8_t glass[H][W];
  uint16_t reg[0x2000];
  uint32_t address = 0x00123400;
  bool stuck = false, hung = false, silent = false, asleep = false, running = false;
  int notReady = 0;      // how many times BUSY will read low
  int work = 0;          // how many times the engines will say they are busy
  uint32_t clockNow = 0, readClock = 0, pixelClock = 0;

  long at = 0;           // bytes since CS went low
  uint16_t shift = 0, kind = 0, cmd = 0;
  uint16_t arg[8], answer[4];
  int args = 0;
  uint16_t area[5];
  long loaded = 0;
  bool loading = false;

  int resets = 0, refreshes = 0;
  uint16_t modes[8], last[5];
  long pixelBytes = 0;
  // Mistakes.
  long whileBusy = 0, csHigh = 0, outsideTxn = 0, overlap = 0, badLoad = 0, blind = 0,
       past = 0, narrow = 0, wrongAddress = 0, notPacked = 0, notRunning = 0;

  void forget() { refreshes = 0; pixelBytes = 0; memset(modes, 0xFF, sizeof(modes)); }

  void reset() {
    ++resets;
    asleep = running = loading = false;
    work = 0;
    notReady = 5;
    memset(reg, 0, sizeof(reg));
    memset(memory, 7, sizeof(memory));
    memset(glass, UNKNOWN, sizeof(glass));  // as far as the controller can tell
  }

  void word(uint16_t v) {
    if (kind == 0x6000) return command(v);
    if (kind != 0x0000) return;
    if (loading) return pixels(v);
    if (args < 8) arg[args] = v;
    ++args;
    if (cmd == 0x0011 && args == 2) reg[arg[0] & 0x1FFF] = arg[1];
    if (cmd == 0x0010 && args == 1) {
      answer[0] = arg[0] == 0x1224 ? (hung ? 0xFFFF : work > 0 ? work-- : 0) : reg[arg[0] & 0x1FFF];
    }
    if (cmd == 0x0021 && args == 5) {
      memcpy(area, arg, sizeof(area));
      if (area[0] != 0x0120 || area[1] % 4 || area[3] % 4 || !area[3] || !area[4]) ++badLoad;
      if (work > 0) ++overlap;
      if (reg[0x0004] != 1) ++notPacked;
      loaded = 0;
      loading = true;
    }
    if (cmd == 0x0034 && args == 5) refresh();
  }

  void command(uint16_t v) {
    if (loading && (v != 0x0022 || loaded != (long)area[3] * area[4])) ++badLoad;
    loading = false;
    cmd = v;
    args = 0;
    if (v == 0x0001) running = true;
    else if (!running) ++notRunning;
    if (v == 0x0302) {
      const uint16_t info[4] = {W, H, (uint16_t)address, (uint16_t)(address >> 16)};
      for (int i = 0; i < 4; ++i) answer[i] = silent ? 0xFFFF : info[i];
    }
    if (v == 0x0003) { asleep = true; if (work > 0) ++overlap; }
  }

  void pixels(uint16_t v) {
    pixelClock = clockNow;
    pixelBytes += 2;
    for (int i = 0; i < 4; ++i, ++loaded) {
      const long x = area[1] + loaded % area[3], y = area[2] + loaded / area[3];
      if (x < W && y < H && loaded < (long)area[3] * area[4]) memory[y][x] = (uint8_t)(v >> (12 - 4 * i)) & 15;
      else ++past;
    }
  }

  void refresh() {
    memcpy(last, arg, sizeof(last));
    if (refreshes < 8) modes[refreshes] = arg[4];
    ++refreshes;
    if (work > 0) ++overlap;
    if (((uint32_t)reg[0x020A] << 16 | reg[0x0208]) != address) ++wrongAddress;
    if ((arg[0] & ~3) == ((arg[0] + arg[2] - 1) & ~3)) ++narrow;
    work = 3;
    for (int y = arg[1]; y < arg[1] + arg[3]; ++y) for (int x = arg[0]; x < arg[0] + arg[2]; ++x) {
      if (x >= W || y >= H) { ++past; continue; }
      if (arg[4] != INIT && glass[y][x] == UNKNOWN) ++blind;
      if (arg[4] == INIT) glass[y][x] = 15;
      else if (arg[4] == GC16) glass[y][x] = memory[y][x];
      else if (memory[y][x] % 15 == 0) glass[y][x] = memory[y][x];  // DU moves to black and white only
    }
  }
};
static Controller epd;

static uint8_t onByte(uint8_t v, void*) {
  Controller& c = epd;
  if (digitalRead(PIN_CS) != LOW) { ++c.csHigh; return 0xFF; }
  if (!SPI.inTransaction()) ++c.outsideTxn;
  if (c.stuck || c.asleep || c.notReady > 0) ++c.whileBusy;
  const long n = c.at++;
  c.shift = (uint16_t)(c.shift << 8 | v);
  uint8_t out = 0;
  if (c.kind == 0x1000 && n >= 4 && n < 12) {  // a word that means nothing comes first
    c.readClock = c.clockNow;
    const uint16_t w = c.answer[(n - 4) / 2];
    out = (uint8_t)(n & 1 ? w : w >> 8);
  }
  if (n == 1) { c.kind = c.shift; c.notReady = 1; }
  else if (n & 1) c.word(c.shift);
  if (n == 3 && c.kind == 0x1000) c.notReady = 1;
  return out;
}
static int onRead(uint8_t pin, uint8_t held, void*) {
  if (pin != PIN_BUSY) return held;
  if (epd.stuck || epd.asleep) return LOW;
  if (epd.notReady > 0) { --epd.notReady; return LOW; }
  return HIGH;
}
static void onWrite(uint8_t pin, uint8_t value, void*) {
  if (pin == PIN_CS) {
    if (value == HIGH && epd.at) epd.notReady = 1;
    epd.at = 0;
    epd.kind = 0xFFFF;
  }
  if (pin == PIN_RST && value == LOW) epd.reset();
}
static void onTransaction(bool active, const SPISettings& s, void*) {
  if (active) epd.clockNow = s._clock;
}

// ---- the scene, and what it should look like --------------------------------
static int step = 0;
static void scene(TinyGFX& g) {
  static uint16_t bits[23 * 7];
  for (int i = 0; i < 23 * 7; ++i) bits[i] = g.color565((uint8_t)(i * 11), (uint8_t)(i * 5), (uint8_t)(255 - i));
  const int16_t w = g.width(), h = g.height();
  g.drawRect(0, 0, w, h, TFT_BLACK);
  for (int i = 0; i < 20; ++i) {
    const uint8_t v = (uint8_t)(i * 13);
    g.fillRect((int16_t)(5 + i * 21), 5, (int16_t)(9 + i % 5), 31, g.color565(v, v, v));
  }
  g.fillCircle((int16_t)(90 + step * 53), 130, 57, TFT_BLACK);
  g.fillCircle((int16_t)(90 + step * 53), 130, 30, g.color565(150, 150, 150));
  g.drawLine(3, (int16_t)(h - 4), (int16_t)(w - 4), 190, TFT_BLUE);
  g.pushImage((int16_t)(w - 30), (int16_t)(h - 9), 23, 7, bits);
  g.pushImage(-4, 60, 23, 7, bits);
  g.setFont(&asciiFont);
  g.setTextColor(TFT_BLACK);
  g.setTextSize(4);
  char text[8];
  snprintf(text, sizeof(text), "%d", 1234 * (step + 1));
  g.drawString(text, 11, 200);
  g.setTextColor(TFT_YELLOW, TFT_BLACK);
  g.drawString("ABC", (int16_t)(w - 130), 121);
}

static uint16_t drawn[W * H];
static uint8_t want[H][W];

/// What should be on the glass from now on: the scene at rotation `rot`, inside
/// x0..x1, y0..y1 of the glass.
static void expect(uint8_t rot, int mode, int x0 = 0, int y0 = 0, int x1 = W - 1, int y1 = H - 1) {
  const int lw = (rot & 1) ? H : W, lh = (rot & 1) ? W : H;
  TinyGFXMemoryTarget mem(drawn, (int16_t)lw, (int16_t)lh);
  TinyGFX ref(mem);
  ref.begin();
  ref.fillScreen(TFT_WHITE);
  scene(ref);
  for (int y = 0; y < lh; ++y) for (int x = 0; x < lw; ++x) {
    const uint16_t c = drawn[y * lw + x];
    const int sum = (c >> 11) + ((c >> 5) & 63) + (c & 31);
    int px = x, py = y;  // a quarter turn clockwise each time
    if (rot == 1) { px = W - 1 - y; py = x; }
    if (rot == 2) { px = W - 1 - x; py = H - 1 - y; }
    if (rot == 3) { px = y; py = H - 1 - x; }
    if (px < x0 || px > x1 || py < y0 || py > y1) continue;
    want[py][px] = (uint8_t)(mode == DU ? (sum >= 63 ? 15 : 0) : (int)(sum * 15 / 125.0 + 0.5));
  }
}
static long wrong() {
  long bad = 0;
  for (int y = 0; y < H; ++y) for (int x = 0; x < W; ++x) bad += epd.glass[y][x] != want[y][x];
  return bad;
}

static void shot(const char* name) {
  for (int y = 0; y < H; ++y) for (int x = 0; x < W; ++x) {
    const int v = epd.glass[y][x] * 17;
    drawn[y * W + x] = (uint16_t)((v >> 3) << 11 | (v >> 2) << 5 | v >> 3);
  }
  tgfxShot(name, drawn, W, H);
}

/// `modes` as digits, the first one first: 0 clears, 1 is fast, 2 has greys.
static void report(const char* name, bool ok) {
  tgfxReport2(name, "ok", ok ? 1 : 0);
  tgfxReport2(name, "wrong", wrong());
  long modes = 9;
  for (int i = 0; i < epd.refreshes && i < 8; ++i) modes = modes * 10 + epd.modes[i];
  tgfxReport2(name, "modes", modes);
  tgfxReport2(name, "bytes", epd.pixelBytes);
  epd.forget();
}

static uint8_t buffer[W / 2 * H + 1];

static void wholeBuffer() {
  TinyGFXDriverIT8951 panel(SPI, buffer, W, H, PIN_CS, PIN_BUSY, PIN_RST);
  TinyGFX lcd(panel);
  tgfxReport("begin", lcd.begin() ? 1 : 0);
  tgfxReport("begin_refreshes", epd.refreshes);
  tgfxReport("begin_resets", epd.resets);
  tgfxReport("reg_packed", epd.reg[0x0004]);
  tgfxReport("reg_address", (long)epd.reg[0x020A] << 16 | epd.reg[0x0208]);

  auto draw = [&](int s) { step = s; lcd.fillScreen(TFT_WHITE); scene(lcd); };
  epd.forget();
  draw(0);
  bool ok = panel.display();
  expect(0, GC16);
  report("first", ok);
  shot("first");
  tgfxReport("clock_read", (long)epd.readClock);
  tgfxReport("clock_pixels", (long)epd.pixelClock);
  tgfxReport("busy", panel.busy() ? 1 : 0);
  tgfxReport("idle", panel.waitIdle() && !panel.busy() ? 1 : 0);

  // Fast: only what has been drawn since goes out.
  report("nothing_new", panel.displayFast());
  lcd.fillRect(101, 300, 9, 20, TFT_RED);
  lcd.drawPixel(131, 310, TFT_WHITE);
  ok = panel.displayFast();
  for (int y = 300; y < 320; ++y) for (int x = 96; x < 136; ++x) {
    want[y][x] = (uint8_t)(x >= 101 && x < 110 ? 0 : x == 131 && y == 310 ? 15 : want[y][x] >= 8 ? 15 : 0);
  }
  report("small", ok);
  tgfxReport("small_x", epd.last[0]);
  tgfxReport("small_y", epd.last[1]);
  tgfxReport("small_w", epd.last[2]);
  tgfxReport("small_h", epd.last[3]);

  for (uint8_t rot = 0; rot < 4; ++rot) {
    lcd.setRotation(rot);
    char name[8];
    snprintf(name, sizeof(name), "rot%d", rot);
    draw(rot);
    ok = panel.display();
    expect(rot, GC16);
    report(name, ok);
    if (rot == 1) shot("rot1");
    snprintf(name, sizeof(name), "fast%d", rot);
    draw(rot + 1);
    ok = panel.displayFast();
    expect(rot, DU);
    report(name, ok);
  }
  shot("fast3");
  lcd.setRotation(0);

  // A part, out of a buffer for the whole screen: the rest of the buffer stays,
  // and what had been drawn there is still news.
  draw(1);
  ok = panel.display();
  expect(0, GC16);
  report("before_part", ok);
  lcd.fillRect(800, 400, 16, 16, TFT_BLACK);
  step = 2;
  ok = panel.render(lcd, scene, 40, 60, 200, 150);
  expect(0, GC16, 40, 60, 239, 209);
  report("part", ok);
  ok = panel.displayFast();
  for (int y = 400; y < 416; ++y) for (int x = 800; x < 816; ++x) want[y][x] = 0;
  report("after_part", ok);

  // BUSY sticks half way: what was drawn is still news afterwards.
  step = 1;
  ok = panel.render(lcd, [](TinyGFX& g) { scene(g); epd.stuck = true; }, 40, 60, 200, 150);
  epd.stuck = false;
  report("failed", ok);
  ok = panel.displayFast();
  expect(0, DU, 40, 60, 239, 209);
  report("after_failed", ok);
  step = 3;
  ok = panel.render(lcd, scene);
  expect(0, GC16);
  report("render", ok);
  report("render_all", panel.displayFast());

  // Asleep nothing answers, and nothing may be sent. The buffer lives on.
  tgfxReport("sleep", panel.setSleep(true) && epd.asleep ? 1 : 0);
  report("asleep", panel.displayFast());
  ok = panel.setSleep(false);
  ok = panel.displayFast() && ok;
  expect(0, DU);
  report("awake", ok);

  epd.hung = true;
  tgfxReport("hung", panel.display() ? 1 : 0);
  epd.hung = false;
  epd.stuck = true;
  const uint32_t from = millis();
  tgfxReport("stuck", lcd.begin() ? 1 : 0);
  tgfxReport("stuck_ms", (long)(millis() - from));
  epd.stuck = false;
}

/// The same scene through a buffer of `rows` rows, at every rotation.
static void bands(const char* name, int rows) {
  TinyGFXDriverIT8951 panel(SPI, buffer, W, H, PIN_CS, PIN_BUSY, PIN_RST, (int16_t)rows);
  TinyGFX lcd(panel);
  buffer[W / 2 * rows] = 0xA5;
  bool ok = lcd.begin();
  epd.forget();
  char what[24];
  for (uint8_t rot = 0; rot < 4; ++rot) {
    lcd.setRotation(rot);
    step = rot;
    ok = panel.render(lcd, scene) && ok;
    expect(rot, GC16);
    snprintf(what, sizeof(what), "%s_%d", name, rot);
    report(what, ok);

    // Then a part of it, that starts and ends anywhere, with a new scene.
    step = rot + 1;
    ok = panel.renderFast(lcd, [](TinyGFX& g) { scene(g); }, 77, 61, 251, 203);
    int x0 = 77, y0 = 61, x1 = 77 + 251 - 1, y1 = 61 + 203 - 1;
    if (rot == 1) { x0 = W - 1 - (61 + 203 - 1); y0 = 77; x1 = W - 1 - 61; y1 = 77 + 251 - 1; }
    if (rot == 2) { x0 = W - 1 - (77 + 251 - 1); y0 = H - 1 - (61 + 203 - 1); x1 = W - 1 - 77; y1 = H - 1 - 61; }
    if (rot == 3) { x0 = 61; y0 = H - 1 - (77 + 251 - 1); x1 = 61 + 203 - 1; y1 = H - 1 - 77; }
    x0 = x0 / 8 * 8;
    x1 = x1 / 8 * 8 + 7;
    expect(rot, DU, x0, y0, x1, y1);
    snprintf(what, sizeof(what), "%s_part%d", name, rot);
    report(what, ok);
    if (rot == 1) shot(name);
  }
  lcd.setRotation(0);
  report("off_screen", panel.render(lcd, scene, W, 0, 10, 10) && panel.render(lcd, scene, -20, 5, 20, 5));
  ok = panel.render(lcd, scene, -10, -10, 25, 20);
  expect(0, GC16, 0, 0, 15, 9);
  report("corner", ok);
  tgfxReport2(name, "display", panel.display() ? 1 : 0);  // refused: the buffer is only a band
  tgfxReport2(name, "past_buffer", buffer[W / 2 * rows] == 0xA5 ? 0 : 1);
}

/// How often the scene is drawn: a narrow part takes more rows at a time.
static int calls = 0;
static void countBands() {
  TinyGFXDriverIT8951 panel(SPI, buffer, W, H, PIN_CS, PIN_BUSY, PIN_RST, 48);
  TinyGFX lcd(panel);
  lcd.begin();
  auto count = [](TinyGFX&) { ++calls; };
  panel.render(lcd, count);
  tgfxReport("bands_whole", calls);
  calls = 0;
  panel.render(lcd, count, 0, 0, 96, 540);
  tgfxReport("bands_narrow", calls);
  epd.forget();
}

static void badSetups() {
  TinyGFXDriverIT8951 none(SPI, nullptr, W, H, PIN_CS, PIN_BUSY), odd(SPI, buffer, 958, H, PIN_CS, PIN_BUSY),
      noBusy(SPI, buffer, W, H, PIN_CS, -1), noCs(SPI, buffer, W, H, -1, PIN_BUSY);
  tgfxReport("bad_setups", none.init() || odd.init() || noBusy.init() || noCs.init() ? 1 : 0);
}
#endif

void setup() {
  Serial.begin(115200);
#if !TGFX_HOST_PROBE
  Serial.println("TEST skip epd_it8951");
  Serial.println("TEST done");
#else
  tgfxTestBegin("epd_it8951");
  SPI.begin();
  SPI.setTransferHook(onByte, nullptr);
  SPI.setTransactionHook(onTransaction, nullptr);
  HostArduino::setPinReadHook(onRead, nullptr);
  HostArduino::setPinWriteHook(onWrite, nullptr);

  badSetups();
  wholeBuffer();
  bands("band48", 48);
  bands("band7", 7);
  countBands();
  {
    TinyGFXDriverIT8951 panel(SPI, buffer, W, H, PIN_CS, PIN_BUSY, PIN_RST);
    epd.silent = true;  // MISO is not connected
    tgfxReport("silent", panel.init() ? 1 : 0);
    epd.silent = false;
  }

  tgfxReport("bad_while_busy", epd.whileBusy);
  tgfxReport("bad_cs_high", epd.csHigh);
  tgfxReport("bad_outside_txn", epd.outsideTxn);
  tgfxReport("bad_overlap", epd.overlap);
  tgfxReport("bad_load", epd.badLoad);
  tgfxReport("bad_blind", epd.blind);
  tgfxReport("bad_past", epd.past);
  tgfxReport("bad_narrow", epd.narrow);
  tgfxReport("bad_address", epd.wrongAddress);
  tgfxReport("bad_not_packed", epd.notPacked);
  tgfxReport("bad_not_running", epd.notRunning);
  tgfxReport("bad_open", SPI.inTransaction() || digitalRead(PIN_CS) != HIGH ? 1 : 0);

  HostArduino::clearPinHooks();
  SPI.setTransferHook(nullptr);
  SPI.setTransactionHook(nullptr);
  tgfxTestDone();
#endif
}
void loop() {}
