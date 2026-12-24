// TinyGFXText16: big text only, no buffer, on an SH1106 and an SSD1306.
//
//   TinyGFXText16 -> the real TinyGFXBusI2C -> Wire -> the host's Wire probe
//                 -> a model of the controller's memory
//
// The expected bytes are built here straight from the font table: a glyph is
// two pages of seven columns, the top one first. What is checked is that both
// pages land where they should, wrapping and the bottom edge count two rows,
// and that a TinyGFXText on the same panel agrees on where the rows are.
#define TINYGFX_TEXT_SYMBOLS 1
#include <TinyGFX.h>
#include <TinyGFX/BusI2C.h>
#include <TinyGFX/panels/SH1106_128x64.h>
#include <TinyGFX/panels/SSD1306_128x64.h>
#include <TinyGFX/Text.h>
#include <TinyGFX/Text16.h>
#include <tgfx_test.h>
#include <Wire.h>

static const int W = 128, PAGES = 8, RAM_W = 132;
static const uint8_t ADDR = 0x3C;

TinyGFXBusI2C bus(Wire, ADDR);
TinyGFXText16<TinyGFXPanelSH1106_128x64> sh(bus);
TinyGFXText16<TinyGFXPanelSSD1306_128x64> ssd(bus);
TinyGFXText<TinyGFXPanelSH1106_128x64> small(bus);   // shares the panel

// ---- a model of the receiver: SH1106 page addressing or SSD1306 windows ----
static uint8_t model[RAM_W * PAGES];
static uint16_t curCol = 0, curPage = 0, colStart = 0, colEnd = W - 1;
static uint8_t pendingCmd = 0, argIndex = 0, args[2] = {0, 0};
static bool sh1106Mode = true;
static uint32_t dataBytes = 0, posCmds = 0, dataTx = 0;
static uint8_t lastRemap = 0, lastScan = 0;

static void feedCmd(uint8_t c) {
  if (c == 0xA0 || c == 0xA1) lastRemap = c;
  if (c == 0xC0 || c == 0xC8) lastScan = c;
  if (sh1106Mode) {
    if ((c & 0xF0) == 0xB0) { curPage = (uint16_t)(c & 0x0F); ++posCmds; }
    else if ((c & 0xF0) == 0x00) curCol = (uint16_t)((curCol & 0xF0) | (c & 0x0F));
    else if ((c & 0xF0) == 0x10) curCol = (uint16_t)((curCol & 0x0F) | ((c & 0x0F) << 4));
    return;
  }
  if (pendingCmd != 0) {
    args[argIndex++] = c;
    if (argIndex == 2) {
      if (pendingCmd == 0x21) { colStart = args[0]; colEnd = args[1]; curCol = colStart; ++posCmds; }
      else                    { curPage = args[0]; }
      pendingCmd = 0;
      argIndex = 0;
    }
    return;
  }
  if (c == 0x21 || c == 0x22) { pendingCmd = c; argIndex = 0; }
}

static void putByte(uint8_t b) {
  const uint16_t ramW = sh1106Mode ? (uint16_t)RAM_W : (uint16_t)W;
  if (curPage < (uint16_t)PAGES && curCol < ramW) model[(uint32_t)curPage * RAM_W + curCol] = b;
  if (sh1106Mode) {
    curCol = (uint16_t)((curCol + 1) % ramW);
  } else {
    if (curCol >= colEnd) { curCol = colStart; ++curPage; }
    else { ++curCol; }
  }
}

static uint8_t onWire(uint8_t addr, const uint8_t* d, size_t len, bool stop, void* user) {
  (void)stop; (void)user;
  if (addr != ADDR || len == 0) return 2;
  if (d[0] == 0x00)      { for (size_t i = 1; i < len; ++i) feedCmd(d[i]); }
  else if (d[0] == 0x40) { ++dataTx; for (size_t i = 1; i < len; ++i) { putByte(d[i]); ++dataBytes; } }
  return 0;
}

// ---- the expectation, from the font tables ----------------------------------
static uint8_t expect[RAM_W * PAGES];

