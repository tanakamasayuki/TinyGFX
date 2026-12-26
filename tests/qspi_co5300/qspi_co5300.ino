// AMOLED over QSPI (CO5300), against a model of the controller.
//
// The model watches the six pins: it takes the data lines at the rising edge of
// SCK, reads the four bytes that open a transfer, and keeps the picture in a
// memory of its own. It counts what the real one would answer with a wrong
// picture or none:
//
//   - a window that does not begin on, and measure, pairs of pixels (7.5.21, 7.5.22)
//   - pixels past the window or outside the memory, or half a pixel
//   - pixels before SPI may write the memory (7.5.57) or before COLMOD
//   - SLPOUT sooner than 120 ms after a reset or SLPIN, DISPON sooner than 60 ms
//     after SLPOUT, or with noise in the memory (5.6.2)
//   - an opening byte it does not know, or data lines that change while SCK is high
//
// What is on the glass is compared with the same scene drawn into RGB565 memory,
// over the whole screen: what lies outside a part has to be what it was.
//
// Everything goes through TinyGFXBusSoftQSPI first. The bands then go through
// TinyGFXBusQSPI too, the one for an ESP32, on a stand-in for ESP-IDF's driver
// (common_libs/tgfx_idf) that sends a buffer as it is at the end of the transfer.
#include <TinyGFX.h>
#include <TinyGFX/BusSoftQSPI.h>
#include <TinyGFX/DriverCO5300.h>
#include <TinyGFX/FontCell.h>
#include <TinyGFX/MemoryTarget.h>
#include <tgfx_ascii.h>
#include <tgfx_host_probe.h>
#include <tgfx_idf.h>
#include <tgfx_test.h>

// Not a divisor of a row or a band, so that the transfers end anywhere.
#define TINYGFX_QSPI_CHUNK 100
#define ARDUINO_ARCH_ESP32
#include <TinyGFX/BusQSPI.h>
#undef ARDUINO_ARCH_ESP32

static const TinyGFXFontRef asciiFont = {&tgfxAscii, &tinygfxFontCellOps};

static const uint8_t SCK_ = 40, D0_ = 41, D1_ = 42, D2_ = 46, D3_ = 45, CS_ = 39, RST_ = 12;
static const int W = 140, H = 116, OX = 6, OY = 4;  // not square, so that a wrong turn shows

#if TGFX_HOST_PROBE

static const int GW = 480, GH = 480;
static const uint16_t NOISE = 0xA5C3;

struct Controller {
  uint16_t memory[GH][GW];
  bool on = false, asleep = true, writable = false, depth16 = false, inverted = false;
  uint8_t madctl = 0xFF, brightness = 0, control = 0;
  uint32_t resetAt = 0, sleptAt = 0, wokeAt = 0;

  int bits = 0;          // of the byte that is coming in
  long bytes = 0;        // since CS went low
  uint32_t in = 0;
  uint8_t head[4], args[4];
  int window[4] = {0, 0, 0, 0};  // columns, rows, both ends included
  long pixel = 0;

  int resets = 0, softResets = 0, windows = 0;
  long pixels = 0;
  // Mistakes.
  long odd = 0, past = 0, half = 0, locked = 0, depth = 0, early = 0, noise = 0, unknown = 0,
       glitch = 0, tooShort = 0;

  void reset() {
    on = writable = depth16 = false;
    asleep = true;
    resetAt = millis();
    for (int y = 0; y < GH; ++y) for (int x = 0; x < GW; ++x) memory[y][x] = NOISE;
  }

  void select(bool low) {
    if (!low) {
      if (bits) ++half;
      if (bytes > 0 && bytes < 4) ++tooShort;
      if (bytes >= 4 && head[0] == 0x32 && ((bytes & 1) || pixel != room())) ++half;  // the driver fills its windows
    }
    bits = 0;
    bytes = 0;
    pixel = 0;
  }
  long room() const { return (long)(window[1] - window[0] + 1) * (window[3] - window[2] + 1); }

