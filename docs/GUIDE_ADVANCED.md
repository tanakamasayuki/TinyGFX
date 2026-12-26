# Getting more out of TinyGFX

> 日本語: [GUIDE_ADVANCED.ja.md](GUIDE_ADVANCED.ja.md)

This picks up where [GUIDE_BEGINNER.md](GUIDE_BEGINNER.md) leaves off: removing flicker, trimming
RAM and flash, going faster, and writing your own bus or panel.

## 1. How it fits together

```
Sketch
  │
TinyGFX (drawing)  fillRect, drawString, etc. Just opens a pixel window and hands it on
  │
Target             Receives the window and the pixels (TinyGFXTarget)
  ├─ Panel         ST7789, SSD1306, etc. The actual display
  └─ Memory        A buffer in RAM (TinyGFXMemoryTarget)
  │
Bus                Carries the bytes (SPI, I2C)
```

- The drawing layer (`TinyGFX`) has no virtual functions. Drawing functions you never call are
  removed by the compiler.
- Panels and buses are small virtual interfaces. Swapping one doesn't change your drawing code.
- A RAM buffer can stand in for the panel, so band rendering and off-screen drawing use the same API.

Terms are collected in [GLOSSARY.md](GLOSSARY.md).

## 2. Who owns the bus

There are two kinds of bus, and **what you pass in** decides who owns it.

| | You pass | Initialised by | Pins TinyGFX drives |
| --- | --- | --- | --- |
| `TinyGFXBusSPI` / `TinyGFXBusAsyncSPI` / `TinyGFXBusI2C` | The core's `SPI` / `Wire` | **Your sketch** | DC and CS only |
| `TinyGFXBusSoftSPI` / `TinyGFXBusSoftI2C` / `TinyGFXBusDmaSPI` / `TinyGFXBusQSPI` / `TinyGFXBusSoftQSPI` | Pin numbers | TinyGFX | Every pin you passed |

`TinyGFXBusSPI` doesn't care whether the `SPIClass` you give it is real hardware. A `SPI` that the
core implements in software, or your own class derived from `SPIClass`, works the same way.

### Sharing SPI with an SD card or similar

On every transfer, `TinyGFXBusSPI` sets up its own settings (speed and mode) with
`SPI.beginTransaction()` / `endTransaction()` and toggles CS. That lets it take turns with other
libraries on the same `SPI`.

```cpp
TinyGFXBusSPI bus(SPI, /*dc*/ 2, /*cs*/ 15, /*freq*/ 40000000UL);

void setup() {
  SPI.begin(18, 19, 23);   // When choosing pins, e.g. on ESP32
  SD.begin(4);             // The SD card uses the same SPI
  lcd.begin();
}
```

The fourth argument is the SPI clock (default 24MHz). Lower it if long wires garble the picture.

### Notes on pin buses

- `TinyGFXBusQSPI` (ESP32, four data lines) is not software: it uses an SPI controller other than that of `SPI`. A C3 or a C6 has only one, so there it cannot be used together with `SPI`.
- `TinyGFXBusSoftI2C` needs external pull-ups (as I2C always does).
- Software buses are slower than hardware, but on some boards they are smaller. On AVR, for
  example, software I2C uses less flash and less RAM than `Wire` (because `Wire` carries send and
  receive buffers and interrupt handling).

## 3. Batching transfers

Each drawing function opens and closes a bus transaction on its own. If you make dozens of short
draws in a row, opening one transaction around them saves the repeated open/close and is faster.

```cpp
lcd.startWrite();
for (int i = 0; i < 100; ++i) lcd.drawPixel(i, i, TFT_WHITE);
lcd.endWrite();
```

These nest. If you call `startWrite()` twice, call `endWrite()` twice.

## 4. Removing flicker (band rendering)

TinyGFX has no full-screen buffer, so "clear, then draw" flickers because you see the gap in
between. A full-screen buffer for 240x240 is 115KB, which doesn't fit on a small MCU.

`TinyGFXTileCanvas` splits the screen into horizontal bands and, for each band, **draws into a small
RAM buffer the size of one band and then sends it in one go**. Only finished bands ever reach the
screen, so nothing flickers.

