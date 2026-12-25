// E-paper (SSD1681, SSD1677, JD79653A), against models of the controllers.
//
// A model does what the datasheet says with the bytes on the wire: two memories
// of the picture, windows and address counters, BUSY, deep sleep. A pixel stays
// where it is unless it is driven, so if the driver loses track of what is on
// the glass, the traces of an old picture stay in the model as they would on the
// panel.
//
//   SSD1681   a full refresh shows the 24h memory; **a fast one only moves the
//             pixels in which the two memories differ, and then swaps them**
//   SSD1677   the same, with columns counted in pixels and the gates of the panel
//             running from the bottom
//   JD79653A  no memory is swapped, and nothing is known of "full" and "fast":
//             the model runs the waveforms it was sent
//
// The picture is compared with the same scene drawn into RGB565 memory.
#define TGFX_HOST_PROBE_SPI 1
#define TINYGFX_EPD_TIMEOUT 2000  // waited out twice below; short, and a busy PC looks like a dead panel
#include <SPI.h>
#include <TinyGFX.h>
#include <TinyGFX/BusSPI.h>
#include <TinyGFX/DriverJD79653A.h>
#include <TinyGFX/DriverSSD1677.h>
#include <TinyGFX/DriverSSD1681.h>
#include <TinyGFX/FontCell.h>
#include <TinyGFX/MemoryTarget.h>
#include <tgfx_ascii.h>
#include <tgfx_host_probe.h>
#include <tgfx_test.h>

static const TinyGFXFontRef asciiFont = {&tgfxAscii, &tinygfxFontCellOps};

static const uint8_t PIN_DC = 5, PIN_CS = 15, PIN_BUSY = 4, PIN_RST = 2;
static const int MAXW = 800, MAXH = 480;

#if TGFX_HOST_PROBE

// ---- the controllers -------------------------------------------------------
struct Model {
  int w = 200, h = 200;
  uint8_t mem[2][MAXW / 8 * MAXH];
  int8_t glass[MAXW * MAXH];      // from 0, black, to FULL, white; between is grey
  uint8_t reg[256][8];
  int cmd = -1, args = 0;
  bool asleep = false, stuck = false;
  int busyReads = 0;
  long bytes = 0, pixelBytes = 0, whileBusy = 0, outsideTxn = 0, csHigh = 0, past = 0, refused = 0;
  long full = 0, fast = 0;
  static const int FULL = 11;     // frames it takes from one end to the other

  void powerUp() {  // whatever happens to be in it
    scramble();
    for (int i = 0; i < MAXW * MAXH; ++i) glass[i] = (int8_t)((i / 5) % (FULL + 1));
  }
  void scramble() {
    for (int m = 0; m < 2; ++m) for (size_t i = 0; i < sizeof(mem[m]); ++i) mem[m][i] = (uint8_t)(i * 37 + m * 91);
  }
  void clearCounts() { bytes = pixelBytes = full = fast = 0; }
  bool isBusy() {
    if (stuck || asleep) return true;
    if (busyReads > 0) { --busyReads; return true; }
    return false;
  }
  int stride() const { return (w + 7) / 8; }
  bool one(int m, int px, int py) const { return (mem[m][py * stride() + (px >> 3)] >> (7 - (px & 7))) & 1; }
  void store(int m, int bx, int y, uint8_t v) {
    ++pixelBytes;
    if (bx < stride() && y >= 0 && y < h) mem[m][y * stride() + bx] = v;
    else ++past;
  }
  void hardReset() { asleep = false; busyReads = 2; scramble(); reset(); }

  virtual uint8_t busyLevel() const = 0;
  virtual void reset() {}
  virtual void command(uint8_t c) = 0;
  virtual void data(uint8_t v) = 0;
  virtual void setup() const {}   // report what begin() set
};

static const char* chip = "";
static void put(const char* name, const char* key, long value) {
  char full[32];
  snprintf(full, sizeof(full), "%s_%s", chip, name);
  tgfxReport2(full, key, value);
}

