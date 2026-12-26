# API reference

> 日本語: [API.ja.md](API.ja.md)

TinyGFX's public API, and how much flash each part adds when you use it (its price tag).
For how to use it, see [GUIDE_BEGINNER.md](GUIDE_BEGINNER.md) and [GUIDE_ADVANCED.md](GUIDE_ADVANCED.md).

## Price tags

**An API you don't call adds not a single byte.** The library is header-only and the drawing
class has no virtual functions, so the compiler removes every function you never call.

Figures are the increase on CH32V003 (`-Os`) over a sketch that already has the bus, the panel
and `fillRect` (2,228 B).

| API | Added (B) | |
| --- | ---: | --- |
| `setRotation` | 32 | Only changes panel settings |
| `setClipRect` / `resetClipRect` | 80 | |
| `drawPixel` | 96 | A 1x1 `fillRect` |
| `drawFastHLine` / `drawFastVLine` | 96 | |
| `fillScreen` / `clear` | 112 | Alias of `fillRect` |
| `drawRect` | 112 | |
| `drawLine` | 192 | |
| `drawBitmap` (1bpp) | 256 | |
| `pushImage` | 280 | |
| `fillCircle` | 288 | |
| `drawCircle` | 288 | |
| `fillTriangle` | 288 | |
| `fillRoundRect` | 320 | |
| `drawRoundRect` | 368 | Larger than the filled version because it draws the four corners separately |
| `drawTriangle` | 496 | |
| `pushImage` (with transparent color) | 504 | |
| Text (`drawChar` / `drawString` / `textWidth`) | 992–1,472 | Includes 176 B for UTF-8 decoding |
| `print(long)` of `TinyGFXPrint` | +448 | On top of text |
| `print(float)` | +784 | On top of text. See below |

**The numbers don't add up.** Everything is built on `fillRect` and they share code with each
other. Using both `drawCircle` and `fillCircle` costs less than 288 + 288, and `drawString`
costs only 256 B more than `drawChar`.

**`print(float)` costs +784 B on top of text** (`print(long)` costs +448 B). To show decimals,
converting to an integer and drawing `v / 100` and `v % 100` is smaller.

Size with everything (increase over an empty sketch, CH32V003):

| What you use | Flash | RAM |
| --- | ---: | ---: |
| Bus + panel + `fillScreen` | +1,432 | +52 |
| + rectangles, pixels, horizontal/vertical lines | +1,576 | +52 |
| + all shapes | +3,256 | +56 |
| + text | +4,504 | +80 |
| + `pushImage` | +5,136 | +80 |
| + tiled drawing (240 wide × 1 row) | +6,192 | +632 |
| Text + `print` (no decimals) | +5,080 | +96 |
| Text + `print` (with decimals) | +5,512 | +96 |

## Conventions

### Return value of `begin()`

```cpp
bool begin();
```

