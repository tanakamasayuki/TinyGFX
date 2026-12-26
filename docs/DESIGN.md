# Design rationale

> 日本語: [DESIGN.ja.md](DESIGN.ja.md)

Why TinyGFX is shaped the way it is, together with the measurements behind each decision.
You don't need this to use the library. Read it when you're changing the library or
comparing it with others.

## 1. Goal and yardstick

**Shapes, text and images, all usable on a CH32V003 with 16KB flash and 2KB RAM.**
Rather than speed, the priority is that the same sketch builds on CH32V003 and ESP32 alike,
and that the cost of each feature is predictable.

- The board used as the yardstick for decisions (the reference board) is the CH32V003. When
  an optimization gives conflicting results on different boards, the reference board's result wins.
- Size is measured as **the build size of the whole sketch** and compared as **the increase over
  an empty sketch**. The library's size on its own is not measured.
- No optimization or configuration switch goes in without being measured.

Results (CH32V003, increase over an empty sketch of 812 B):

| What you use | Flash | RAM |
| --- | ---: | ---: |
| Bus + panel + `fillScreen` | +1,432 | +52 |
| + all shapes | +3,256 | +56 |
| + text | +4,504 | +80 |
| + `pushImage` | +5,136 | +80 |
| + tiled drawing (240 wide × 1 row) | +6,192 | +632 |

## 2. What you don't use isn't linked

### No virtual functions for drawing

Every drawing method of `TinyGFX` is non-virtual and lives in the header.

The linker can remove functions nobody calls, but **it can't remove functions referenced from a
vtable**. If drawing were virtual, a sketch that only uses `fillRect` would still carry
`fillTriangle` and `drawCircle`.

The trade-off: you can't subclass `TinyGFX` to replace drawing.

### Only panels and buses are virtual, and they aren't templates

Panels and buses are small virtual interfaces (8 methods each). Swapping them doesn't change the
drawing code, and the two vtables cost a few dozen bytes.

Making it a template like `TinyGFX<DriverST7789<BusSPI>>` would remove the indirect calls, but the
transfer loops get duplicated at each call site, which can **make it bigger**, and the cost
of each feature gets harder to read. Indirect calls cost speed, not size.

### Breaking reference chains

Even without virtual functions, a single stray `Serial.print` can drag in unrelated code.
So **for each configuration, the final binary is checked for "symbols that must not be there"**
(`tests/linkprune/`). For example, if a sketch that only calls `fillScreen` contains any of
`drawCircle`, font data or `Print`, the test fails.

### Separate the expensive things and put a price tag on them

Costly features aren't banned. They go into separate headers or default-off switches, with
their measured cost published.

| Feature | Where it lives | Why |
| --- | --- | --- |
| `print` / `println` | `TinyGFX/Print.h` | Inheriting `Print` costs a vtable even if unused |
| Wrapping at the right edge | `TINYGFX_TEXT_WRAP=1` | Wrapping needs the width before drawing, adding +160 B to every print |
| Tiled drawing | `TinyGFX/TileCanvas.h` | |
| Each image format | Only the decoders for formats you use are linked | |

Conversely, **features that would make non-users pay are left out.**

- `setTextDatum`: `drawString` would check the alignment state every time, so sketches that never
  align text would also pay +204 B. With `drawCenterString` / `drawRightString`, it's 0 B unless called.
  The width a changing value is padded to is an argument, not a `setTextPadding`, for the same reason (as a setting: about +110 B).
- `setSwapBytes`: adds a branch to every draw, so sketches that don't use it would pay +44 B and
  +4 B of RAM. Instead there is `tinygfx_swapBytes565()`, which is linked only when called.
- A switch to disable clipping: disabling it doesn't make things smaller, and it breaks tiled
  drawing. Clipping is always on.

## 3. How drawing works

### "n pixels of the same color" is part of the bus

The bus interface has `writeColor(color, count)`. Without it, a fill would need an array as large
as the pixel count (150KB for 240x320). Fills, images and text all end up going through this
`writeColor` and `writePixels`, so when you write a faster bus, speeding up those two is enough.

### `fillRect` at the core

Pixels, horizontal lines, rectangles, filled circles and 1bpp runs all funnel into `fillRect`.
Panels can override `fillRect`, so an SSD1306 / SH1106 and e-paper fill their buffer byte by byte without
opening a window.

### Colors are RGB565 only

