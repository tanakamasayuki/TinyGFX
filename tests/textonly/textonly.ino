// TinyGFXText: text only, no buffer, on an SH1106 and an SSD1306.
//
//   TinyGFXText -> the real TinyGFXBusI2C -> Wire -> the host's Wire probe
//               -> a model of the controller's memory
//
// The expected bytes are built here straight from the font table, so what is
// checked is the positioning: where each character lands, the column offset,
// wrapping, inversion, the symbol block, and that consecutive characters do not
// re-send the position.
#define TINYGFX_TEXT_SYMBOLS 1
#include <TinyGFX.h>
#include <TinyGFX/BusI2C.h>
#include <TinyGFX/panels/SH1106_128x64.h>
#include <TinyGFX/panels/SSD1306_128x64.h>
#include <TinyGFX/Text.h>
#include <tgfx_test.h>
#include <Wire.h>

static const int W = 128, PAGES = 8, RAM_W = 132;
static const uint8_t ADDR = 0x3C;

TinyGFXBusI2C bus(Wire, ADDR);
TinyGFXText<TinyGFXPanelSH1106_128x64> sh(bus);
TinyGFXText<TinyGFXPanelSSD1306_128x64> ssd(bus);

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

// ---- the expectation, from the font table ----------------------------------
static uint8_t expect[RAM_W * PAGES];

static const uint8_t* glyphOf(uint8_t c) {
  if (c >= 0x20 && c <= 0x7E) return &tinygfxTextFont5x8[(c - 0x20) * 5];
  if (c >= 0x80 && c <= 0x9F) return &tinygfxTextFont5x8[(0x7F - 0x20 + (c - 0x80)) * 5];
  return nullptr;
}