```cpp
#include <TinyGFX/TileCanvas.h>

static uint16_t band[240 * 2];   // width × rows pixels (here 2 rows = 960 bytes)
TinyGFXTileCanvas canvas(panel, band, sizeof(band) / sizeof(band[0]));

void setup() {
  canvas.begin();                      // instead of lcd.begin()
  canvas.setBackgroundColor(TFT_BLACK);
}

void loop() {
  canvas.render([&](TinyGFX& g) {      // called once per band
    g.fillCircle(x, y, 16, TFT_CYAN);  // coordinates are full-screen
  });
}
```

- Your drawing function is called once per band. Coordinates are full-screen;
  `TinyGFXTileCanvas` handles band position and clipping. Do heavy calculations outside `render`.
- Changing the number of rows per band doesn't change a single pixel of the result. Only speed and
  RAM change.
- You can pass your own `lcd`, so that direct drawing and bands share one font and color setting.

  ```cpp
  TinyGFX lcd(panel);                              // next to the canvas

  lcd.begin();                                     // no canvas.begin()
  canvas.render(lcd, drawMain);                    // all of it, in bands
  canvas.render(lcd, drawMain, 180, 6, 52, 16);    // a part of it (x, y, width, height)
  lcd.setTextColor(TFT_WHITE, TFT_BLACK);          // a value on a plain color: just write over it
  lcd.drawRightString("23.5", 232, 6);
  ```
- With several rows to a band, `TINYGFX_TILE_FAST_FILL` speeds up filling. It is 0 on AVR and the
  CH32V003 (about 200 B there) and 1 elsewhere.

| Rows (width 240) | RAM | Suits |
| --- | --- | --- |
| 1 | 480 B | CH32V003 (2KB RAM) |
| 4 | 1,920 B | Tight on an Uno (2KB RAM) |
| 16 | 7,680 B | ESP32 etc. Fewer transfers, faster |

- Each band is cleared to the `setBackgroundColor()` colour before drawing. If you don't want that,
  use `setAutoClear(false)`.
- Set fonts and colours on the `TinyGFX&` returned by `canvas.gfx()`. They persist across `render`
  calls.
- Change rotation with `canvas.setRotation(r)`.
- If the drawing is a function already, its name is enough: `canvas.render(drawMain)`
  (`void drawMain(TinyGFX& g)`). There is also a form that takes a value along:
  `canvas.render(fn, &ctx)` (`void fn(TinyGFX&, void*)`).

It costs about +1,050 bytes of flash, plus RAM for the band buffer.

### Which panel, which call

Write one `void draw(TinyGFX& g)`: what is in it is the same for every panel. Only the way to call it differs.

| Panel | Straight to it | All of it, in bands | A part, in bands | A buffer for the whole screen |
| --- | --- | --- | --- | --- |
| Color (ST7789 and so on) | `draw(lcd)` | `canvas.render(lcd, draw)` | `canvas.render(lcd, draw, x, y, w, h)` | — |
| SSD1306 / SH1106 | — | `panel.render(lcd, draw)` | `panel.render(lcd, draw, x, y, w, h)` | `draw(lcd); panel.display();` |
| CO5300 (AMOLED) | — | `panel.render(lcd, draw)` | `panel.render(lcd, draw, x, y, w, h)` | `draw(lcd); panel.display();` |
| IT8951 (e-paper) | — | `panel.render(lcd, draw)` / `renderFast` | `panel.render(lcd, draw, x, y, w, h)` / `renderFast` | `draw(lcd); panel.display();` / `displayFast()` |
| SSD1681 / SSD1677 / JD79653A (e-paper) | — | `panel.render(lcd, draw)` / `renderFast` | — | `draw(lcd); panel.display();` / `displayFast()` |

On e-paper `render()` and `display()` refresh all of it with a flash; `renderFast()` and `displayFast()` do it without.

## 5. Monochrome OLEDs with less RAM

An SSD1306 / SH1106 normally has a full-screen buffer (1,024 bytes for 128x64), and `display()`
sends **only the pages (8-row units) that changed**.

If RAM is short, you can draw with **a buffer of a few pages**. Redraw the whole scene for each page
and send one page at a time.

