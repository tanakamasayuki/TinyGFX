// A monochrome OLED on I2C (SSD1306), end to end.
//
//   TinyGFX -> DriverSSD1306 -> the real TinyGFXBusI2C -> Wire
//           -> the host's Wire probe -> a model of an SSD1306 -> bitmap -> PPM
//
// The point is what differs from a colour panel on SPI:
//   - it owns a framebuffer (1bpp; RGB565 reduced to "lit unless zero")
//   - nothing is transferred until display() is called
//   - only the pages that changed go out
#include <TinyGFX.h>
#include <TinyGFX/BusI2C.h>
#include <TinyGFX/DriverSSD1306.h>
#include <tgfx_test.h>
#include <TinyGFX/FontCell.h>
#include <tgfx_digits.h>

static const TinyGFXFontRef digitsFont = {&tgfxDigits, &tinygfxFontCellOps};
#include <Wire.h>

static const int W = 128, H = 64;
static const uint8_t ADDR = 0x3C;

static uint8_t fb[W * H / 8];
static uint8_t fast[W * H / 8];
static uint8_t whole[W * H / 8];
static uint8_t bandBuf[W];  // one page
TinyGFXBusI2C bus(Wire, ADDR);
TinyGFXDriverSSD1306 panel(bus, fb, W, H);
TinyGFX lcd(panel);

// The same panel again, but told its buffer is a single page. Same bus, so the
// model on the other end sees both.
TinyGFXDriverSSD1306 bandPanel(bus, bandBuf, W, H, 1);
TinyGFX bandLcd(bandPanel);

// ---- a model of the receiver, kept on this side. The core knows no SSD1306 -
static uint8_t model[W * H / 8];
static uint16_t colStart = 0, colEnd = W - 1, pageStart = 0, pageEnd = 7;
static uint16_t curCol = 0, curPage = 0;
static uint8_t pendingCmd = 0, argIndex = 0, args[2] = {0, 0};
static uint32_t dataBytes = 0, txCount = 0, cmdBytes = 0;

// Pick out the two init commands that follow the panel height
// (0xA8 multiplex ratio, 0xDA COM pin config)
static uint8_t muxArg = 0xFF, comArg = 0xFF, prevCmd = 0;

static void feedCmd(uint8_t c) {
  if (prevCmd == 0xA8) muxArg = c;
  else if (prevCmd == 0xDA) comArg = c;
  prevCmd = c;
  if (pendingCmd != 0) {
    args[argIndex++] = c;
    if (argIndex == 2) {
      if (pendingCmd == 0x21) { colStart = args[0]; colEnd = args[1]; curCol = colStart; }
      else                    { pageStart = args[0]; pageEnd = args[1]; curPage = pageStart; }
      pendingCmd = 0;
      argIndex = 0;
    }
    return;
  }
  if (c == 0x21 || c == 0x22) { pendingCmd = c; argIndex = 0; }
}

static void putByte(uint8_t b) {
  if (curPage < (uint16_t)(H / 8) && curCol < (uint16_t)W) {
    model[(uint32_t)curPage * W + curCol] = b;
  }
  if (curCol >= colEnd) { curCol = colStart; ++curPage; }
  else { ++curCol; }
}

static uint8_t onWire(uint8_t addr, const uint8_t* d, size_t len, bool stop, void* user) {
  (void)stop; (void)user;
  if (addr != ADDR || len == 0) return 2;  // NACK on the address
  ++txCount;
  if (d[0] == 0x00) {
    for (size_t i = 1; i < len; ++i) feedCmd(d[i]);
    cmdBytes += (uint32_t)(len - 1);
  } else if (d[0] == 0x40) {
    for (size_t i = 1; i < len; ++i) { putByte(d[i]); ++dataBytes; }
  }
  return 0;
}

/// The scene both the whole-buffer and the banded runs draw.
static void monoScene(TinyGFX& g) {
  g.drawRect(0, 0, W, H, TFT_WHITE);
  g.fillRect(8, 8, 40, 16, TFT_WHITE);
  g.drawCircle(96, 32, 20, TFT_WHITE);
  g.fillTriangle(20, 60, 40, 34, 60, 60, TFT_WHITE);
  g.drawLine(0, 0, W - 1, H - 1, TFT_WHITE);
  g.setFont(&digitsFont);
  g.setTextColor(TFT_WHITE);
  g.drawString("12345", 70, 4);
}