  /// The data lines at a rising edge.
  void clock(uint8_t d) {
    if (bytes >= 4 && head[0] == 0x32) { in = in << 4 | d; bits += 4; }
    else { in = in << 1 | (d & 1); ++bits; }
    if (bits < 8) return;
    bits = 0;
    const uint8_t v = (uint8_t)in;
    const long n = bytes++;
    if (n < 4) {
      head[n] = v;
      if (n == 3) open();
    } else if (head[0] == 0x32) {
      if (n & 1) put((uint16_t)in);
    } else {
      if (n - 4 < 4) args[n - 4] = v;
      argument((int)(n - 4));
    }
  }

  void open() {
    if ((head[0] != 0x02 && head[0] != 0x32) || head[1] || head[3]) ++unknown;
    const uint32_t now = millis();
    if (now - resetAt < 5) ++early;  // it is still reading its settings
    if (head[0] == 0x32) {
      if (head[2] != 0x2C) ++unknown;
      if (!writable) ++locked;
      if (!depth16) ++depth;
      ++windows;
      return;
    }
    switch (head[2]) {
      case 0x01: ++softResets; reset(); break;
      case 0x10: asleep = true; sleptAt = now; break;
      case 0x11:
        if (now - resetAt < 120 || (sleptAt && now - sleptAt < 120)) ++early;
        asleep = false;
        wokeAt = now;
        break;
      case 0x20: inverted = false; break;
      case 0x21: inverted = true; break;
      case 0x28: on = false; break;
      case 0x29:
        if (asleep || now - wokeAt < 60) ++early;
        for (int y = 0; y < H; ++y) for (int x = 0; x < W; ++x) noise += memory[y + OY][x + OX] == NOISE;
        on = true;
        break;
      case 0x2A: case 0x2B: case 0x36: case 0x3A: case 0x51: case 0x53: case 0xC4: break;
      default: ++unknown;
    }
  }

  void argument(int n) {
    const uint8_t cmd = head[2], v = args[0];
    if (cmd == 0x2A || cmd == 0x2B) {
      if (n != 3) return;
      int* w = window + (cmd == 0x2B ? 2 : 0);
      w[0] = args[0] << 8 | args[1];
      w[1] = args[2] << 8 | args[3];
      if ((w[0] & 1) || ((w[1] - w[0] + 1) & 1) || w[1] < w[0]) ++odd;
    }
    if (n) return;
    if (cmd == 0x36) madctl = v;
    if (cmd == 0x3A) depth16 = v == 0x55;
    if (cmd == 0x51) brightness = v;
    if (cmd == 0x53) control = v;
    if (cmd == 0xC4) writable = v & 0x80;
  }

  void put(uint16_t c) {
    const int w = window[1] - window[0] + 1;
    const int x = window[0] + (int)(pixel % w), y = window[2] + (int)(pixel / w);
    if (pixel++ >= room() || x < OX || x >= OX + W || y < OY || y >= OY + H) { ++past; return; }
    memory[y][x] = c;
    ++pixels;
  }
};
static Controller amoled;

static uint8_t level[256];
static void onWrite(uint8_t pin, uint8_t value, void*) {
  const uint8_t was = level[pin];
  level[pin] = value;
  if (pin == RST_ && value == LOW) { ++amoled.resets; amoled.reset(); }
  if (pin == RST_ && value == HIGH) amoled.resetAt = millis();
  if (pin == CS_ && value != was) amoled.select(value == LOW);
  if (level[CS_] != LOW) return;
  if (pin == SCK_ && value == HIGH && was == LOW) {
    amoled.clock((uint8_t)((level[D3_] ? 8 : 0) | (level[D2_] ? 4 : 0) | (level[D1_] ? 2 : 0) | (level[D0_] ? 1 : 0)));
  }
  if (pin >= D0_ && pin <= D2_ && level[SCK_] == HIGH && value != was) ++amoled.glitch;
}