/// Put `s` into `expect` at pixel column x (glass), page row, from RAM column off.
static void expectAt(const char* s, int x, int row, int off, uint8_t inv = 0) {
  for (; *s; ++s) {
    const uint8_t* g = glyphOf((uint8_t)*s);
    if (g == nullptr) continue;
    for (int i = 0; i < 5; ++i) expect[row * RAM_W + off + x + i] = (uint8_t)(g[i] ^ inv);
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
  tgfxTestBegin("textonly");
  Wire.setWriteHook(onWire, nullptr);
  Wire.begin();

  // --- begin() clears every page of the glass -------------------------------
  reset(true);
  for (int i = 0; i < RAM_W * PAGES; ++i) model[i] = 0xAA;
  sh.begin();
  long notCleared = 0;
  for (int p = 0; p < PAGES; ++p) for (int x = 0; x < W; ++x) if (model[p * RAM_W + 2 + x] != 0) ++notCleared;
  tgfxReport("begin_not_cleared", notCleared);
  tgfxReport("begin_bytes", (long)dataBytes);

  // --- one run of text: right place, one position command -------------------
  reset(true);
  sh.setCursor(0, 0);
  sh.print("Hello");
  expectAt("Hello", 0, 0, 2);
  tgfxReport("sh_hello_diff", diff());
  tgfxReport("sh_hello_lit", lit());
  tgfxReport("sh_hello_bytes", (long)dataBytes);
  tgfxReport("sh_hello_positions", (long)posCmds);
  // One print() is one run: its 25 bytes share transmissions, `chunk` at a time
  tgfxReport("sh_hello_data_tx", (long)dataTx);
  tgfxReport("i2c_chunk", (long)TINYGFX_I2C_CHUNK);

  // --- the same on an SSD1306: no column offset -----------------------------
  reset(false);
  ssd.setCursor(0, 0);
  ssd.print("Hello");
  expectAt("Hello", 0, 0, 0);
  tgfxReport("ssd_hello_diff", diff());
  tgfxReport("ssd_hello_positions", (long)posCmds);

  // --- setCursor is in characters and rows; '\n' starts the next row --------
  reset(true);
  sh.setCursor(3, 2);
  sh.print("ab\ncd");
  expectAt("ab", 15, 2, 2);
  expectAt("cd", 0, 3, 2);
  tgfxReport("cursor_diff", diff());

  // --- a character that does not fit goes to the next row -------------------
  reset(true);
  sh.setCursor(0, 4);
  sh.print("ABCDEFGHIJKLMNOPQRSTUVWXYZ");   // 26 characters, 25 fit
  expectAt("ABCDEFGHIJKLMNOPQRSTUVWXY", 0, 4, 2);
  expectAt("Z", 0, 5, 2);
  tgfxReport("wrap_diff", diff());

  // --- past the last row, nothing is drawn ----------------------------------
  reset(true);
  sh.setCursor(0, 8);
  sh.print("X");
  tgfxReport("offscreen_bytes", (long)dataBytes);

  // --- inverted ---------------------------------------------------------------
  reset(true);
  sh.setInverted(true);
  sh.setCursor(0, 1);
  sh.print("Hi");
  sh.setInverted(false);
  expectAt("Hi", 0, 1, 2, 0xFF);
  tgfxReport("invert_diff", diff());

  // --- symbols, and codes the font does not have ----------------------------
  reset(true);
  sh.setCursor(0, 6);
  sh.print("23" TGFX_SYM_DEG "C" TGFX_SYM_SIGNAL_FULL);
  expectAt("23\x80" "C\x9F", 0, 6, 2);
  tgfxReport("symbol_diff", diff());
  reset(true);
  sh.setCursor(0, 7);
  sh.write((uint8_t)0x7F);
  sh.write((uint8_t)0xA0);
  sh.write((uint8_t)0xFF);
  tgfxReport("unknown_bytes", (long)dataBytes);

  // --- clearToEndOfLine: a shorter number leaves nothing behind -------------
  reset(true);
  sh.setCursor(0, 1);
  sh.print("12345");
  sh.setCursor(0, 1);
  sh.print("9");
  sh.clearToEndOfLine();
  sh.print("8");                      // the cursor did not move: right after "9"
  expectAt("98", 0, 1, 2);
  tgfxReport("eol_diff", diff());

  // Inverted, the cleared part is lit: a highlighted row to the edge
  reset(true);
  sh.setInverted(true);
  sh.setCursor(0, 2);
  sh.print("A");
  sh.clearToEndOfLine();
  sh.setInverted(false);
  expectAt("A", 0, 2, 2, 0xFF);
  for (int x = 5; x < W; ++x) expect[2 * RAM_W + 2 + x] = 0xFF;
  tgfxReport("eol_invert_diff", diff());

  // --- clearTo: only up to a column, and what is beyond it stays ------------
  reset(true);
  sh.setCursor(2, 1);
  sh.print("123 C");
  sh.setCursor(2, 1);
  sh.print("9");
  dataBytes = 0;
  sh.clearTo(5);
  tgfxReport("to_bytes", (long)dataBytes);
  sh.clearTo(3);                      // the cursor is there already
  sh.clearTo(1);                      // and past this one
  tgfxReport("to_nothing_bytes", (long)dataBytes);
  sh.print("8");                      // the cursor did not move
  expectAt("98  C", 10, 1, 2);
  tgfxReport("to_diff", diff());
  reset(true);
  sh.setCursor(24, 1);
  sh.clearTo(200);                    // stops at the edge of the glass
  tgfxReport("to_edge_bytes", (long)dataBytes);

  // --- clearLine ----------------------------------------------------------------
  reset(true);
  for (int i = 0; i < RAM_W * PAGES; ++i) model[i] = 0xFF;
  sh.clearLine(3);
  long line3 = 0, others = 0;
  for (int x = 0; x < W; ++x) line3 += model[3 * RAM_W + 2 + x] != 0;
  for (int p = 0; p < PAGES; ++p) if (p != 3) for (int x = 0; x < W; ++x) others += model[p * RAM_W + 2 + x] != 0xFF;
  tgfxReport("clearline_left", line3);
  tgfxReport("clearline_others_touched", others);

  // --- flipped: the panel turns the picture, the glass is at the other end --
  reset(true);
  sh.setFlip(true);
  tgfxReport("flip_remap", (long)lastRemap);
  tgfxReport("flip_scan", (long)lastScan);
  reset(true);
  sh.setCursor(0, 0);
  sh.print("A");
  expectAt("A", 0, 0, RAM_W - W - 2);
  tgfxReport("flip_diff", diff());
  sh.setFlip(false);
  tgfxReport("unflip_remap", (long)lastRemap);

  tgfxTestDone();
}

void loop() {}