/// One case of render(gfx, draw, first, count): returns how many bytes of the
/// model are wrong, and puts what was sent in *sent. Pages that end up past
/// the bottom are left out of the range, as render() does. `drawn` false: the
/// panel's buffer is not one page, so nothing may change at all.
static long rangeCase(TinyGFXDriverSSD1306& p, TinyGFX& g, int16_t first, int16_t count, bool drawn,
                      long* sent) {
  const uint8_t kText = 0xA5;
  for (int i = 0; i < W * H / 8; ++i) model[i] = kText;
  dataBytes = 0;
  const bool ok = p.render(g, [](TinyGFX& gg) { gg.fillScreen(TFT_WHITE); }, first, count);
  *sent = (long)dataBytes;
  long wrong = (ok == drawn) ? 0 : 100000;   // the return value says whether it ran
  for (int pg = 0; pg < H / 8; ++pg) {
    const uint8_t want = (drawn && pg >= first && pg < first + count) ? 0xFF : kText;
    for (int x = 0; x < W; ++x) {
      if (model[pg * W + x] != want) ++wrong;
    }
  }
  return wrong;
}

static uint16_t image[W * H];
static void shot(const char* name) {
  for (int y = 0; y < H; ++y) {
    for (int x = 0; x < W; ++x) {
      const uint8_t bits = model[(uint32_t)(y >> 3) * W + x];
      image[(uint32_t)y * W + x] = (bits >> (y & 7)) & 1 ? 0xFFFF : 0x0000;
    }
  }
  tgfxShot(name, image, W, H);
}