static const uint8_t* glyph16(uint8_t c) {
  if (c >= 0x20 && c <= 0x7E) return &tinygfxTextFont7x14[(c - 0x20) * 14];
  if (c >= 0x80 && c <= 0x9F) return &tinygfxTextFont7x14[(0x7F - 0x20 + (c - 0x80)) * 14];
  return nullptr;
}

/// Put `s` into `expect` at pixel column x (glass), top page row, from RAM column off.
static void expectAt(const char* s, int x, int row, int off, uint8_t inv = 0) {
  for (; *s; ++s) {
    const uint8_t* g = glyph16((uint8_t)*s);
    if (g == nullptr) continue;
    for (int p = 0; p < 2; ++p)
      for (int i = 0; i < 7; ++i) expect[(row + p) * RAM_W + off + x + i] = (uint8_t)(g[p * 7 + i] ^ inv);
    x += 7;
  }
}

/// The same for the 5x8 font of TinyGFXText.
static void expectSmall(const char* s, int x, int row, int off) {
  for (; *s; ++s) {
    uint8_t c = (uint8_t)*s;
    const uint8_t* g = c >= 0x80 ? &tinygfxTextFont5x8[(0x7F - 0x20 + (c - 0x80)) * 5]
                                 : &tinygfxTextFont5x8[(c - 0x20) * 5];
    for (int i = 0; i < 5; ++i) expect[row * RAM_W + off + x + i] = g[i];
    x += 5;
  }
}

static void reset(bool sh) {
  sh1106Mode = sh;
  for (int i = 0; i < RAM_W * PAGES; ++i) { model[i] = 0; expect[i] = 0; }
  dataBytes = 0;
  posCmds = 0;
  dataTx = 0;
}

static long diff() {
  long n = 0;
  for (int i = 0; i < RAM_W * PAGES; ++i) if (model[i] != expect[i]) ++n;
  return n;
}

static long lit() {
  long n = 0;
  for (int i = 0; i < RAM_W * PAGES; ++i) for (int b = 0; b < 8; ++b) n += (model[i] >> b) & 1;
  return n;
}