Abstracting color depth would put conversion branches on every path. All supported color panels
are RGB565, so colors stay as `uint16_t`. An SSD1306 / SH1106 takes them as "0 is off, anything else is on", e-paper by how bright they are.

### Coordinates are `int16_t`, transfer lengths `uint32_t`

Coordinates are signed because off-screen and negative values are allowed. 240x320 is 76,800
pixels, which doesn't fit in 16 bits, so pixel counts for transfers are 32-bit.

### Rotation is done by the panel controller

Color panels rotate with MADCTL (`0x36`); coordinates are not transformed in software.
Panels that are drawn into a buffer rotate through its indexing.

### Clipping is always on

Every drawing API clips anything that sticks out. Tiled drawing uses clipping to discard
what's outside the band, so clipping can't be removed.

## 4. The bus belongs to the sketch

**TinyGFX calls neither `SPI.begin()` nor `Wire.begin()`.** It takes an already initialized instance.

If a library calls `Wire.begin()` internally, the pins and clock the sketch chose are silently reset
to defaults, and sensors on the same bus can stop working. TinyGFX only touches that panel's own
DC and CS pins, and wraps transfers in `beginTransaction` / `endTransaction`. The SPI bus can be
shared with an SD card and the like.

On the other hand, buses that take pin numbers (`BusSoftSPI` / `BusSoftI2C`) do own their pins.
Ownership is decided by "what you pass in", not by hardware vs software.