void setup() {
  Serial.begin(115200);
  tgfxTestBegin("i2c");
  Wire.setWriteHook(onWire, nullptr);

  Wire.begin();  // the sketch owns the bus; TinyGFX never begins it
  lcd.begin();
  tgfxReport("init_transactions", (long)txCount);
  tgfxReport("init_commands", (long)cmdBytes);

  // --- nothing moves until display() ----------------------------------------
  dataBytes = 0;
  lcd.fillScreen(TFT_WHITE);
  tgfxReport("bytes_before_display", (long)dataBytes);
  panel.display();
  tgfxReport("bytes_full", (long)dataBytes);
  shot("full");

  // --- change part of it, and only the changed page goes out ----------------
  panel.clearBuffer(false);
  panel.display();
  dataBytes = 0;
  lcd.fillRect(8, 8, 32, 8, TFT_WHITE);   // fits entirely in page 1
  panel.display();
  tgfxReport("bytes_one_page", (long)dataBytes);
  shot("onepage");

  // --- shapes and text ------------------------------------------------------
  panel.clearBuffer(false);
  panel.display();
  dataBytes = 0;
  lcd.drawRect(0, 0, W, H, TFT_WHITE);
  lcd.drawLine(0, 0, W - 1, H - 1, TFT_WHITE);
  lcd.fillCircle(96, 32, 12, TFT_WHITE);
  lcd.setFont(&digitsFont);
  lcd.setTextColor(TFT_WHITE);
  lcd.drawString("12345", 8, 24);
  panel.display();
  tgfxReport("bytes_scene", (long)dataBytes);
  tgfxReport("transactions_scene", (long)txCount);
  shot("scene");

  // --- rotating swaps width and height --------------------------------------
  lcd.setRotation(1);
  tgfxReport("rot1_w", (long)lcd.width());
  tgfxReport("rot1_h", (long)lcd.height());
  panel.clearBuffer(false);
  panel.display();
  dataBytes = 0;
  lcd.fillRect(0, 0, 8, 24, TFT_WHITE);   // the top left after rotating
  panel.display();
  shot("rot1");
  for (uint8_t rot = 2; rot < 4; ++rot) {
    lcd.setRotation(rot);
    panel.clearBuffer(false);
    lcd.fillRect(0, 0, 8, 24, TFT_WHITE);
    panel.display();
    shot(rot == 2 ? "rot2" : "rot3");
  }
  lcd.setRotation(0);

  // --- fillRect's fast path must match drawing pixel by pixel ---------------
  //
  // A monochrome panel packs 8 pixels into a byte, so a window of one solid
  // colour is painted a byte at a time. **Faster, and not one pixel different.**
  // Cases that cross a page boundary and cases that do not, with and without
  // rotation.
  {
    static const int16_t R[6][4] = {
        {0, 0, W, H},            // the whole screen
        {8, 8, 32, 8},           // exactly one page
        {3, 5, 17, 11},          // crosses a page boundary; odd width and height
        {0, 62, 5, 2},           // the edge of the last page
        {W - 3, 0, 3, 1},        // one row at the top right
        {60, 30, 1, 1},          // a single pixel
    };
    long diff = 0;
    for (uint8_t rot = 0; rot < 4; ++rot) {
      lcd.setRotation(rot);
      for (uint8_t i = 0; i < 6; ++i) {
        int16_t x = R[i][0], y = R[i][1], w = R[i][2], h = R[i][3];
        if (x + w > lcd.width() || y + h > lcd.height()) continue;
        panel.clearBuffer();
        lcd.fillRect(x, y, w, h, TFT_WHITE);
        for (int32_t k = 0; k < (int32_t)sizeof(fb); ++k) fast[k] = fb[k];
        panel.clearBuffer();
        lcd.startWrite();
        for (int16_t py = y; py < y + h; ++py) {
          for (int16_t px = x; px < x + w; ++px) lcd.drawPixel(px, py, TFT_WHITE);
        }
        lcd.endWrite();
        for (int32_t k = 0; k < (int32_t)sizeof(fb); ++k) {
          if (fast[k] != fb[k]) ++diff;
        }
      }
    }
    lcd.setRotation(0);
    panel.clearBuffer();
    tgfxReport("fillrect_fastpath_diff", diff);
  }

  // --- drawing in bands must give the same picture as a full buffer ---------
  //
  // A configuration with no framebuffer: 128 bytes, one page's worth. The scene
  // is redrawn per page and pushed each time. **An eighth of the RAM, at the
  // cost of sending every page every time.** Not one pixel may change.
  {
    lcd.setRotation(0);
    panel.clearBuffer();
    for (int i = 0; i < W * H / 8; ++i) model[i] = 0;
    dataBytes = 0;
    monoScene(lcd);
    panel.display();
    tgfxReport("bytes_whole_buffer", (long)dataBytes);
    for (int i = 0; i < W * H / 8; ++i) whole[i] = model[i];

    for (int i = 0; i < W * H / 8; ++i) model[i] = 0;
    dataBytes = 0;
    for (int16_t page = 0; page < H / 8; ++page) {
      bandPanel.setBandPage(page);
      bandPanel.clearBuffer();
      bandLcd.setClipRect(0, (int16_t)(page * 8), W, 8);
      monoScene(bandLcd);
      bandPanel.display();
    }
    bandLcd.resetClipRect();
    tgfxReport("bytes_banded", (long)dataBytes);

    long diff = 0;
    for (int i = 0; i < W * H / 8; ++i) {
      if (whole[i] != model[i]) ++diff;
    }
    tgfxReport("banded_diff", diff);
  }

  // --- render over a page range leaves the other pages alone ---------------
  //
  // Text from TinyGFXText lives on the panel, not in the buffer, so the pages
  // outside the range must not be sent at all. The model is filled with a
  // pattern first; everything in the range must come back lit, everything
  // outside must still hold the pattern. It needs a one-page buffer: with a
  // whole-screen buffer or a 2-page band it must draw and send nothing.
  {
    static uint8_t band2Buf[W * 2];
    TinyGFXDriverSSD1306 band2Panel(bus, band2Buf, W, H, 2);
    TinyGFX band2Lcd(band2Panel);
    band2Lcd.resetClipRect();   // what begin() would do, without sending the init again
    long sent = 0;
    tgfxReport("range_band1_wrong", rangeCase(bandPanel, bandLcd, 3, 5, true, &sent));
    tgfxReport("range_band1_bytes", sent);
    tgfxReport("range_whole_wrong", rangeCase(panel, lcd, 3, 5, false, &sent));
    tgfxReport("range_whole_bytes", sent);
    tgfxReport("range_band2_wrong", rangeCase(band2Panel, band2Lcd, 0, 3, false, &sent));
    tgfxReport("range_band2_bytes", sent);
    tgfxReport("range_clamped_wrong", rangeCase(bandPanel, bandLcd, 6, 5, true, &sent));
    tgfxReport("range_clamped_bytes", sent);
    tgfxReport("range_negative_wrong", rangeCase(bandPanel, bandLcd, -1, 3, true, &sent));
    tgfxReport("range_negative_bytes", sent);
  }

  // --- the multiplex ratio must follow the height ---------------------------
  //
  // **P1 of the 2026-08-29 design review.** The init sequence was hard-coded
  // for 128x64 while the constructor took any w / h. Sending a 64-row multiplex
  // ratio to a 128x32 squashes the picture into half the glass.
  //
  // The multiplex ratio is **derived** - height minus one on every module ever
  // measured - so a bare driver gets it right at any size. The COM pin layout
  // is not derivable and belongs to the panel, so it is checked in
  // tests/panels/ where a panel header can set it.
  {
    static uint8_t fb32[128 * 32 / 8];
    TinyGFXDriverSSD1306 p32(bus, fb32, 128, 32);
    TinyGFX g32(p32);
    muxArg = comArg = 0xFF;
    g32.begin();
    tgfxReport("mux32", (long)muxArg);
    tgfxReport("com32", (long)comArg);

    muxArg = comArg = 0xFF;
    TinyGFXDriverSSD1306 p64(bus, fb, 128, 64);
    TinyGFX g64(p64);
    g64.begin();
    tgfxReport("mux64", (long)muxArg);
    tgfxReport("com64", (long)comArg);
  }

  // --- every geometry on the bring-up list ----------------------------------
  //
  // **Panels on order, checked before they arrive.** What the driver has to get
  // right for an unfamiliar size is the page walk: 88 rows is 11 pages, 128 is
  // 16, and a full transfer has to be exactly w * h / 8 bytes with the
  // multiplex ratio following the height.
  //
  // The controllers differ (SSD1315, CH1115, SSD1312 are all SSD1306-family),
  // but the geometry does not care which one is on the other end - so this is
  // the half that can be settled on the host. **The COM pin layout and the
  // column offset cannot**, and wait for the glass.
  {
    static uint8_t geomBuf[128 * 128 / 8];   // the largest of them
    static const int16_t G[][2] = {
        { 96, 64},   // SSD1306 96x64  - a size the catalogue does not have yet
        { 48, 88},   // CH1115 48x88   - 11 pages, and taller than it is wide
        { 64, 128},  // SSD1312 64x128 - 16 pages
        { 72, 40},   // SSD1315 72x40  - same geometry as the SSD1306 preset
        { 64, 32},   // SSD1315 64x32
        {128, 64},   // SSD1315 128x64
    };
    long begins = 0;
    long muxWrong = 0;
    long bytesWrong = 0;
    long tried = 0;
    for (uint8_t i = 0; i < sizeof(G) / sizeof(G[0]); ++i) {
      const int16_t w = G[i][0];
      const int16_t h = G[i][1];
      TinyGFXDriverSSD1306 p(bus, geomBuf, w, h);
      TinyGFX g(p);
      muxArg = 0xFF;
      ++tried;
      if (!g.begin()) { ++begins; continue; }
      if (muxArg != (uint8_t)(h - 1)) ++muxWrong;
      p.clearBuffer(true);
      dataBytes = 0;
      p.display();
      if (dataBytes != (uint32_t)w * h / 8) ++bytesWrong;
    }
    tgfxReport("geom_count", tried);
    tgfxReport("geom_begin_failures", begins);
    tgfxReport("geom_mux_wrong", muxWrong);
    tgfxReport("geom_bytes_wrong", bytesWrong);
  }

  // --- an unusable configuration must make begin() return false -------------
  //
  // None of these are visible to the compiler: the buffer is a pointer the user
  // owns, and the dimensions are constructor arguments. **Better to fail than
  // to quietly draw a broken picture.**
  {
    TinyGFXDriverSSD1306 pnull(bus, nullptr, 128, 64);
    TinyGFX g(pnull);
    tgfxReport("begin_null_buffer", g.begin() ? 1 : 0);
  }
  {
    static uint8_t fb60[128 * 8];
    TinyGFXDriverSSD1306 podd(bus, fb60, 128, 60);  // not a multiple of 8
    TinyGFX g(podd);
    tgfxReport("begin_odd_height", g.begin() ? 1 : 0);
  }
  {
    static uint8_t fbz[128];
    TinyGFXDriverSSD1306 pzero(bus, fbz, 0, 64);
    TinyGFX g(pzero);
    tgfxReport("begin_zero_width", g.begin() ? 1 : 0);
  }
  {
    // A sound configuration must pass (so the three above cannot be passing
    // by always returning false)
    static uint8_t fbok[128 * 64 / 8];
    TinyGFXDriverSSD1306 pok(bus, fbok, 128, 64);
    TinyGFX g(pok);
    tgfxReport("begin_ok", g.begin() ? 1 : 0);
  }

  tgfxTestDone();
}
void loop() {}