```cpp
static uint8_t band[128];   // 1 page = 128 wide × 8 rows
TinyGFXPanelSSD1306_128x64 panel(bus, band, /*bufferPages*/ 1);

void drawScene(TinyGFX& g) { /* draw in full-screen coordinates */ }

void loop() {
  panel.render(lcd, drawScene);   // calls drawScene once per band and sends each band
}
```

`render` repeats "clear the buffer, draw, send" for each band. The drawing function can be a lambda
too (`panel.render(lcd, [&](TinyGFX& g) { ... });`). Whatever falls outside the band is discarded by
the panel, so you keep drawing in full-screen coordinates. It also works with a full-screen buffer,
in which case it takes a single round.

The picture is the same either way. What differs is RAM and the amount transferred.

| | Full-screen buffer | One-page buffer |
| --- | --- | --- |
| RAM (CH32V003, with text) | 1,272 B (62%) | **376 B (18%)** |
| Transfer when redrawing everything | 1,024 B | 1,024 B |
| Transfer when changing part of the screen | **Only changed pages** (128 B for one page) | Always 1,024 B |

As a rule of thumb: use the full buffer when you update only part of the screen (like a clock), and
bands when you redraw everything each time or are short of RAM. At I2C 400kHz, 128 bytes take
about 3ms and 1,024 bytes about 23ms.

The SSD1306 / SH1106 panels also have these methods.