void setup() {
  Serial.begin(115200);
  tgfxTestBegin("textonly16");
  Wire.setWriteHook(onWire, nullptr);
  Wire.begin();

  tgfxReport("columns", (long)TinyGFXText16<TinyGFXPanelSH1106_128x64>::kColumns);

  // --- begin() clears every page of the glass -------------------------------
  reset(true);
  for (int i = 0; i < RAM_W * PAGES; ++i) model[i] = 0xAA;
  sh.begin();
  long notCleared = 0;
  for (int p = 0; p < PAGES; ++p) for (int x = 0; x < W; ++x) if (model[p * RAM_W + 2 + x] != 0) ++notCleared;
  tgfxReport("begin_not_cleared", notCleared);

  // --- one run of text: both pages of every character, in place -------------
  reset(true);
  sh.setCursor(0, 0);
  sh.print("Hello");
  expectAt("Hello", 0, 0, 2);
  tgfxReport("sh_hello_diff", diff());
  tgfxReport("sh_hello_lit", lit());
  tgfxReport("sh_hello_bytes", (long)dataBytes);
  tgfxReport("sh_hello_positions", (long)posCmds);

  reset(false);
  ssd.setCursor(0, 0);
  ssd.print("Hello");
  expectAt("Hello", 0, 0, 0);
  tgfxReport("ssd_hello_diff", diff());

  // --- setCursor: characters of 7, rows of 8; '\n' goes down two rows -------
  reset(true);
  sh.setCursor(3, 2);
  sh.print("ab\ncd");
  expectAt("ab", 21, 2, 2);
  expectAt("cd", 0, 4, 2);
  tgfxReport("cursor_diff", diff());

  // An odd row is allowed: the line sits between the usual ones
  reset(true);
  sh.setCursor(0, 1);
  sh.print("Q");
  expectAt("Q", 0, 1, 2);
  tgfxReport("oddrow_diff", diff());

  // --- a character that does not fit goes to the next line ------------------
  reset(true);
  sh.setCursor(0, 2);
  sh.print("ABCDEFGHIJKLMNOPQRS");   // 19 characters, 18 fit
  expectAt("ABCDEFGHIJKLMNOPQR", 0, 2, 2);
  expectAt("S", 0, 4, 2);
  tgfxReport("wrap_diff", diff());

  // --- a line whose bottom half would be off the glass is not drawn ---------
  reset(true);
  sh.setCursor(0, 7);
  sh.print("X");
  tgfxReport("offscreen_bytes", (long)dataBytes);
  reset(true);
  sh.setCursor(0, 6);
  sh.print("Y");
  expectAt("Y", 0, 6, 2);
  tgfxReport("lastline_diff", diff());

  // --- inverted ---------------------------------------------------------------
  reset(true);
  sh.setInverted(true);
  sh.setCursor(0, 4);
  sh.print("Hi");
  sh.setInverted(false);
  expectAt("Hi", 0, 4, 2, 0xFF);
  tgfxReport("invert_diff", diff());

  // --- symbols, and codes the font does not have ----------------------------
  reset(true);
  sh.setCursor(0, 0);
  sh.print("23" TGFX_SYM_DEG "C" TGFX_SYM_SIGNAL_FULL);
  expectAt("23\x80" "C\x9F", 0, 0, 2);
  tgfxReport("symbol_diff", diff());
  reset(true);
  sh.setCursor(0, 0);
  sh.write((uint8_t)0x7F);
  sh.write((uint8_t)0xA0);
  tgfxReport("unknown_bytes", (long)dataBytes);

  // --- clearToEndOfLine clears both rows of the line ------------------------
  reset(true);
  sh.setCursor(0, 2);
  sh.print("12345");
  sh.setCursor(0, 2);
  sh.print("9");
  sh.clearToEndOfLine();
  sh.print("8");
  expectAt("98", 0, 2, 2);
  tgfxReport("eol_diff", diff());

  // --- clearTo: both rows, up to a column of 7 ------------------------------
  reset(true);
  sh.setCursor(1, 2);
  sh.print("123 C");
  sh.setCursor(1, 2);
  sh.print("9");
  sh.clearTo(4);
  sh.print("8");
  expectAt("98  C", 7, 2, 2);
  tgfxReport("to_diff", diff());

  reset(true);
  for (int i = 0; i < RAM_W * PAGES; ++i) model[i] = 0xFF;
  sh.clearLine(2);
  long cleared = 0, others = 0;
  for (int p = 2; p <= 3; ++p) for (int x = 0; x < W; ++x) cleared += model[p * RAM_W + 2 + x] != 0;
  for (int p = 0; p < PAGES; ++p) if (p != 2 && p != 3) for (int x = 0; x < W; ++x) others += model[p * RAM_W + 2 + x] != 0xFF;
  tgfxReport("clearline_left", cleared);
  tgfxReport("clearline_others_touched", others);

  // --- with a TinyGFXText on the same panel: the rows agree -----------------
  reset(true);
  small.setCursor(0, 0);
  small.print("Temp");
  sh.setCursor(0, 2);
  sh.print("23.5");
  small.setCursorPixel(sh.getCursorX(), 3);   // on the bottom half of the big line
  small.print("\x80" "C");
  expectSmall("Temp", 0, 0, 2);
  expectAt("23.5", 0, 2, 2);
  expectSmall("\x80" "C", 28, 3, 2);
  tgfxReport("mix_diff", diff());
  tgfxReport("mix_cursor_x", (long)sh.getCursorX());

  // --- flipped ----------------------------------------------------------------
  reset(true);
  sh.setFlip(true);
  reset(true);
  sh.setCursor(0, 0);
  sh.print("A");
  expectAt("A", 0, 0, RAM_W - W - 2);
  tgfxReport("flip_diff", diff());
  sh.setFlip(false);

  tgfxTestDone();
}

void loop() {}