struct SSD16xx : Model {
  int bw = 0;                     // which of the two memories is 24h now
  int x = 0, y = 0;               // the address counters; x in bytes
  uint8_t busyLevel() const override { return 1; }
  void reset() override { bw = 0; }
  void command(uint8_t c) override {
    cmd = c;
    args = 0;
    if (c == 0x12) busyReads = 3;
    if (c == 0x20) refresh();
  }
  void data(uint8_t v) override {
    if (cmd == 0x24 || cmd == 0x26) {
      store(cmd == 0x24 ? bw : 1 - bw, x, y, v);
      if (x >= lastColumn()) { x = 0; y += (reg[0x11][0] & 2) ? 1 : -1; } else ++x;
      return;
    }
    if (args < 8) reg[cmd][args] = v;
    ++args;
    if (cmd == 0x4E) x = column();
    if (cmd == 0x4F) y = reg[0x4F][0] | (args > 1 ? reg[0x4F][1] << 8 : 0);
    if (cmd == 0x10 && v != 0) asleep = true;
  }
  void setup() const override {
    static const uint8_t regs[] = {0x01, 0x11, 0x18, 0x3C, 0x44, 0x45};
    for (uint8_t c : regs) {
      char key[4];
      snprintf(key, sizeof(key), "%02X", c);
      put("setup", key, reg[c][0] | reg[c][1] << 8 | (long)reg[c][2] << 16 | (long)reg[c][3] << 24);
    }
  }
  virtual int lastColumn() const = 0;    // of the window, in bytes
  virtual int column() const = 0;        // of the counter
  virtual int row(int py) const = 0;     // in memory, of row py on the glass
  void refresh() {
    busyReads = 7;
    const uint8_t how = reg[0x22][0];
    if (how != 0xF7 && how != 0xFF) { ++refused; return; }
    ++(how == 0xF7 ? full : fast);
    const bool noRed = reg[0x21][0] == 0x40;  // 26h counts as all 0
    for (int py = 0; py < h; ++py) for (int px = 0; px < w; ++px) {
      const bool white = one(bw, px, row(py));
      const bool shown = !noRed && one(1 - bw, px, row(py));
      if (how == 0xF7 || white != shown) glass[py * w + px] = white ? FULL : 0;
    }
    if (how == 0xFF) bw = 1 - bw;
  }
};
struct SSD1681 : SSD16xx {
  int lastColumn() const override { return reg[0x44][1]; }
  int column() const override { return reg[0x4E][0]; }
  int row(int py) const override { return py; }
};
struct SSD1677 : SSD16xx {
  int lastColumn() const override { return (reg[0x44][2] | reg[0x44][3] << 8) >> 3; }
  int column() const override { return (reg[0x4E][0] | reg[0x4E][1] << 8) >> 3; }
  int row(int py) const override { return h - 1 - py; }
};

struct JD79653A : Model {
  uint8_t lut[5][56];
  bool powered = false, windowed = false;
  int at = 0;
  uint8_t busyLevel() const override { return 0; }
  void reset() override {
    powered = windowed = false;
    memset(lut, 0, sizeof(lut));
    memset(reg, 0, sizeof(reg));
  }
  void command(uint8_t c) override {
    cmd = c;
    args = 0;
    switch (c) {
      case 0x02: powered = false; busyReads = 2; break;
      case 0x04: powered = true; busyReads = 4; break;
      case 0x10: case 0x13: at = 0; break;
      case 0x12: refresh(); break;
      case 0x91: windowed = true; break;
      case 0x92: windowed = false; break;
      default: break;
    }
  }
  void data(uint8_t v) override {
    if (cmd == 0x10 || cmd == 0x13) {
      const uint8_t* q = reg[0x90];  // from, to (in pixels), -, from, -, to (rows)
      const int x0 = windowed ? q[0] >> 3 : 0, x1 = windowed ? q[1] >> 3 : stride() - 1;
      const int y0 = windowed ? q[3] : 0, y1 = windowed ? q[5] : h - 1;
      const int y = y0 + at / (x1 - x0 + 1);
      if (y > y1) ++past;
      store(cmd == 0x13, x0 + at % (x1 - x0 + 1), y, v);
      ++at;
      return;
    }
    if (cmd >= 0x20 && cmd <= 0x24) {
      if (args < (cmd == 0x21 ? 42 : 56)) lut[cmd - 0x20][args] = v;
      else ++past;
    } else if (args < 8) {
      reg[cmd][args] = v;
    }
    ++args;
    if (cmd == 0x07 && v == 0xA5) { asleep = true; if (powered) ++refused; }
  }