Pin roles are split too. CS and DC belong to the bus, RST to the panel (the reset waveform is
part of the panel's initialization sequence).

There are no convenience classes bundling bus, panel and drawing (something like
`TinyGFX_ST7789_SoftSPI`). They wouldn't change the size, but they would create the bus
internally, breaking the rule that the sketch owns the bus.

## 5. Panels are presets

A panel header is **a set of values (data), a separate layer from the driver (code)**.
"ST7789" is a driver; "a 1.3-inch 240x240 ST7789 module" is a panel.

- Only a few values truly need to belong to the panel. The others are computed from the
  dimensions or use the controller's reset values.
- **Values that can't be computed are not guessed.** SSD1306's COM pin configuration doesn't follow
  from the height (128x32 and 64x32 differ), so each panel carries it.
- Init values are the **datasheet reset values**, not what other libraries send, because some
  widely circulated values don't appear in the datasheet. Anyone who wants to tune them can do so
  with `#define`. For the same reason, no frame-rate, power or gamma tuning values are sent to ST7735 either.
- Including two panels with the same driver stops the compile. Otherwise the second would be
  silently ignored and drawn with the wrong values.
- Panel headers are generated from the catalogue in `tools/gen_panels.py`. Adding a panel costs
  0 bytes for sketches that don't include it. Adding a DCS-family driver measured +4–56 B.

## 6. Monochrome is handled by the panel

There is no separate drawing engine for monochrome OLEDs. **The drawing API stays RGB565**, and
the panel reduces colors to 1 bit.

- The panel holds the frame buffer (passed in by the sketch), and `display()` sends only the pages that changed.
- Fills override `fillRect` and work byte by byte (`TINYGFX_MONO_FAST_FILL`, 408 B).
- If RAM is short, you can draw with a band buffer of a few pages. The picture is the same as
  with a full buffer; the only difference is trading RAM for transfer volume.

Measured against the same picture written with U8g2 (Arduino Uno, SSD1306 128x64 I2C):

| | Flash | RAM |
| --- | ---: | ---: |
| TinyGFX (full buffer) | **8,036** | 1,406 |
| TinyGFX (1-page band) | **8,040** | **510** |
| U8g2 (`_F_` full) | 11,020 | 1,626 |
| U8g2 (`_1_` page) | 11,018 | 730 |

## 7. Fonts

### No font data is shipped

A font's size depends on the characters the sketch uses. Whatever we shipped would be too much
for someone, so the approach is **to generate only the characters you use with a tool and put
the font in your sketch**.

### A font points to its own decoder

Drawing doesn't know font formats. The font (`TinyGFXFontRef`) points to its decoder
(`TinyGFXFontOps`) along with its data. Decoders for formats you didn't include aren't referenced
from anywhere, so they aren't linked. Adding a format costs 0 bytes for sketches that don't use it.

### Format specs live elsewhere

The spec for CellFont, the main format, is in
`docs/formats/cellfont.ja.md` of [LGFXFontToolJs](https://github.com/tanakamasayuki/LGFXFontToolJs).
The contract between generator and renderers is kept in one place, and TinyGFX is one of those renderers.

- For fonts that mix character widths, such as half-width and full-width, the tool splits them by
  width and chains them into one (−690 B for 190 characters at 8 pixels). Chaining happens only
  within a format; there is no chaining across formats.
- Replacing missing characters with U+FFFD is done once, by the drawing side, after the whole chain
  has been searched. If a decoder did the replacement itself, an earlier font's � would hide a
  character that a later font has.

### Strings are UTF-8

The Arduino IDE saves sketches as UTF-8, so `"25°C"` is 5 bytes as soon as you type it. Reading one
byte as one character turns the degree sign into two characters. So strings are read as UTF-8 by
default (+176 B; `TINYGFX_FONT_UTF8=0` brings the size back to what it was before).

### `y` is the top of the line

As in most other GFX libraries, the `y` of `drawString` is the top of the line. Internally it is
converted to the baseline using the ascent of the first font in the chain before calling the
decoder, so baselines line up even when chained fonts differ in height.

## 8. Images

- **The tool picks the format.** The smallest encoding depends on the picture, so the converter
  tries every candidate and picks one, and the generated header points to its own decoder. Only
  the decoders for the formats used are linked.
- Totals are compared including each format's decoder cost (about 400 B), so converting images
  together tends to settle on the same format and saves space.
- Generated headers carry no version number. Types and functions are referenced by name, so any
  mismatch becomes a compile error.
- `pushImage` accepts only arrays in RAM. On AVR, flash is read differently, so draw flash images
  with `drawImage` (on non-AVR boards, `pushImage` also accepts arrays in flash).

## 9. Flicker is handled by "putting a target in between"

Tiled drawing (`TinyGFXTileCanvas`) is built without touching how shapes and text are drawn. It places
a RAM buffer as a target in front of the panel and calls the same drawing function for each band with a
different offset and clip. All the core has for it is `setTarget()`, which swaps where drawing goes. With
that, the `lcd` used for direct drawing serves for the bands too, and there is one font and color setting,
not two. Drawing a part of the screen works the same way, with bands over that part only.
Tests confirm that changing the band height doesn't change a single pixel.

On an SSD1306 / SH1106 the panel itself holds the buffer, so `panel.render()` does the same job; it is
written the same way. `TinyGFXText` and `pushVBitmap`, which send 8 rows at a time, are not part of this:
they are special features, small because they only work on those panels.

There are no sprites (`createSprite`). A RAM buffer is just another target, so creating a `TinyGFX`
on a `TinyGFXMemoryTarget` does the same job.

## 10. Portability over speed

The Arduino APIs used are `pinMode` `digitalWrite` `digitalRead` `delay` `delayMicroseconds`, plus
`SPI` / `Wire` only when included. That is enough to run on any board.
Only AVR's PROGMEM reads and a few buses branch by chip, and in a bus only what was measured to be worth its size: blocks
on an ESP32, the pin registers in `FastPin.h`, and `BusQSPI.h` and `BusDmaSPI.h`, which are for the ESP32 only. The drawing core doesn't even reference `Arduino.h`.

The price is that it's slower than libraries that use DMA (a full-screen 320x240 fill takes 178ms on
M5Stack). If you need speed, write your own bus and swap it in without changing any drawing code.

## 11. How it differs from other libraries

| | TinyGFX | Adafruit_GFX | U8g2 | LovyanGFX | TFT_eSPI |
| --- | --- | --- | --- | --- | --- |
| Virtual drawing functions | 0 | 18 | 0 (C function pointers) | 3 | Few |
| Colors | RGB565 only | 1 / 8 / 16 | 1bpp | Many | 1 / 8 / 16 |
| Bus initialization | Sketch | Depends on driver | Library | Library | Library |
| Panel presets | Yes | — | Constructor name | Config class | Config file |
| Bundled fonts | No | Yes | Yes | Yes | Yes |
| Header-only | Yes | No | No | No | No |

TinyGFX is the smallest both in number of APIs and in breadth of support. Missing features are
left out because they don't fit on small MCUs, or would make non-users pay
([API.md](API.md#not-included)).

API names match LovyanGFX / TFT_eSPI / Adafruit_GFX (`fillRect`, `drawString`, `setRotation`,
`startWrite`, etc.) so you don't have to relearn them. It is not a compatibility layer for any of them.