The return value tells you **whether the configuration is usable**, not whether a panel is
connected (SPI panels don't respond, so there is no way to check).

It returns `false` only for mistakes the compiler can't catch: a `nullptr` frame buffer, a height
that is not a multiple of 8 (SSD1306 / SH1106), or a zero dimension. In that case nothing is sent.
The exception is e-paper with an IT8951, whose controller does answer: when it doesn't, that is `false` too.

### Coordinates may be off-screen

Every drawing API clips whatever falls outside the screen or the clip rectangle. Negative
coordinates, the extremes of `int16_t` and huge widths are all accepted.

```cpp
lcd.fillRect(-100, -100, 32767, 32767, TFT_RED);   // only the on-screen part is filled
```

If nothing is left after clipping, nothing is sent.

### The bus and buffers belong to the sketch

- TinyGFX calls neither `SPI.begin()` nor `Wire.begin()`. It doesn't choose pins either.
- For a panel that is drawn into a buffer (SSD1306 / SH1106, e-paper, AMOLED), the sketch allocates it and passes it in.
- TinyGFX never allocates memory dynamically.

## Drawing (`TinyGFX`)

### Basics

| | |
| --- | --- |
| `TinyGFX(TinyGFXTarget& panel)` | |
| `bool begin()` | See above |
| `int16_t width()` / `height()` | Size after rotation |
| `void setRotation(uint8_t r)` / `uint8_t getRotation()` | 0–3. Each step turns the picture 90 degrees clockwise. 1 and 3 swap width and height |
| `void startWrite()` / `endWrite()` | Groups bus transfers. Can be nested (a counter is kept) |
| `static constexpr uint16_t color565(r, g, b)` | Makes RGB565 from 0–255 RGB. Computed at compile time |

### Colors

| Spelling | Example | |
| --- | --- | --- |
| `TFT_*` | `TFT_RED` | Same names as TFT_eSPI / LovyanGFX. If a library has already defined them, its values are used |
| `TINYGFX_*` | `TINYGFX_RED` | Always TinyGFX's values |

16 colors: `BLACK` `NAVY` `DARKGREEN` `MAROON` `PURPLE` `OLIVE` `DARKGREY` `BLUE` `GREEN` `CYAN`
`RED` `MAGENTA` `YELLOW` `WHITE` `ORANGE` `PINK`. All are macros, so they cost 0 bytes.

On an SSD1306 / SH1106, 0 is off and anything else is on. On e-paper, how bright a color is decides between black, white and the greys.

### Shapes

The color is always the last argument (`uint16_t`, RGB565). Coordinates are `int16_t`.

| | |
| --- | --- |
| `drawPixel(x, y, c)` | |
| `fillRect(x, y, w, h, c)` | Most other shapes go through this |
| `fillScreen(c)` / `clear(c = 0)` | Fills the whole screen |
| `drawFastHLine(x, y, w, c)` / `drawFastVLine(x, y, h, c)` | |
| `drawRect(x, y, w, h, c)` | |
| `drawLine(x0, y0, x1, y1, c)` | |
| `drawCircle(cx, cy, r, c)` / `fillCircle(cx, cy, r, c)` | |
| `drawRoundRect(x, y, w, h, r, c)` / `fillRoundRect(x, y, w, h, r, c)` | `r` is the corner radius |
| `drawTriangle(x0, y0, x1, y1, x2, y2, c)` / `fillTriangle(...)` | |

### Clipping

| | |
| --- | --- |
| `setClipRect(x, y, w, h)` | Nothing is drawn outside this rectangle |
| `resetClipRect()` / `clearClipRect()` | Removes it (the two are the same) |
| `clipX0()` / `clipY0()` / `clipX1()` / `clipY1()` | Current clip rectangle (both ends inclusive). For writing your own decoder |
| `writeFillRect(x, y, w, h, c)` | `fillRect` without opening a transaction. Use it inside `startWrite()` / `endWrite()` (for font and image decoders) |

### Text

Include a font decoder header (`TinyGFX/FontCell.h` or `TinyGFX/FontU8g2.h`).
For making fonts, see [FONTS.md](FONTS.md).

| | |
| --- | --- |
| `setFont(const TinyGFXFontRef*)` / `getFont()` | No text is drawn until you call `setFont` |
| `int16_t drawString(const char* s, x, y)` | Returns the drawn width |
| `drawCenterString(s, cx, y)` | Centers on `cx` (+116 B; 0 if not called) |
| `drawRightString(s, rx, y)` | Aligns the right edge to `rx` (+232 B for both) |
| `drawString(s, x, y, w)` / `drawCenterString(s, cx, y, w)` / `drawRightString(s, rx, y, w)` | Draws in a place `w` wide: what the text does not cover is filled with the text background. For writing over a value that changes (0 if not called). Without a background color nothing is filled; text longer than `w` is not cut |
| `int16_t drawChar(uint16_t cp, x, y)` | Takes a character code (Unicode code point) |
| `int16_t textWidth(const char* s)` | Width when drawn |
| `static uint16_t nextCode(const char*& p)` | Reads one UTF-8 character and advances `p` |
| `setTextColor(fg)` / `setTextColor(fg, bg)` | With two arguments, the text background is filled too |
| `setTextSize(uint8_t)` / `getTextSize()` | Integer scaling |
| `setCursor(x, y)` / `getCursorX()` / `getCursorY()` | Where `TinyGFXPrint` writes |
| `fontHeight()` | Line height (including the `setTextSize` scale) |
| `getTextLineHeight()` | Line height (unscaled) |
| `getTextAscent()` | From the top of the line to the baseline (unscaled) |
| `getTextColor()` / `getTextBgColor()` / `hasTextBg()` | Current text colors. For writing your own decoder |

- `y` is the **top of the line**, not the baseline.
- Strings are read as UTF-8. Characters above U+FFFF can't be drawn (the 4 bytes are skipped and
  treated as U+FFFD). Malformed sequences are also treated as U+FFFD, and reading never goes past
  the terminator.
- Characters missing from the font are drawn as U+FFFD (�). If the font has no U+FFFD, nothing is drawn.

If you don't include `TinyGFX/FontCell.h`, `tinygfxFontCellOps` is undefined and the build fails.
The similarly named `TinyGFX/CellFont.h` (types only) and `TinyGFX/Font.h` (`TinyGFXFontRef` and
so on) are pulled in automatically by `TinyGFX.h`. Both cost 0 bytes.

### Images

| | |
| --- | --- |
| `pushImage(x, y, w, h, const uint16_t* data)` | RGB565, row by row. On AVR, RAM arrays only |
| `pushImage(x, y, w, h, data, uint16_t transparent)` | Pixels of that color are skipped |
| `drawBitmap(x, y, const uint8_t* bits, w, h, color)` | 1bpp. 1 bits are drawn in `color`. Put it in PROGMEM |
| `drawImage(const TinyGFXImageRef* img, x, y)` | Images made with the converter. Needs `TinyGFX/Image.h` |
| `tinygfx_swapBytes565(uint16_t* data, uint32_t count)` | Swaps the byte order of RGB565 in place (+32 B) |

See [IMAGES.md](IMAGES.md) for details.

### Writing straight to a window