  /// Where a waveform leaves a pixel. Seven bytes a group: how often, two and
  /// two phases, how often each two.
  int run(const uint8_t* wave, int level) const {
    for (int g = 0; g < 8; ++g, wave += 7) {
      for (int n = 0; n < wave[0]; ++n) for (int s = 0; s < 2; ++s) for (int m = 0; m < wave[5 + s]; ++m) {
        for (int k = 1 + 2 * s; k <= 2 + 2 * s; ++k) {
          const int frames = wave[k] & 63;
          if (wave[k] >> 6 == 1) level -= frames;
          if (wave[k] >> 6 == 2) level += frames;
          level = level < 0 ? 0 : level > FULL ? FULL : level;
        }
      }
    }
    return level;
  }
  int frames(const uint8_t* wave) const {
    int sum = 0;
    for (int g = 0; g < 8; ++g, wave += 7) {
      sum += wave[0] * (wave[5] * ((wave[1] & 63) + (wave[2] & 63)) + wave[6] * ((wave[3] & 63) + (wave[4] & 63)));
    }
    return sum;
  }
  void refresh() {
    busyReads = 7;
    const uint8_t how = reg[0x50][0];
    // On, black and white with waveforms from the registers, "with old data",
    // and the border left alone.
    if (!powered || (reg[0x00][0] & 0x33) != 0x33 || (how & 0x20) || how >> 6 != 3 ||
        reg[0x61][0] != stride() * 8 || reg[0x61][2] != h) { ++refused; return; }
    ++(frames(lut[0]) > 20 ? full : fast);
    uint8_t to[4][FULL + 1];
    for (int t = 0; t < 4; ++t) for (int v = 0; v <= FULL; ++v) to[t][v] = (uint8_t)run(lut[1 + t], v);
    // The table of 50h: {new, old} to 21h white-white, 22h black-white, 23h
    // white-black, 24h black-black, with 1 for white; DDX[0] = 0 turns it over.
    static const uint8_t table[2][4] = {{0, 1, 2, 3}, {3, 2, 1, 0}};
    for (int py = 0; py < h; ++py) for (int px = 0; px < w; ++px) {
      const int t = table[(how >> 4) & 1][one(1, px, py) << 1 | one(0, px, py)];
      glass[py * w + px] = (int8_t)to[t][(uint8_t)glass[py * w + px]];
    }
  }
};
static SSD1681 ssd1681;
static SSD1677 ssd1677;
static JD79653A jd79653a;
static Model* epd = &ssd1681;

static uint8_t onByte(uint8_t out, void*) {
  ++epd->bytes;
  if (!SPI.inTransaction()) ++epd->outsideTxn;
  if (digitalRead(PIN_CS) != LOW) ++epd->csHigh;
  if (epd->stuck || epd->asleep || epd->busyReads > 0) ++epd->whileBusy;
  if (digitalRead(PIN_DC) == LOW) epd->command(out);
  else epd->data(out);
  return 0xFF;
}
static int onRead(uint8_t pin, uint8_t held, void*) {
  return pin == PIN_BUSY ? (epd->isBusy() ? epd->busyLevel() : !epd->busyLevel()) : held;
}
static void onWrite(uint8_t pin, uint8_t value, void*) {
  if (pin == PIN_RST && value == LOW) epd->hardReset();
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
  const int lw = (rot & 1) ? epd->h : epd->w, lh = (rot & 1) ? epd->w : epd->h;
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
    if (rot == 1) { px = epd->w - 1 - y; py = x; }
    if (rot == 2) { px = epd->w - 1 - x; py = epd->h - 1 - y; }
    if (rot == 3) { px = y; py = epd->h - 1 - x; }
    if (epd->glass[py * epd->w + px] != (paper ? Model::FULL : 0)) ++bad;
  }
  return bad;
}