// ---- the scene, and what it should look like --------------------------------
static int step = 0;
static void scene(TinyGFX& g) {
  static uint16_t bits[23 * 7];
  for (int i = 0; i < 23 * 7; ++i) bits[i] = (uint16_t)(i * 397 + 5);
  const int16_t w = g.width(), h = g.height();
  g.drawRect(0, 0, w, h, TFT_CYAN);
  g.drawPixel(3, 3, TFT_WHITE);
  g.fillRect(5, 5, 31, 9, (uint16_t)(0x1234 * (step + 1)));
  g.fillCircle((int16_t)(40 + step * 11), 60, 27, TFT_RED);
  g.drawLine(3, (int16_t)(h - 4), (int16_t)(w - 4), 19, TFT_GREEN);
  g.pushImage((int16_t)(w - 30), (int16_t)(h - 9), 23, 7, bits);
  g.pushImage(-4, 41, 23, 7, bits);
  g.setFont(&asciiFont);
  g.setTextSize(2);
  g.setTextColor(TFT_WHITE);
  char text[8];
  snprintf(text, sizeof(text), "%d", 1234 * (step + 1));
  g.drawString(text, 11, 81);
  g.setTextColor(TFT_YELLOW, TFT_BLUE);
  g.drawString("ABC", (int16_t)(w - 50), 31);
}

static uint16_t drawn[W * H];
static uint16_t want[H][W];

/// What should be on the glass from now on: the scene at rotation `rot`, inside
/// x0..x1, y0..y1 of the glass.
static void expect(uint8_t rot, int x0 = 0, int y0 = 0, int x1 = W - 1, int y1 = H - 1) {
  const int lw = (rot & 1) ? H : W, lh = (rot & 1) ? W : H;
  TinyGFXMemoryTarget mem(drawn, (int16_t)lw, (int16_t)lh);
  TinyGFX ref(mem);
  ref.begin();
  ref.fillScreen(TFT_BLACK);
  scene(ref);
  for (int y = 0; y < lh; ++y) for (int x = 0; x < lw; ++x) {
    int px = x, py = y;  // a quarter turn clockwise each time
    if (rot == 1) { px = W - 1 - y; py = x; }
    if (rot == 2) { px = W - 1 - x; py = H - 1 - y; }
    if (rot == 3) { px = y; py = H - 1 - x; }
    if (px >= x0 && px <= x1 && py >= y0 && py <= y1) want[py][px] = drawn[y * lw + x];
  }
}

static void report(const char* name, bool ok) {
  long wrong = 0;
  for (int y = 0; y < H; ++y) for (int x = 0; x < W; ++x) wrong += amoled.memory[y + OY][x + OX] != want[y][x];
  tgfxReport2(name, "ok", ok ? 1 : 0);
  tgfxReport2(name, "wrong", wrong);
  tgfxReport2(name, "pixels", amoled.pixels);
  tgfxReport2(name, "windows", amoled.windows);
  amoled.pixels = amoled.windows = 0;
}
static void shot(const char* name) {
  for (int y = 0; y < H; ++y) for (int x = 0; x < W; ++x) drawn[y * W + x] = amoled.memory[y + OY][x + OX];
  tgfxShot(name, drawn, W, H);
}

static uint16_t buffer[W * H + 1];
static TinyGFXBusSoftQSPI bus(SCK_, D0_, D1_, D2_, D3_, CS_);
static TinyGFXBusQSPI dma(SCK_, D0_, D1_, D2_, D3_, CS_);

static void wholeBuffer() {
  // Made without a buffer and given one later: a sketch may get it in setup(), from PSRAM.
  TinyGFXDriverCO5300 panel(bus, nullptr, W, H, RST_);
  TinyGFX lcd(panel);
  panel = TinyGFXDriverCO5300(bus, buffer, W, H, RST_);
  panel.setOffset(OX, OY);
  tgfxReport("begin", lcd.begin() ? 1 : 0);
  tgfxReport("begin_on", amoled.on && !amoled.asleep ? 1 : 0);
  tgfxReport("begin_resets", amoled.resets * 10 + amoled.softResets);
  tgfxReport("begin_madctl", amoled.madctl);
  tgfxReport("begin_brightness", amoled.brightness);
  tgfxReport("begin_control", amoled.control);
  report("black", true);

  report("nothing_new", panel.display());
  scene(lcd);
  bool ok = panel.display();
  expect(0);
  report("first", ok);
  shot("first");

  // Only what has been drawn since goes out, by pairs.
  lcd.drawPixel(71, 33, TFT_MAGENTA);
  ok = panel.display();
  want[33][71] = TFT_MAGENTA;
  report("pixel", ok);

  for (uint8_t rot = 0; rot < 4; ++rot) {
    lcd.setRotation(rot);
    step = rot;
    lcd.fillScreen(TFT_BLACK);
    scene(lcd);
    ok = panel.display();
    expect(rot);
    char name[8];
    snprintf(name, sizeof(name), "rot%d", rot);
    report(name, ok);
    if (rot == 1) shot(name);
  }
  lcd.setRotation(0);

  // A part, out of a buffer for the whole screen: what had been drawn elsewhere is still news.
  step = 1;
  ok = panel.render(lcd, scene);
  expect(0);
  report("render", ok);
  lcd.fillRect(100, 90, 10, 10, TFT_WHITE);
  step = 2;
  ok = panel.render(lcd, scene, 21, 33, 50, 41);
  expect(0, 20, 32, 71, 73);
  report("part", ok);
  ok = panel.display();
  for (int y = 90; y < 100; ++y) for (int x = 100; x < 110; ++x) want[y][x] = TFT_WHITE;
  report("after_part", ok);

  panel.setSleep(true);
  tgfxReport("sleep", amoled.asleep && !amoled.on ? 1 : 0);
  panel.setSleep(false);
  tgfxReport("awake", !amoled.asleep && amoled.on ? 1 : 0);
  panel.invertDisplay(true);
  tgfxReport("inverted", amoled.inverted ? 1 : 0);
  panel.setBrightness(200);
  tgfxReport("brightness", amoled.brightness);
}