| | |
| --- | --- |
| `panel.setContrast(v)` | Brightness (0–255) |
| `panel.setSleep(true)` | Turn the display off (`false` to turn it back on) |
| `panel.invertDisplay(true)` | Invert black and white |
| `panel.clearBuffer()` | Clear the buffer (the screen doesn't change until `display()`) |
| `panel.pushVBitmap(x, y, w, h, data)` | Copy page-aligned, vertically packed 1bpp data straight in ([IMAGES.md](IMAGES.md)) |

### Text only with TinyGFXText

When all you show is a few lines of text, `TinyGFXText` needs no `TinyGFX` object, no buffer and no
font to prepare. It sends characters one at a time straight to an SSD1306 / SH1106 panel. It is a
deliberately limited entry point for small MCUs such as the CH32V003.

```cpp
#define TINYGFX_TEXT_SYMBOLS 1           // if you want the special symbols (0 B when not)
#include <TinyGFX.h>
#include <TinyGFX/BusI2C.h>
#include <TinyGFX/panels/SSD1306_128x64.h>
#include <TinyGFX/Text.h>

TinyGFXBusI2C bus(Wire, 0x3C);
TinyGFXText<TINYGFX_PANEL> text(bus);   // 25 characters x 8 rows on a 128x64

void setup() {
  Wire.begin();
  text.begin();                          // initialises the panel and clears it
  text.setCursor(0, 0);                  // column and row, in characters
  text.print("Temp 23.5" TGFX_SYM_DEG "C");
}
```

| | |
| --- | --- |
| Font | One built-in 5x8 font (from X11 misc-fixed, CC0): the 95 ASCII characters (letters, digits and punctuation) and 32 special symbols |
| Position | `setCursor(column, row)`. Columns are 5 pixels, rows 8 pixels (one panel page) |
| Drawing | Overwrites the background. `setInverted(true)` for dark-on-lit |
| Also | `clear()` / `clearLine(row)` / `clearTo(column)` / `clearToEndOfLine()` / `setFlip(true)` (upside down) / `setContrast(0-255)` |
| Not available | Shapes, images, other fonts, scaling, Japanese (UTF-8 is not decoded). For bigger characters, `TinyGFXText16` below |

`print` works like `Serial.print`. `'\n'` moves to the start of the next row, and a character that
would run off the right edge goes to the next row. Codes the font does not have draw nothing. On I2C,
the characters of one `print` are sent together.

When a number gets shorter, call `clearTo()` after printing it, with the column where the longest value
ends. It flickers less than clearing the whole row and writing it again.

```cpp
text.setCursor(5, 2);
text.print(value);         // 3 characters at most
text.clearTo(8);           // 5 + 3: clear what the old value left behind
```

When there is no telling how long the text can get, `clearToEndOfLine()` clears to the end of the row. That
also removes what stands to the right of the value, and sends more: as `100` becomes `99` in the example,
`clearTo(8)` sends 5 bytes and `clearToEndOfLine()` 93.

**ASCII punctuation** (`!` `.` `:` `-` `%` and so on) is part of the ASCII range, so you just write it.

**Special symbols** (°, →, ✓, a battery and so on - things ASCII does not have) are an extra block at
0x80-0x9F with `TGFX_SYM_*` names. Without `TINYGFX_TEXT_SYMBOLS` set to 1, using one stops the build
with a message that names the line to add: `TGFX_SYM_DEG is a special symbol: add #define
TINYGFX_TEXT_SYMBOLS 1 before including TinyGFX/Text.h or Text16.h`. The names are string literals, so keep
them **separate from the surrounding text**, as in `"23" TGFX_SYM_DEG "C"` (written together as
`"\x80C"`, it would be read as the single code 0x80C).

| Name | Special symbol | Name | Special symbol |
| --- | --- | --- | --- |
| `DEG` | ° | `UP` / `DOWN` / `LEFT` / `RIGHT` | ↑ ↓ ← → |
| `PLUSMINUS` | ± | `TRI_UP` / `TRI_DOWN` / `TRI_LEFT` / `TRI_RIGHT` | ▲ ▼ ◀ ▶ |
| `MICRO` / `OHM` | µ Ω | `BULLET` / `CHECK` | ● ✓ |
| `SQUARED` / `CUBED` | ² ³ | `BLOCK` / `SHADE` | █ ▒ |
| `TIMES` / `DIVIDE` | × ÷ | `NOTE` | ♪ |
| `LE` / `GE` / `NE` | ≤ ≥ ≠ | `BATTERY_EMPTY` / `_HALF` / `_FULL` | battery (empty, half, full) |
| `SQRT` / `INFINITY` / `MIDDOT` | √ ∞ · | `SIGNAL_LOW` / `SIGNAL_FULL` | signal (one bar, three bars) |

**To compile in only the characters you use**, set the ASCII range before the include. Characters
outside it are dropped, data and all. There is one range, so choose its ends to take in the punctuation
you use too.

```cpp
#define TINYGFX_TEXT_FIRST '+'   // default ' ' (0x20)
#define TINYGFX_TEXT_LAST  ':'   // default '~' (0x7E)
// -> + , - . / 0-9 : - 16 characters (80 B), just right for numbers
```

**A space always draws, whatever the range.** When the range leaves out 0x20, a space still fills five
columns with the background and moves on.

Size (CH32V003, added on top of a sketch that only sends something over `Wire`. The core links only what is used, so a sketch
that only calls `Wire.begin()` has none of the sending and receiving; hence a sketch that actually sends):

| | Flash | RAM |
| --- | ---: | ---: |
| `TinyGFXText` (all of ASCII) | about +1.5 KB | +40 B |
| The same screen with `TinyGFX` and a one-page band | about +3.2 KB | +224 B |

The font data is 475 B for all of ASCII, 55 B for digits and `:` only, and the special symbols add 160 B.

### Big text with TinyGFXText16

`TinyGFXText16` (`TinyGFX/Text16.h`) is `TinyGFXText` at twice the height. It has a 7x14 font (from X11
misc-fixed, CC0) built in, in a 7x16 cell: 18 characters x 4 lines on a 128x64. The height is fixed at
16, which keeps it smaller than something that handles any height. It is used just like
`TinyGFXText`; only the include and the class name differ.

**Rows are counted in 8 pixels, as in `TinyGFXText`.** A line takes two of them: `setCursor(0, 2)`
draws on rows 2 and 3. Because the two count the same way, they can share a panel, with small units or
labels next to big digits.

```cpp
#define TINYGFX_TEXT16_FIRST '-'   // big characters: - . / 0-9 : only
#define TINYGFX_TEXT16_LAST  ':'
#define TINYGFX_TEXT_SYMBOLS 1     // the special symbols, for both fonts
#include <TinyGFX.h>
#include <TinyGFX/BusI2C.h>
#include <TinyGFX/panels/SSD1306_128x64.h>
#include <TinyGFX/Text.h>
#include <TinyGFX/Text16.h>

TinyGFXBusI2C bus(Wire, 0x3C);
TinyGFXText<TINYGFX_PANEL> small(bus);
TinyGFXText16<TINYGFX_PANEL> big(bus);

void setup() {
  Wire.begin();
  small.begin();                              // only one of the two initialises
  small.setCursor(0, 0);
  small.print("Temperature");
  big.setCursor(0, 2);                        // rows 2 and 3
  big.print("23.5");
  small.setCursorPixel(big.getCursorX(), 3);  // right after the digits, lower half
  small.print(TGFX_SYM_DEG "C");
}
```

- Call `begin()` on one of them only. The other works without it.
- Call `setFlip(true)` on **both**. Either one turns the panel, but each keeps its own idea of where the glass is.
- The range is `TINYGFX_TEXT16_FIRST` / `TINYGFX_TEXT16_LAST`, set apart from `TinyGFXText`'s: all of ASCII small and digits only big, for example.
- The special symbols have the same codes (0x80-0x9F) and the same `TGFX_SYM_*` names, and the one `TINYGFX_TEXT_SYMBOLS` puts them in both fonts.
- Each character is positioned twice, once per row, so the same text takes more bus traffic than with `TinyGFXText`.

Size (CH32V003, added on top of a sketch that only sends something over `Wire`; RAM +40 B, or +56 B for the two mixed):

| | Flash |
| --- | ---: |
| `TinyGFXText16` (all of ASCII) | about +2.4 KB |
| `TinyGFXText16` (`'0'`-`':'` only) | about +1.2 KB |
| `TinyGFXText` (all of ASCII and the special symbols) mixed with `TinyGFXText16` (`'-'`-`':'`) | about +2.8 KB |

The font data is 1330 B for all of ASCII, 196 B for `'-'`-`':'`, and the special symbols add 448 B.

### Text and drawing on one screen (text above, a graph below)

Text can go through `TinyGFXText` and a graph through ordinary `TinyGFX`. They split the screen **by page (8-pixel row), top and bottom**.
The panel is written a page at a time, full width, so text and shapes cannot share a page (narrowing the drawing with `setClipRect`
does not help: the whole page is overwritten when it is sent).

Draw the graph with `render` and **a range of pages**. It draws and sends those pages one at a time and sends nothing outside them,
so the text rows stay. **Give it a one-page buffer (128 B)**, whatever the range.

```cpp
static const int16_t GRAPH_PAGE = 3;    // pages 3-7 the graph, rows 0-2 text
static const int16_t GRAPH_PAGES = 5;
static uint8_t band[128];               // one page

TINYGFX_PANEL panel(bus, band, /*bufferPages*/ 1);
TinyGFX lcd(panel);
TinyGFXText<TINYGFX_PANEL> text(bus);

void drawGraph(TinyGFX& g) {
  g.drawLine(0, 63, 127, 24, TFT_WHITE);   // whole-screen coordinates
}

// setup()
lcd.begin();                     // initialise once; do not call text.begin()
text.clear();                    // clears the whole screen

// redrawing the graph: only pages 3-7 are sent
panel.render(lcd, [](TinyGFX& g) { drawGraph(g); }, GRAPH_PAGE, GRAPH_PAGES);
```

- Do not use `panel.render(lcd, draw)` without a range: it walks every page of the screen and clears the text rows too.
- **One-page band only.** With any other buffer it draws nothing and returns `false`. A whole-screen buffer has no need of a range:
  draw on the graph's pages only and call `display()`, and only the pages that changed are sent.
- Wrapping the function in a lambda is smaller than passing its name (about 70 B on a CH32V003).
- Keep rotation 0. For upside down use `text.setFlip(true)` (the panel turns it, so it applies to both).
- The whole sketch: [OledTextGraph](../examples/OledTextGraph).

## 6. Drawing off screen

`TinyGFXMemoryTarget` makes a RAM buffer look like a panel. Create a `TinyGFX` on it and you can
draw with the usual API, then paste the result onto the screen with `pushImage` (in place of
sprites).

```cpp
#include <TinyGFX/MemoryTarget.h>

static uint16_t sprBuf[16 * 16];            // 512 bytes
TinyGFXMemoryTarget sprTarget(sprBuf, 16, 16);
TinyGFX spr(sprTarget);

void setup() {
  // ...
  spr.begin();
  sprTarget.fillBuffer(TFT_BLACK);
  spr.fillCircle(8, 8, 6, TFT_RED);

  lcd.pushImage(10, 10, 16, 16, sprBuf);             // paste as is
  lcd.pushImage(40, 10, 16, 16, sprBuf, TFT_BLACK);  // paste with black as transparent
}
```

At 2 bytes per pixel, 32x32 is 2KB. On an MCU with 2KB of RAM, 16x16 is about the limit. To stop
whole-screen flicker, band rendering (§4) needs less RAM.

`sprTarget.readPixel(x, y)` reads back a pixel you drew.

## 7. Trimming flash

**APIs you don't call aren't linked in.** The first step is simply not calling functions you don't
need. The cost of each API is listed in [API.md](API.md). Worth remembering:

- `drawRoundRect` (outline) is larger than `fillRoundRect` (filled): 868 B vs 612 B.
- Drawing even one character costs about 1KB. Further text functions add very little after that.
- `print(float)` costs about +0.8KB on top of text (`print(long)` about +0.45KB). It is smaller to
  keep a decimal as an integer a hundred times its size, and to draw `v / 100` and `v % 100`.
- Indexing the image list (`images_file_refs[n]`) with a runtime variable pulls in every image
  ([IMAGES.md](IMAGES.md)).

### Compile-time settings

`#define` these at the top of your sketch (before `#include <TinyGFX.h>`), or pass `-D` as a build
option. If you define nothing, the defaults apply.

| Macro | Default | When changed | Saving on CH32V003 |
| --- | --- | --- | ---: |
| `TINYGFX_FONT_UTF8` | 1 | 0: strings are read as one byte per character (Latin-1) | −176 B (−328 B if you also use `TinyGFXPrint`) |
| `TINYGFX_FONT_BG` | 1 | 0: the background in `setTextColor(fg, bg)` has no effect | −112 B |
| `TINYGFX_FONT_SCALE` | 1 | 0: `setTextSize(2)` and above have no effect | −144 B |
| `TINYGFX_FONT_CHAIN` | 1 | 0: only the first font in a chain is searched | 0 B |
| `TINYGFX_FONT_SPARSE` | 1 | 0: fonts with gaps in their characters (sparse index) can't be drawn | Depends on font |
| `TINYGFX_FONT_RECORDS` | 1 | 0: variable-width fonts can't be drawn | Depends on font |
| `TINYGFX_MONO_FAST_FILL` | 1 | 0: fills on an SSD1306 / SH1106 go pixel by pixel | −192 B |
| `TINYGFX_MONO_BUFFER_PAGES` | not set | The same number as the `bufferPages` given to an SSD1306 / SH1106 (0 for the whole screen). Leaves out the code for other sizes. `begin()` returns `false` when the two differ | −80 to −128 B |
| `TINYGFX_TILE_FAST_FILL` | 0 on AVR and the CH32V003, 1 elsewhere | 1: faster fills in a band | about +200 B |
| `TINYGFX_TEXT_WRAP` | 0 | 1: enables `TinyGFXPrint::setTextWrap()` | +160 B |
| `TINYGFX_FILL_CHUNK` | 0 | n: `BusSPI` fills use bulk writes (§8) | Speed only |

Only set `TINYGFX_FONT_SPARSE` or `TINYGFX_FONT_RECORDS` to 0 when you know none of your fonts
need them. The `Format :` line in a font header says `fixed` / `variable` (width) and
`contiguous` / `sparse`. If they don't match, the wrong characters are drawn.

The Arduino IDE makes build options awkward to pass, so when you use `#define`, put it
**before the TinyGFX headers**. With arduino-cli you can pass
`--build-property "compiler.cpp.extra_flags=-DTINYGFX_FONT_BG=0"`.

## 8. Going faster

TinyGFX uses only the standard Arduino API (`digitalWrite` and `SPI.transfer`), so by itself it isn't as fast
as libraries that use DMA. Measured on an M5Stack (ESP32, SPI 24MHz):

| | |
| --- | --- |
| `fillScreen` (320x240) | 178 ms |
| `fillRect` 100x100 | 23 ms |
| `fillCircle` radius 100 | 89 ms |
| `drawString` 10 characters (2×) | 3 ms |
| One full screen with band rendering | 194 ms |

It suits gauges, clocks and settings screens, where you redraw only what changed.

Ways to speed things up, easiest first:

1. **Raise the SPI clock.** `TinyGFXBusSPI bus(SPI, dc, cs, 40000000UL);`
2. **Batch with `startWrite()` / `endWrite()`** (§3).
3. **Use more rows per band** (§4).
4. **Two buffers and DMA.** `TinyGFXDmaCanvas` draws the next band while the last is sent. For a CH32
   (the core of ch32-riscv-ug) and the ESP32 ([API](API.md#tinygfxdmacanvas-tinygfxdmacanvash)).
5. **Set `TINYGFX_FILL_CHUNK`** (not on an ESP32). Fills become bulk writes with `SPI.transfer(buf, len)`. The value
   is the number of pixels kept on the stack, using `value × 2` bytes of RAM. Around 8–16 suits a
   CH32V003. It has no effect if the core doesn't implement bulk writes efficiently.
   An ESP32 sends 64 bytes at a time without it.
6. **Write your own bus** (§9).

The table above was measured with 1.0.0. Since then an ESP32 sends 64 bytes at a time, and columns or rows that
the panel was told last are not sent again; DC and CS are written through their registers. What that gains has not been measured on hardware yet.

## 9. Writing your own bus

Derive from `TinyGFXBus` to use DMA or anything else without touching the library.

```cpp
class MyDmaBus : public TinyGFXBus {
 public:
  void init() override { /* set up pins and peripherals */ }
  void beginTransaction() override { /* pull CS low */ }
  void endTransaction() override { /* pull CS high */ }
  void writeCommand(uint8_t c) override { /* DC low, 1 byte */ }
  void writeData(const uint8_t* d, size_t n) override { /* DC high, n bytes */ }
  // For speed, these two. Fills, images and text all end up here
  void writeColor(uint16_t color, uint32_t count) override { /* the same colour count times */ }
  void writePixels(const uint16_t* data, uint32_t count) override { /* a run of pixels */ }
};

MyDmaBus bus;
TinyGFXPanelST7789_240x240 panel(bus, /*rst*/ 2);
TinyGFX lcd(panel);
```

- Colours arrive as RGB565 `uint16_t`. Send them to the panel high byte first.
- If you don't implement `writeColor` and `writePixels`, nothing gets sent.

To check your bus, compare it against `TinyGFXBusCapture` in `TinyGFX/BusCapture.h`. That bus
rebuilds an image from the commands and data sent through it, so if you draw the same picture with
both and compare pixels, you can find differences without hardware.

## 10. Panels not in the catalogue

### Supplying your own values

If a catalogue panel's picture is just offset, methods can fix it ([PANEL_TUNING.md](PANEL_TUNING.md)).

For a size that isn't in the catalogue, use the driver class directly and pass the size and offset.

```cpp
#include <TinyGFX/DriverST7789.h>

TinyGFXDriverST7789 panel(bus, /*w*/ 240, /*h*/ 284, /*rst*/ 2);

void setup() {
  panel.setGramSize(240, 320);   // size of the controller's memory
  panel.setOffset(0, 18);        // where the glass sits in that memory (at rotation 0)
  lcd.begin();
}
```

The driver classes are `TinyGFXDriverST7789` / `TinyGFXDriverST7735` / `TinyGFXDriverST7796` /
`TinyGFXDriverILI9341` / `TinyGFXDriverILI9342` / `TinyGFXDriverILI9342E` / `TinyGFXDriverGC9A01` /
`TinyGFXDriverJD9853` / `TinyGFXDriverSSD1306` / `TinyGFXDriverSH1106`.
Offsets for rotations 1–3 are calculated automatically from the memory size and offset.

A colour controller that has to be sent registers of its own first needs a small class over
`TinyGFXDriverDcs`. `init()` is in two halves, and the table goes between them:

```cpp
class MyPanel : public TinyGFXDriverDcs {
 public:
  MyPanel(TinyGFXBus& bus, int16_t rst)
      : TinyGFXDriverDcs(bus, 240, 240, rst, /*bgr*/ true, /*invert*/ true) {}
  bool init() override {
    static const uint8_t kInit[] TINYGFX_FONT_PROGMEM = {
      0xB2, 1, 0x38,          // command, number of arguments, arguments
      0xC0, 2, 0x22, 0xA2,
    };
    startInit();                        // reset
    sendTable(kInit, sizeof(kInit));
    finishInit();                       // wake up, 16-bit colour, rotation 0, display on
    return true;
  }
};
```

Leave out of the table what the two halves send: `0x01`, `0x11`, `0x13`, `0x20` / `0x21`, `0x29`,
`0x36` and `0x3A`. `DriverGC9A01.h` is a complete example.

Once you have values that work, add one line to the panel catalogue and from then on a single
include is enough ([DEVELOPMENT.md](DEVELOPMENT.md#4-adding-a-panel)).

### Two panels with the same controller

Including two panel headers for the same driver is a compile error (to prevent the second from being
silently ignored and drawn with the first one's values).

- **Two of the same panel**: one header, two instances.
- **Same controller, different sizes**: use the driver class directly and pass each its own size and
  offset.
- **Different controllers** (a TFT and an OLED, say): include each panel header.

### Monochrome OLED initialisation

The values sent when initialising an SSD1306 / SH1106 can be changed with `#define` **before the
panel header**. The defaults are the datasheet reset values.

| Macro (for SH1106, replace `SSD1306` with `SH1106`) | Default | Meaning |
| --- | --- | --- |
| `TINYGFX_SSD1306_COM_PINS` | `0x12` (or the panel's own value if it has one) | COM line layout. Wrong values give stripes on every other line |
| `TINYGFX_SSD1306_PRECHARGE` | `0x22` | Pre-charge period |
| `TINYGFX_SSD1306_VCOMH` | `0x20` | VCOMH voltage |
| `TINYGFX_SSD1306_CONTRAST` | `0xCF` | Brightness at startup |
| `TINYGFX_SSD1306_CLOCKDIV` | `0x80` | Display clock |

## 11. Reading panel state

On colour panels (DCS type) with MISO connected, you can read the controller ID and pixels. This is
for checking things; it is slow (about 150µs per pixel), so don't use it for normal drawing.

```cpp
uint8_t id[3];
panel.readId(id);                       // e.g. 00 93 41 on the ILI9341 family
uint16_t px[4];
panel.readPixels(0, 0, 4, 1, px);       // the top-left 4 pixels
```

On boards like the M5Stack that send and receive on a single data line, tell `TinyGFXBusSPI` which
pins to read with: `bus.setReadPins(/*sck*/ 18, /*sda*/ 23);`

On an ESP32 whose `SPI.begin()` was given pins, pass MISO as well (-1 when there is none). Reading
stops SPI for a moment, and without it SPI starts again on the board's default pins, so nothing drawn
after the first read reaches the panel:

```cpp
SPI.begin(/*sck*/ 6, /*miso*/ -1, /*mosi*/ 5, /*ss*/ -1);
bus.setReadPins(/*sck*/ 6, /*sda*/ 5, /*miso*/ -1);
```

An SSD1306 / SH1106 on I2C is write-only and can't be read.

## 12. Text handling

- Strings are read as UTF-8. The Arduino IDE saves sketches as UTF-8, so you can write `"25°C"` or
  Japanese directly.
- Characters above U+FFFF (emoji, etc.) can't be drawn. Their 4 bytes are still skipped correctly,
  so the characters after them aren't thrown off.
- For a character the font doesn't have, U+FFFD (�) is drawn if the font has it; otherwise nothing
  is drawn.
- When you calculate wrapping or partial widths yourself, step through one character at a time with
  `TinyGFX::nextCode(p)`. It reads text the same way `drawString` does.

```cpp
const char* p = text;
while (*p) {
  uint16_t cp = TinyGFX::nextCode(p);   // advances p by one character
  // ...
}
```

## 13. When colour names clash with other libraries

`TFT_RED` and friends have the same names as in TFT_eSPI and LovyanGFX. Each is wrapped in its own
`#ifndef`, so whichever library defines it first wins. To be sure of TinyGFX's value, use spellings
like `TINYGFX_RED` (all 16 colours have one).