static uint16_t image[MAXW * MAXH];
static void shot(const char* what) {
  char name[32];
  snprintf(name, sizeof(name), "%s_%s", chip, what);
  for (int i = 0; i < epd->w * epd->h; ++i) image[i] = epd->glass[i] == Model::FULL ? 0xFFFF : epd->glass[i] ? 0x8410 : 0x0000;
  tgfxShot(name, image, epd->w, epd->h);
}

static void report(const char* name, bool ok, long bad) {
  put(name, "ok", ok ? 1 : 0);
  put(name, "wrong", bad);
  put(name, "full", epd->full);
  put(name, "fast", epd->fast);
  put(name, "pixels", epd->pixelBytes);
  epd->clearCounts();
}

static uint8_t buffer[MAXW / 8 * MAXH + 1];

template <class Panel>
static void wholeBuffer(TinyGFXBus& bus, int w, int h) {
  epd->w = w; epd->h = h;
  epd->powerUp();
  Panel panel(bus, buffer, (int16_t)w, (int16_t)h, PIN_BUSY, PIN_RST);
  TinyGFX lcd(panel);
  step = 0;
  epd->clearCounts();
  report("begin", lcd.begin(), 0);
  epd->setup();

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
  put("sleep", "ok", panel.setSleep(true) ? 1 : 0);
  put("sleep", "asleep", epd->asleep ? 1 : 0);
  epd->clearCounts();
  ok = panel.displayFast();
  put("asleep", "bytes", epd->bytes);
  report("asleep", ok, 0);
  ok = panel.setSleep(false);
  draw(1);
  ok = panel.displayFast() && ok;
  report("awake", ok, wrong(0));

  epd->stuck = true;
  report("stuck", lcd.begin(), 0);
  epd->stuck = false;
}

/// The same scene through a buffer of `rows` rows, at every rotation.
template <class Panel>
static void bands(TinyGFXBus& bus, const char* name, int w, int h, int rows) {
  epd->w = w; epd->h = h;
  epd->powerUp();
  Panel panel(bus, buffer, (int16_t)w, (int16_t)h, PIN_BUSY, PIN_RST, (int16_t)rows);
  TinyGFX lcd(panel);
  const size_t used = (size_t)((w + 7) / 8 * rows);
  buffer[used] = 0xA5;
  bool ok = lcd.begin();
  epd->clearCounts();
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
  put(name, "display", panel.display() ? 1 : 0);  // refused: the buffer is only a band
  put(name, "past_buffer", buffer[used] == 0xA5 ? 0 : 1);
}

template <class Panel>
static void all(TinyGFXBus& bus, Model& model, const char* name, int w, int h) {
  epd = &model;
  chip = name;
  wholeBuffer<Panel>(bus, w, h);
  bands<Panel>(bus, "band8", w, h, 8);
  bands<Panel>(bus, "band7", w, h, 7);        // the last band is short
  bands<Panel>(bus, "odd", 122, 250, 16);     // a width that is not whole bytes
  put("bad", "while_busy", epd->whileBusy);
  put("bad", "outside_txn", epd->outsideTxn);
  put("bad", "cs_high", epd->csHigh);
  put("bad", "past_memory", epd->past);
  put("bad", "refused", epd->refused);
  put("bad", "open", SPI.inTransaction() || digitalRead(PIN_CS) != HIGH ? 1 : 0);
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
  TinyGFXBusSPI bus(SPI, PIN_DC, PIN_CS, 10000000UL);
  SPI.setTransferHook(onByte, nullptr);
  HostArduino::setPinReadHook(onRead, nullptr);
  HostArduino::setPinWriteHook(onWrite, nullptr);

  all<TinyGFXDriverSSD1681>(bus, ssd1681, "ssd1681", 200, 200);
  all<TinyGFXDriverJD79653A>(bus, jd79653a, "jd79653a", 200, 200);
  all<TinyGFXDriverSSD1677>(bus, ssd1677, "ssd1677", 800, 480);

  HostArduino::clearPinHooks();
  SPI.setTransferHook(nullptr);
  tgfxTestDone();
#endif
}
void loop() {}