/// With a buffer for the whole screen, a sketch may have everything shown as it is
/// drawn: TinyM5Board does it like this.
struct AtOnce : TinyGFXDriverCO5300 {
  using TinyGFXDriverCO5300::TinyGFXDriverCO5300;
  void endTransaction() override { display(); }
};
static void atOnce() {
  AtOnce panel(bus, buffer, W, H);
  TinyGFX lcd(panel);
  panel.setOffset(OX, OY);
  bool ok = lcd.begin();
  amoled.pixels = amoled.windows = 0;
  step = 0;
  scene(lcd);
  expect(0);
  report("at_once", ok);
  lcd.fillRect(31, 21, 8, 8, TFT_BLUE);
  for (int y = 21; y < 29; ++y) for (int x = 31; x < 39; ++x) want[y][x] = TFT_BLUE;
  report("at_once_part", true);
}

/// The same scene through a buffer of `rows` rows, at every rotation.
static void bands(const char* name, int rows, TinyGFXBus& through) {
  TinyGFXDriverCO5300 panel(through, buffer, W, H, -1, (int16_t)rows);
  TinyGFX lcd(panel);
  panel.setOffset(OX, OY);
  panel.setRgbOrder(true);
  buffer[W * rows] = 0xA5A5;
  bool ok = lcd.begin();
  amoled.pixels = amoled.windows = 0;
  char what[24];
  for (uint8_t rot = 0; rot < 4; ++rot) {
    lcd.setRotation(rot);
    step = rot;
    ok = panel.render(lcd, scene) && ok;
    expect(rot);
    snprintf(what, sizeof(what), "%s_%d", name, rot);
    report(what, ok);

    // Then a part of it, that starts and ends anywhere, with a new scene.
    step = rot + 1;
    ok = panel.render(lcd, [](TinyGFX& g) { scene(g); }, 17, 11, 51, 43);
    int x0 = 17, y0 = 11, x1 = 17 + 51 - 1, y1 = 11 + 43 - 1;
    if (rot == 1) { x0 = W - 1 - (11 + 43 - 1); y0 = 17; x1 = W - 1 - 11; y1 = 17 + 51 - 1; }
    if (rot == 2) { x0 = W - 1 - (17 + 51 - 1); y0 = H - 1 - (11 + 43 - 1); x1 = W - 1 - 17; y1 = H - 1 - 11; }
    if (rot == 3) { x0 = 11; y0 = H - 1 - (17 + 51 - 1); x1 = 11 + 43 - 1; y1 = H - 1 - 17; }
    expect(rot, x0 & ~1, y0 & ~1, x1 | 1, y1 | 1);
    snprintf(what, sizeof(what), "%s_part%d", name, rot);
    report(what, ok);
    if (rot == 1) shot(name);
  }
  lcd.setRotation(0);
  report("off_screen", panel.render(lcd, scene, W, 0, 10, 10) && panel.render(lcd, scene, -20, 5, 20, 5));
  ok = panel.render(lcd, scene, -10, -10, 25, 20);
  expect(0, 0, 0, 15, 9);
  report("corner", ok);
  tgfxReport2(name, "madctl", amoled.madctl);
  tgfxReport2(name, "display", panel.display() ? 1 : 0);  // refused: the buffer is only a band
  tgfxReport2(name, "past_buffer", buffer[W * rows] == 0xA5A5 ? 0 : 1);
}