| | |
| --- | --- |
| `setAddrWindow(x, y, w, h)` | Sets the rectangle to write to |
| `writeColor(uint16_t c, uint32_t count)` | `count` pixels of the same color |
| `writePixels(const uint16_t* data, uint32_t count)` | A run of pixels |

**No clipping is applied.** You must make sure the area fits on the screen yourself.
Wrap these calls in `startWrite()` / `endWrite()`.

## Extensions

### `TinyGFXPrint` (`TinyGFX/Print.h`)

`TinyGFX` plus Arduino's `Print`. Create it instead of `TinyGFX`.

```cpp
TinyGFXPrint lcd(panel);
lcd.setCursor(0, 0);
lcd.println("value:");
lcd.println(123);
```

| | |
| --- | --- |
| `print` / `println` | Same as Arduino's `Print`. `'\n'` moves to the left edge (the `setCursor` x) of the next line |
| `setTextSize(float)` | Rounded to an integer scale |
| `setTextWrap(bool)` / `getTextWrap()` | Only with `TINYGFX_TEXT_WRAP=1`. Wraps at the right edge (+160 B) |

`printf` works if the board core's `Print` has it.

### `TinyGFXTileCanvas` (`TinyGFX/TileCanvas.h`)

Draws and sends one band at a time, to avoid flicker (+944 B, plus RAM for the band).

| | |
| --- | --- |
| `TinyGFXTileCanvas(TinyGFXTarget& panel, uint16_t* buffer, uint32_t bufferPixels)` | The buffer holds width × rows pixels |
| `setBuffer(uint16_t* buffer, uint32_t bufferPixels)` | Gives it the buffer later, for memory that is taken in `setup()`, such as the PSRAM of an ESP32. With `nullptr`, `render()` draws nothing and returns `false` |
| `bool begin()` / `setRotation(r)` | Panel initialization and rotation go through here too |
| `TinyGFX& gfx()` | Set fonts and colors here. They persist across `render` calls |
| `render(callable)` | Calls anything callable as `void(TinyGFX&)` (a lambda, etc.) once per band |
| `render(void (*fn)(TinyGFX&, void*), void* ctx = nullptr)` | Function-pointer version |
| `render(callable, x, y, w, h)` | Draws and sends that part only. The narrower it is, the more rows the same buffer holds |
| `render(lcd, callable)` / `render(lcd, callable, x, y, w, h)` | Draws into the bands with your own `lcd` (`TinyGFX`, `TinyGFXPrint`), sharing its font and colors with direct drawing. Start the panel with `lcd.begin()`; `canvas.begin()` is not needed |
| `setBackgroundColor(c)` / `setAutoClear(bool)` | Color to clear each band with before drawing / whether to clear |
| `int16_t tileRows()` | Rows per band. 0 if the buffer can't hold one row |

### `TinyGFXDmaCanvas` (`TinyGFX/DmaCanvas.h`)

Bands with two buffers: the next band is drawn into one while DMA sends the other. `render()` and the rest are as in `TinyGFXTileCanvas`.

```cpp
#include <TinyGFX/BusAsyncSPI.h>     // CH32 (the core of ch32-riscv-ug)
#include <TinyGFX/DmaCanvas.h>
TinyGFXBusAsyncSPI bus(SPI, /*dc*/ 3, /*cs*/ 4);
TinyGFXPanelST7789_240x240 panel(bus, /*rst*/ 2);
uint16_t buffer[240 * 1 * 2];        // two bands of one row: 960 bytes
TinyGFXDmaCanvas canvas(panel, bus, buffer, 240 * 1 * 2);
```

- `bufferPixels` is both of them together. The same RAM holds half as many rows as with `TinyGFXTileCanvas`
- On an ESP32 the bus is `TinyGFXBusDmaSPI bus(/*sck*/ 18, /*mosi*/ 23, /*dc*/ 27, /*cs*/ 14);`
- With one band for the whole screen there is nothing to draw while it is sent, and the second buffer is wasted
- With `setAutoClear(false)` the drawing function has to fill all of a band: it begins with what was left of another one
- The buffer goes in ordinary RAM. The PSRAM of an ESP32 works, but is copied first, which is no faster

### `TinyGFXText<Panel>` (`TinyGFX/Text.h`)

A `Print` that sends text alone, with no buffer, to a monochrome OLED (SSD1306 / SH1106). It does
not use `TinyGFX`. See [GUIDE_ADVANCED.md](GUIDE_ADVANCED.md#text-only-with-tinygfxtext).

| | |
| --- | --- |
| `TinyGFXText<Panel>(TinyGFXBus& bus)` | The panel is given as a type (`TinyGFXText<TINYGFX_PANEL>` and so on) |
| `begin()` | Initialises the panel and clears it. With two on one panel, call it on one only |
| `clear()` / `clearLine(uint8_t row)` | Clears everything / one row. The cursor goes to its start |
| `clearTo(uint8_t col)` | Clears from the cursor up to column `col`, not included. Sends only that much, and what is further right stays |
| `clearToEndOfLine()` | Clears from the cursor to the end of the row. The cursor stays. Fills lit while inverted |
| `setCursor(uint8_t col, uint8_t row)` | Column (5 px) and row (8 px), in characters |
| `setCursorPixel(uint8_t x, uint8_t row)` | Column in pixels, row (8 px) |
| `getCursorX()` / `getCursorY()` | The pixel column and the row of the next character |
| `setInverted(bool)` | Dark-on-lit text |
| `setFlip(bool)` | Upside down (the panel turns it). Clears the screen |
| `setContrast(uint8_t)` | Brightness |
| `print` / `println` / `write` | Arduino's `Print`. `'\n'` goes to the next row, `'\r'` to the start of the row |
| `kColumns` / `kRows` | Characters across and rows down |

| Macro | Default | |
| --- | --- | --- |
| `TINYGFX_TEXT_FIRST` / `TINYGFX_TEXT_LAST` | `0x20` / `0x7E` | The ASCII range compiled in (letters, digits, punctuation). A space draws even outside it |
| `TINYGFX_TEXT_SYMBOLS` | 0 | 1 compiles in the 32 special symbols (0x80-0x9F, `TGFX_SYM_*`). Shared with `TinyGFXText16` |

### `TinyGFXText16<Panel>` (`TinyGFX/Text16.h`)

`TinyGFXText` at twice the height: a 7x14 font built in, in a 7x16 cell; 18 characters x 4 lines on a
128x64. The members are those of `TinyGFXText`; only the following differ.
See [GUIDE_ADVANCED.md](GUIDE_ADVANCED.md#big-text-with-tinygfxtext16).

| | |
| --- | --- |
| `setCursor(uint8_t col, uint8_t row)` | Columns of 7 px. Rows of 8 px, as in `TinyGFXText`; a line takes two |
| `clearLine(row)` / `clearTo(col)` / `clearToEndOfLine()` | Clear both rows of the line |
| `'\n'` | Goes down two rows, to the start |
| `kRows` | Rows of 8 px (8 on a 128x64). A line can start at up to `kRows - 2` |

| Macro | Default | |
| --- | --- | --- |
| `TINYGFX_TEXT16_FIRST` / `TINYGFX_TEXT16_LAST` | `0x20` / `0x7E` | The ASCII range compiled in. Separate from `TinyGFXText`'s |

### `TinyGFXMemoryTarget` (`TinyGFX/MemoryTarget.h`)

Presents an RGB565 buffer in RAM as a panel.

| | |
| --- | --- |
| `TinyGFXMemoryTarget(uint16_t* buffer, int16_t w, int16_t h)` | |
| `fillBuffer(color)` | Fills the whole buffer |
| `uint16_t readPixel(x, y)` | Reads back a drawn pixel |
| `buffer()` | The buffer passed in |
| `setBufferRegion(y0, rows)` / `setBufferColumns(x0, cols)` | The rows and columns of the screen that the buffer stands for: all of them to begin with. What is drawn outside is dropped. For writing your own band rendering |
| `bufferY0()` / `bufferRows()` | The rows it stands for now |
| `setSize(w, h)` | The size of the screen, to follow another target |

To draw into it with the `lcd` you already have, change where that draws with `TinyGFX::setTarget(target)`. Font and colors stay as they
are, and it returns where it drew before. Not between `startWrite()` and `endWrite()`. The clip rectangle is left alone, so call
`resetClipRect()` when the size is another one.

```cpp
uint16_t box[32 * 16];
TinyGFXMemoryTarget mem(box, 32, 16);

TinyGFXTarget& was = lcd.setTarget(mem);   // into RAM from here on
lcd.resetClipRect();
lcd.fillScreen(TFT_BLACK);
lcd.drawString("12", 0, 0);
lcd.setTarget(was);                        // back to the panel
lcd.resetClipRect();
lcd.pushImage(100, 50, 32, 16, box);
```

## Panels

### Color (ST7789 / ST7735 / ST7796 / ILI9341 / ILI9342 / ILI9342E / GC9A01 / JD9853)

| | Bus | |
| --- | --- | --- |
| `setOffset(x, y)` | Not touched | Position of the glass at rotation 0 |
| `setGramSize(w, h)` | Not touched | Size of the controller's memory |
| `setRgbOrder(bool bgr)` | Not touched | Color order. Takes effect at the next `setRotation` |
| `setMirror(bool mx, bool my)` | Not touched | Mirroring. Takes effect at the next `setRotation` |
| `invertDisplay(bool)` | Sends | Color inversion |
| `setSleep(bool)` / `displayOn(bool)` | Sends | |
| `readId(uint8_t out[3])` / `readId4(uint8_t out[4])` | Reads | Needs MISO |
| `readPixels(x, y, w, h, uint16_t* out)` | Reads | About 150µs per pixel. For checking |
| `isE()` | Not touched | `TinyGFXDriverILI9342Auto` only: what `begin()` found out, `true` for an ILI9342E ([PANEL_TUNING.md](PANEL_TUNING.md#6-identifying-the-connected-controller)) |

Constructor: `TinyGFXPanel<Name>(TinyGFXBus& bus, int16_t rst = -1)`.
To use a driver directly: `TinyGFXDriverST7789(bus, w, h, rst)` and so on.

### SSD1306 / SH1106

| | |
| --- | --- |
| `display()` | Sends changed pages to the panel. The screen doesn't change until you call it |
| `render(gfx, draw)` | Draws a whole screen by repeating clear → `draw(gfx)` → send for each band. `draw` is a lambda or a function |
| `render(gfx, draw, firstPage, pageCount)` | The same over `pageCount` pages (8 rows each) from `firstPage` only. Nothing outside is sent, so `TinyGFXText` text stays. One-page buffer only (does nothing and returns `false` with any other). With a whole-screen buffer, draw and `display()` instead |
| `render(gfx, draw, x, y, w, h)` | Draws a part given in pixels again, with any buffer and at any rotation. The whole pages (8 rows) it touches are sent. With a whole-screen buffer the part is a clip rectangle, so `draw` must not call `setClipRect` |
| `clearBuffer(bool on = false)` | Clears the buffer |
| `setBandPage(int16_t page)` | When drawing in bands, which page the buffer represents |
| `pushVBitmap(x, y, w, h, const uint8_t* data)` | Copies vertically packed 1bpp data straight into the buffer. Returns `false` if it can't |
| `setColumnOffset(uint8_t)` | Horizontal position of the glass |
| `invertDisplay(bool)` / `setSleep(bool)` / `setContrast(uint8_t)` | Sent immediately |

Constructor: `TinyGFXPanel<Name>(TinyGFXBus& bus, uint8_t* buffer, int16_t bufferPages = 0)`.
With `bufferPages` set to 0 the buffer covers the whole screen (`kBufferBytes` bytes); with 1 or
more it is a band of that many pages (`width × bufferPages` bytes).

### E-paper

For black and white panels. There is one header per controller, and all are used in the same way. **Not checked on hardware yet.**

| Header | Class | Panel | A refresh takes (full / fast) | SPI at most |
| --- | --- | --- | --- | --- |
| `TinyGFX/DriverSSD1681.h` | `TinyGFXDriverSSD1681` | 1.54 inch 200x200: GDEH0154D67 / GDEY0154D67 / GDEW0154D67 (Waveshare's 1.54inch e-Paper V2, some M5Stack CoreInk / AirQ) | about 2.5 s / under 1 s | 20 MHz |
| `TinyGFX/DriverJD79653A.h` | `TinyGFXDriverJD79653A` | 1.54 inch 200x200: GDEW0154M09 (the other CoreInk / AirQ) | about 1 s / about 0.3 s | 10 MHz |
| `TinyGFX/DriverSSD1677.h` | `TinyGFXDriverSSD1677` | 4.26 inch 800x480: GDEQ0426T82 (Waveshare's 4.26inch e-Paper, M5Stack PaperMono) | about 1.6 s / about 0.5 s | 20 MHz |

Nothing outside tells which panel a CoreInk or an AirQ has. The sketch in [`tests/manual/epd/`](../tests/manual/epd/) asks, and says so on serial.

| | |
| --- | --- |
| `bool display()` | Sends the buffer and refreshes the whole screen with a flash. Returns once the refresh has started |
| `bool displayFast()` | No flash: only the pixels that change are driven. Faint traces of old pictures build up, so make every 10th to 20th a `display()`. The first one after `begin()` is a full refresh by itself |
| `bool render(gfx, draw)` / `bool renderFast(gfx, draw)` | Draws with `draw(gfx)` on white paper and refreshes as `display()` / `displayFast()` do. With a buffer smaller than the screen, `draw` is called once per band and the refresh comes once at the end |
| `bool busy()` / `bool waitIdle()` | Still refreshing? / Wait for the end. `display()` and the others wait by themselves, so these are rarely needed |
| `clearBuffer()` | Makes the buffer white |
| `bool setSleep(bool)` | `true`: deep sleep. **The picture stays.** `false`: wakes it up (RST has to be connected); the next refresh is a full one |

Constructor: `TinyGFXDriver<Name>(bus, uint8_t* buffer, w, h, busy, rst = -1, bufferRows = 0)`.
The buffer is `(width + 7) / 8 × rows` bytes: for the whole screen 5,000 at 200x200 and 48,000 at 800x480. For a smaller
one, pass the rows it holds as `bufferRows` and draw with `render()` (8 rows of 200x200: 200 bytes).

- A color becomes white or black by how bright it is. `TFT_BLACK` text on `TFT_WHITE` looks like ink on paper. Text is
  white by default, so do not forget `lcd.setTextColor(TFT_BLACK)`. Red and blue come out black, yellow and cyan white
- Keep `TinyGFXBusSPI` within the limit in the table with its fourth argument, `20000000` for example
- A JD79653A keeps its high voltage on after a refresh. When the next one is not due soon, call `setSleep(true)`. An SSD1681 and an SSD1677 turn theirs off after every refresh
- On a board where RST hangs on an I2C chip and not on the microcontroller (PaperMono), pass `-1` as `rst`. To wake the panel, pull RST down and up through that chip, then call `setSleep(false)`
- `false` means that BUSY never let go: a wrong pin, or the panel is asleep

### E-paper, sixteen greys (IT8951)

The controller that comes with e-paper of 6 inches and up: M5Stack's Paper (960x540), and panels with an IT8951 board.
It is called almost like the black and white ones, has greys, and can refresh a part of the screen. **Not checked on hardware yet.**

```cpp
#include <SPI.h>
#include <TinyGFX.h>
#include <TinyGFX/DriverIT8951.h>

uint8_t buffer[960 / 2 * 48];   // a band of 48 rows: 23,040 bytes
TinyGFXDriverIT8951 panel(SPI, buffer, 960, 540, /*cs*/ 15, /*busy*/ 27, /*rst*/ 23, /*rows*/ 48);
TinyGFX lcd(panel);

void draw(TinyGFX& g) {
  g.fillCircle(200, 200, 80, g.color565(128, 128, 128));   // a grey disc
}

void setup() {
  SPI.begin(14, 13, 12, -1);    // SCK, MISO, MOSI. MISO is needed
  lcd.begin();
  panel.render(lcd, draw);
}
void loop() {}
```

| | |
| --- | --- |
| `bool render(gfx, draw)` | Draws with `draw(gfx)` on white paper and shows it in sixteen greys, with a flash: about 0.45 s |
| `bool renderFast(gfx, draw)` | Black and white only, without a flash: about 0.26 s. Faint traces of old pictures build up, so do a `render()` now and then |
| `bool render(gfx, draw, x, y, w, h)` / `bool renderFast(gfx, draw, x, y, w, h)` | Draws and refreshes this part only; nothing outside moves. `draw` can be the one for the whole screen, and should be: along the rows of the panel the part grows to multiples of 8 |
| `bool display()` / `bool displayFast()` | With a buffer for the whole screen only: draw whenever you like, then show it. `displayFast()` sends just what has been drawn since the last time |
| `busy()`, `waitIdle()`, `clearBuffer()`, `setSleep(bool)` | As for the black and white ones |

Constructor: `TinyGFXDriverIT8951(SPI, uint8_t* buffer, w, h, cs, busy, rst = -1, bufferRows = 0, freq = 20000000)`.
It takes `SPI` itself, not a bus of TinyGFX. `w` is a multiple of 8.

The buffer is `width / 2 × rows` bytes. At 960x540:

| Buffer | Size | How to draw |
| --- | --- | --- |
| A band of 48 rows (48 as `bufferRows`) | 23,040 bytes | `render()` / `renderFast()`; `draw` is called 12 times for a screen |
| The whole screen (no `bufferRows`) | 259,200 bytes | `display()` / `displayFast()` as well. On an ESP32 it goes in PSRAM |

- **The first refresh after `begin()` clears the screen to white before it**, which takes about 2 s. The controller works from the difference to the picture before, and after a reset it does not know what that was
- A color becomes one of sixteen greys by how bright it is. `renderFast()` divides black from white where the black and white panels do
- SPI at 24 MHz at most. It is read from at 2 MHz whatever `freq` is
- `begin()` returns `false` when the controller does not answer: look at MISO and BUSY
- Not for a CH32V003, whose core has no SPI library

### AMOLED (CO5300, QSPI)

The controller of round and square AMOLED panels up to 480x480, such as the one of M5Stack's StopWatch. It is wired with QSPI, which has four data lines.
**Not checked on hardware yet.**

```cpp
#include <TinyGFX.h>
#include <TinyGFX/BusQSPI.h>
#include <TinyGFX/DriverCO5300.h>

uint16_t buffer[468 * 16];      // a band of 16 rows: 14,976 bytes
TinyGFXBusQSPI bus(/*sck*/ 40, /*d0*/ 41, /*d1*/ 42, /*d2*/ 46, /*d3*/ 45, /*cs*/ 39);
TinyGFXDriverCO5300 panel(bus, buffer, 468, 468, /*rst*/ -1, /*rows*/ 16);
TinyGFX lcd(panel);

void draw(TinyGFX& g) {
  g.fillCircle(234, 234, 80, TFT_RED);
}

void setup() {
  panel.setOffset(6, 0);        // where the glass begins; before begin()
  lcd.begin();
  panel.render(lcd, draw);
}
void loop() {}
```

**This panel takes pixels by pairs, across and down.** A single one cannot be sent, so nothing is drawn straight to it:
draw into a band or into a buffer for the whole screen. `render()` rounds what it sends out to pairs, so odd positions are fine.

| | |
| --- | --- |
| `bool render(gfx, draw)` | Draws with `draw(gfx)` on black. Each band goes out finished, so nothing flickers |
| `bool render(gfx, draw, x, y, w, h)` | Draws this part again; nothing outside moves. `draw` should be the one for the whole screen |
| `bool display()` | With a buffer for the whole screen only: draw whenever you like, then send what has changed since the last time |
| `setOffset(x, y)` | Where the glass begins in the controller's memory, which is 480 wide. Even numbers. Before `begin()` |
| `setRgbOrder(bool bgr)` | Change it if red and blue are swapped. Before `begin()` |
| `setBrightness(uint8_t)` | 0 is dark, 255 the brightest. It starts at 128 |
| `invertDisplay(bool)`, `displayOn(bool)` | Inverted colours; the picture off and on |
| `setSleep(bool)` | `true`: dark, and hardly any current. `false`: on again, which takes 0.12 to 0.24 s |

Constructor: `TinyGFXDriverCO5300(bus, uint16_t* buffer, w, h, rst = -1, bufferRows = 0)`. `w` and `h` are even.

The buffer is `width × rows × 2` bytes. At 468x468:

| Buffer | Size | How to draw |
| --- | --- | --- |
| A band of 16 rows (16 as `bufferRows`) | 14,976 bytes | `render()`; `draw` is called 30 times for a screen. Two rows (1,872 bytes) are enough |
| The whole screen (no `bufferRows`) | 438,048 bytes | `display()` as well. On an ESP32 it goes in PSRAM |

- The bus is `TinyGFXBusQSPI` on an ESP32 and `TinyGFXBusSoftQSPI` elsewhere ([Buses](#buses)). The second is slow, and for small screens
- Sending a whole screen alone takes about 22 ms at 40 MHz (calculated). The time of `draw` comes on top
- With `-1` as `rst` it is reset by a command. On a board where RST or the power hangs on an I2C chip (StopWatch), switch it on and let go of the reset through that chip before `begin()`
- Nothing is read back from this panel, so `begin()` is `true` even with nothing connected. `false` means a buffer or a size that does not fit, such as an odd one
- Size: about 18.6 KB more on an ESP32-S3 than an ST7789 on plain SPI, most of it for QSPI. On a CH32V003 with `TinyGFXBusSoftQSPI`, about 1.5 KB more than an ST7789 on `TinyGFXBusSoftSPI`. `TinyGFXBusQSPI` takes about 4 KB of RAM beside the band

### Common

| | |
| --- | --- |
| `kWidth` / `kHeight` | Dimensions held by the panel header's class (rotation 0) |
| `kBufferBytes` | Size of a full-screen buffer for an SSD1306 / SH1106 |
| `TINYGFX_PANEL` | Class name of the included panel. Undefined if you include two panels |

## Buses

| Class | Constructor |
| --- | --- |
| `TinyGFXBusSPI` | `(SPIClass& spi, int16_t dc, int16_t cs = -1, uint32_t freq = 24000000)` |
| `TinyGFXBusSoftSPI` | `(int16_t sck, int16_t mosi, int16_t dc, int16_t cs = -1)` |
| `TinyGFXBusI2C` | `(TwoWire& wire, uint8_t address = 0x3C, uint8_t chunk = TINYGFX_I2C_CHUNK)`. `chunk` is the number of bytes packed into one I2C transmission. The default is the core's `Wire` buffer minus 1 (16 when the core does not say) |
| `TinyGFXBusSoftI2C` | `(int16_t sda, int16_t scl, uint8_t address = 0x3C)` |
| `TinyGFXBusQSPI` | `(int16_t sck, int16_t d0, int16_t d1, int16_t d2, int16_t d3, int16_t cs, uint32_t freq = 40000000, host)`. ESP32 only. For panels with four data lines and no DC |
| `TinyGFXBusSoftQSPI` | `(int16_t sck, int16_t d0, int16_t d1, int16_t d2, int16_t d3, int16_t cs)`. The same on every microcontroller, slowly |
| `TinyGFXBusAsyncSPI` | `(SPI, int16_t dc, int16_t cs = -1, uint32_t freq = 24000000)`. `TinyGFXBusSPI` that can also send while the sketch draws, for `TinyGFXDmaCanvas`. For a core whose `SPI` has `transferAsync()`; checked with that of ch32-riscv-ug |
| `TinyGFXBusDmaSPI` | `(int16_t sck, int16_t mosi, int16_t dc, int16_t cs = -1, uint32_t freq = 40000000, host)`. ESP32 only, for `TinyGFXDmaCanvas`. **Not where an SD card or the like is on the same wires** (M5Stack Core). Cannot read back. Its SPI controller is chosen as for `TinyGFXBusQSPI` |
| `TinyGFXBusCapture` | For tests. Rebuilds the image from the commands and data sent to it |

Pin numbers are `int16_t`; `-1` means "not connected".
`TinyGFXBusSPI::setReadPins(sck, sda)` sets the pins used for reading on boards that read and
write over a single data line (such as M5Stack). On an ESP32 where you gave `SPI.begin()` its own
pins, use `setReadPins(sck, sda, miso)` (`miso` is -1 when there is none): a read stops SPI for a
moment, and this starts it again on the same pins. With two arguments it goes back to the board's
default pins.

`TinyGFXBusQSPI` uses an SPI controller other than that of `SPI` (SPI2 on an ESP32, SPI3 on an S2, S3 or P4), so an SD card and
the like can stay on `SPI`, on other pins. A C3 or a C6 has only one to use, so there it cannot be used together with `SPI`.
With anything else on the same controller the picture is wrong. An `SPIClass(HSPI)` is SPI3 on an S2, S3 or P4, and SPI2 on an ESP32; there is no error when Arduino's `SPI` gets in the way.
When something that uses ESP-IDF's driver, such as esp_lcd, has taken it first, `lcd.begin()` is still `true` but nothing is shown, and `bus.ready()` is `false` afterwards.
To use another controller, pass `SPI2_HOST` or the like as the last argument.

## Compile-time settings

If you define nothing, the defaults apply. `#define` these before the TinyGFX headers, or pass them with `-D`.

| Macro | Default | When changed | Difference on CH32V003 |
| --- | --- | --- | ---: |
| `TINYGFX_FONT_UTF8` | 1 | 0: strings are read one byte per character (Latin-1) | −176 B (−328 B if you also use `TinyGFXPrint`) |
| `TINYGFX_FONT_BG` | 1 | 0: the background color of `setTextColor` has no effect | −112 B |
| `TINYGFX_FONT_SCALE` | 1 | 0: `setTextSize(2)` and above have no effect | −144 B |
| `TINYGFX_FONT_CHAIN` | 1 | 0: the second and later fonts in a chain are not searched | 0 B |
| `TINYGFX_FONT_SPARSE` | 1 | 0: CellFonts with a sparse index can't be drawn | Depends on the font |
| `TINYGFX_FONT_RECORDS` | 1 | 0: variable-width CellFonts can't be drawn | Depends on the font |
| `TINYGFX_MONO_FAST_FILL` | 1 | 0: fills on an SSD1306 / SH1106 go pixel by pixel | −192 B |
| `TINYGFX_MONO_BUFFER_PAGES` | not set | The same number as the `bufferPages` given to an SSD1306 / SH1106 (0 for the whole screen). Leaves out the code for other sizes. `begin()` returns `false` when the two differ | −80 to −128 B |
| `TINYGFX_TILE_FAST_FILL` | 0 on AVR and the CH32V003, 1 elsewhere | 1: faster fills in a band | about +200 B |
| `TINYGFX_TEXT_WRAP` | 0 | 1: enables `TinyGFXPrint::setTextWrap()` | +160 B |
| `TINYGFX_FILL_CHUNK` | 0 | n: `TinyGFXBusSPI` fills are written n pixels at a time (n × 2 B of stack). No effect on an ESP32, which always sends 64 bytes at a time | Speed only |
| `TINYGFX_QSPI_CHUNK` | 1024 | n: pixels `TinyGFXBusQSPI` sends at a time (n × 4 B of RAM) | — |
| `TINYGFX_WINDOW_CACHE` | 0 on AVR and the CH32V003, 1 elsewhere | 1: a color panel is not told again the columns or rows it was told last (8 B of RAM) | — |
| `TINYGFX_DMA_CHUNK` | 512 | n: pixels in each of the two buffers `TinyGFXBusDmaSPI` has of its own (n × 4 B of RAM) | — |
| `TINYGFX_EPD_TIMEOUT` | 10000 | How long to wait for BUSY of e-paper, in milliseconds | 0 B |
| `TINYGFX_I2C_CHUNK` | The core's `Wire` buffer − 1 | Default number of bytes `TinyGFXBusI2C` packs into one transmission | — |
| `TINYGFX_SSD1306_*` / `TINYGFX_SH1106_*` | Reset values | Their init settings (`COM_PINS` `PRECHARGE` `VCOMH` `CONTRAST` `CLOCKDIV`) | — |

If `TINYGFX_FONT_SPARSE` / `TINYGFX_FONT_RECORDS` don't match the font, the wrong glyphs are drawn.
Check the `Format :` line in the font header before changing them.

## Not included

Things that don't fit on small MCUs, or that would make people who don't use them pay for them, are left out.

| Missing | Instead |
| --- | --- |
| `drawFloat` | Convert to an integer and draw that. `TinyGFXPrint`'s `print(float)` also works (+784 B on top of text on a CH32V003) |
| `drawJpg` / `drawPng` / `drawBmp` | Convert with the converter for use with `drawImage` |
| Rotated / scaled blitting (`pushImageRotateZoom`) | — |
| `drawArc` / `drawEllipse` / `drawBezier` | — |
| `setTextPadding` | Pass the width: `drawString(s, x, y, w)`. As a setting it would cost about 110 B even to those who never use it |
| `setTextDatum` | `drawCenterString` / `drawRightString`. `setTextDatum` becomes state that `drawString` checks every time, so even people who never align text would pay about 200 B |
| `setSwapBytes` | `tinygfx_swapBytes565()`. Avoids adding a branch to every draw |
| `createSprite` | Create a `TinyGFX` on a `TinyGFXMemoryTarget` |
| Switchable color depth | Colors are always RGB565 |
| `drawNumber` | Turn it into a string with `snprintf` and use `drawString` |
| A class bundling bus, panel and drawing (something like `TinyGFX_ST7789_SoftSPI`) | The sketch owns the bus by design, so you write three objects |