/// One transfer made of colours and of pixels in turn, as a driver of one's own may
/// do: none of them may write over what the one before is still sending.
static void mixed(const char* name) {
  static uint16_t line[W * 2];
  dma.beginTransaction();
  const uint8_t x[4] = {0, OX, 0, OX + W - 1}, y[4] = {0, OY, 0, OY + 11};
  dma.writeCommand(0x2A);
  dma.writeData(x, 4);
  dma.writeCommand(0x2B);
  dma.writeData(y, 4);
  dma.writeCommand(0x2C);
  int row = 0;
  for (uint16_t n = 0; n < 3; ++n) {
    const uint16_t color = (uint16_t)(0x1357 * (n + 1));
    dma.writeColor(color, W * 2);
    for (int i = 0; i < W * 2; ++i) want[row + i / W][i % W] = color;
    row += 2;
    for (int i = 0; i < W * 2; ++i) want[row + i / W][i % W] = line[i] = (uint16_t)(i * 211 + n);
    dma.writePixels(line, 70);  // one transfer, then two: each of the two buffers is next in turn
    dma.writePixels(line + 70, W * 2 - 70);
    row += 2;
  }
  dma.endTransaction();
  report(name, true);
}

/// ESP-IDF may refuse the controller, or a device on it. Then nothing is sent, and the bus says so.
static void taken() {
  tgfxIdf.noDevice = true;
  dma.init();
  tgfxReport("idf_no_device", dma.ready() || tgfxIdf.started ? 1 : 0);  // the controller is given back
  tgfxIdf.noDevice = false;
  dma.init();
  tgfxReport("idf_ready", dma.ready() ? 1 : 0);

  TinyGFXBusQSPI second(1, 2, 3, 4, 5, 6);
  TinyGFXDriverCO5300 panel(second, buffer, W, H, -1, 16);
  TinyGFX lcd(panel);
  const long before = tgfxIdf.transfers;
  lcd.begin();
  panel.render(lcd, scene);
  tgfxReport("idf_taken", second.ready() || tgfxIdf.transfers != before ? 1 : 0);
}

static void badSetups() {
  TinyGFXDriverCO5300 none(bus, nullptr, W, H), wide(bus, buffer, W - 1, H), high(bus, buffer, W, H - 1),
      thin(bus, buffer, W, H, -1, 1), shifted(bus, buffer, W, H);
  shifted.setOffset(5, 0);
  tgfxReport("bad_setups", none.init() || wide.init() || high.init() || thin.init() || shifted.init() ? 1 : 0);
}
#endif

void setup() {
  Serial.begin(115200);
#if !TGFX_HOST_PROBE
  Serial.println("TEST skip qspi_co5300");
  Serial.println("TEST done");
#else
  tgfxTestBegin("qspi_co5300");
  HostArduino::setPinWriteHook(onWrite, nullptr);
  amoled.reset();
  wholeBuffer();
  atOnce();
  bands("band16", 16, bus);
  bands("band3", 3, bus);
  taken();
  bands("dma16", 16, dma);
  mixed("mixed_a");
  mixed("mixed_b");
  badSetups();
  tgfxReport("bad_odd", amoled.odd);
  tgfxReport("bad_past", amoled.past);
  tgfxReport("bad_half", amoled.half);
  tgfxReport("bad_locked", amoled.locked);
  tgfxReport("bad_depth", amoled.depth);
  tgfxReport("bad_early", amoled.early);
  tgfxReport("bad_noise", amoled.noise);
  tgfxReport("bad_unknown", amoled.unknown);
  tgfxReport("bad_glitch", amoled.glitch);
  tgfxReport("bad_short", amoled.tooShort);
  tgfxReport("bad_overwritten", tgfxIdf.overwritten);
  tgfxReport("bad_idf", tgfxIdf.broken);
  tgfxReport("idf_transfers", tgfxIdf.transfers);
  tgfxTestDone();
#endif
}
void loop() {}
