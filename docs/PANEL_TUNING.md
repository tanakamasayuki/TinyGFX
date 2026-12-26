# When the panel doesn't look right

> 日本語: [PANEL_TUNING.ja.md](PANEL_TUNING.ja.md)

A panel header holds the dimensions, offsets and init settings. Usually including it is enough
to get a correct picture. This document is for when it isn't: **look up the symptom, find the fix.**

There are three kinds of fix.

| | Effort | Examples |
| --- | --- | --- |
| **Runtime method** | 1 line | Inversion, mirroring, color order, offset |
| **Switch header** | Change 1 include line | Another variant with the same dimensions (`_SeqCom`, etc.) |
| **`#define`** | 1–2 lines before the panel header | COM pin configuration, precharge, VCOMH |

COM pin configuration, precharge and VCOMH can't be changed at runtime. You rebuild.

## 1. Nothing shows up

Check these first. More often than not, the problem is here rather than in the settings.

| Check | How |
| --- | --- |
| Did you `begin()` the bus? | With `TinyGFXBusSPI` / `TinyGFXBusI2C`, the sketch must call `SPI.begin()` / `Wire.begin()` |
| Did `lcd.begin()` return `true`? | `false` means a configuration mistake (`nullptr` buffer, height not a multiple of 8, a zero dimension) |
| Buffer size | Writing `static uint8_t fb[TINYGFX_PANEL::kBufferBytes];` can't go wrong. If you compute it by hand and it is too small, `begin()` still succeeds and RAM gets corrupted |
| Did you call `display()` (anything but a color TFT)? | An SSD1306 / SH1106 and e-paper send nothing until you call `panel.display()` or `panel.render()` |
| I2C address | `0x3C` or `0x3D`, set by a jumper on the back of the module |
| Wiring | For SPI, the DC, CS and RST pin numbers; for I2C, the pull-ups |
| Backlight | Is the TFT backlight (BL / LED) connected to power or a pin? TinyGFX doesn't control the backlight |

The return value of `lcd.begin()` tells you "is the configuration usable". It can't tell whether
a panel is connected (SPI panels don't respond).

## 2. Look up by symptom

Ordered from easiest to judge by eye.

| What you see | What to fix | How |
| --- | --- | --- |
| Black and white (light/dark) are inverted | Inversion | `panel.invertDisplay(true);` or `false` (try the opposite of now), **after** `lcd.begin()` |
| Red and blue are swapped (color) | Color order | `panel.setRgbOrder(false);` or `true` |
| Mirrored left to right (color) | Mirror X | `panel.setMirror(true, false);` |
| Upside down (color) | Mirror Y | `panel.setMirror(false, true);` |
| Rotation 0 is right, but 1–3 are shifted (color) | Memory size | `panel.setGramSize(w, h);` |
| Off by a few pixels, garbage vertical stripes at an edge | Origin offset | Color: `panel.setOffset(x, y);` SSD1306 / SH1106: `panel.setColumnOffset(n);` |
| Garbage vertical stripes at the right edge of a 1.3" OLED | Different controller | Switch `SSD1306_128x64` → `SH1106_128x64` |
| Stripes on every other line, or top and bottom halves swapped (OLED) | COM pin configuration | Try the header with `_SeqCom` (§3) |
| Picture squashed into the top half (OLED) | Height | Wrong panel dimensions picked. Check `128x32` vs `128x64` |
| 0.96" 80x160 off by a few pixels | Different variant | Switch `ST7735_80x160` → `ST7735_80x160_Offset24` |
| A later M5Stack Core2 / Tough / CoreS3 does not give a proper picture | Different controller | Switch `ILI9342_320x240` → `ILI9342E_320x240`, or have the sketch find out (§6). Not checked on hardware yet |
| What is drawn in the corners of a round panel does not show (GC9A01) | Nothing to fix | There is no glass in the corners. Draw within 120 pixels of the centre |
| Dim or flickering (OLED) | Precharge, VCOMH | §4. Hard to judge by eye, so do this last |

### When to call what

- `invertDisplay` / `setSleep` / `displayOn` / `setContrast` **send a command immediately**.
  Call them after `lcd.begin()`. If you call them before, `begin()`'s initialization overwrites them.
- `setOffset` / `setGramSize` / `setColumnOffset` don't touch the bus, so they can go before or
  after `begin()`, in any order.
- `setMirror` / `setRgbOrder` can also be called before `begin()`. If you change them after
  `begin()`, call `lcd.setRotation()` again to apply them.

## 3. COM pin configuration (monochrome OLED)

SSD1306 glass can have its COM lines wired in two ways. You can't tell from the outside, and the
dimensions don't decide it either (128x32 is Sequential; 64x32, also 32 rows, is Alternative).

| Value | Meaning | Symptom when wrong |
| --- | --- | --- |
| `0x12` | Alternative. The datasheet reset value, used by most variants | — |
| `0x02` | Sequential | Stripes on every other line, or top and bottom halves swapped |

Both kinds of 128x64 are on the market, so there are two headers.

| Header | Configuration |
| --- | --- |
| `panels/SSD1306_128x64.h` | Alternative (the majority) |
| `panels/SSD1306_128x64_SeqCom.h` | Sequential |

If you see stripes, try the other one. For other dimensions that don't match, write
`#define TINYGFX_SSD1306_COM_PINS 0x02` (`TINYGFX_SH1106_COM_PINS` for SH1106) before the panel header.

## 4. Brightness and flicker (monochrome OLED)

Change brightness with `panel.setContrast(0–255)` first.

If it is still dim or flickers, change precharge and VCOMH. Put these before the panel header.

```cpp
#define TINYGFX_SSD1306_PRECHARGE 0xF1   // default 0x22 (datasheet reset value)
#define TINYGFX_SSD1306_VCOMH     0x40   // default 0x20 (datasheet reset value)
#include <TinyGFX/panels/SSD1306_128x64.h>
```

TinyGFX defaults to the datasheet reset values. Many other libraries send `0xF1` / `0x40`, which
can look brighter (`0x40` is not in the datasheet's VCOMH table).

## 5. Panels not in the catalogue

Use the driver class directly and pass the dimensions and offsets
([GUIDE_ADVANCED.md](GUIDE_ADVANCED.md#10-panels-not-in-the-catalogue)).

Of all the settings, only the following have to be decided per panel. The rest are computed from
the dimensions or use the controller's reset values.

| Panel | What to decide |
| --- | --- |
| Color (DCS family) | Controller memory size (`setGramSize`), glass position (`setOffset`). Color order, inversion and mirroring if needed |
| SSD1306 / SH1106 | COM pin configuration. Column offset (`setColumnOffset`) for variants whose glass isn't centered in memory |

How to add working values to the catalogue is in [DEVELOPMENT.md](DEVELOPMENT.md#4-adding-a-panel).
If you tell us the values that worked, we'll add them to the catalogue.

## 6. Identifying the connected controller

### ILI9342C or ILI9342E (M5Stack Core2 / Tough / CoreS3)

The same product has come with either, and nothing on the outside tells which. `DriverILI9342Auto.h` asks the controller
when it starts, and sends what suits it, so that one sketch works on both (not checked on hardware yet).

```cpp
#include <TinyGFX/BusSPI.h>
#include <TinyGFX/DriverILI9342Auto.h>

TinyGFXBusSPI bus(SPI, /*dc*/ 15, /*cs*/ 5);   // a Core2
TinyGFXDriverILI9342Auto panel(bus);
TinyGFX lcd(panel);

void setup() {
  SPI.begin();
  bus.setReadPins(/*sck*/ 18, /*sda*/ 23);     // to ask with; before lcd.begin()
  lcd.begin();
  // panel.isE() tells which one it was
}
```

Without `setReadPins()` it cannot read, and takes the panel for an ILI9342C. On an ESP32 it is about 0.4 KB larger
than the driver for the ILI9342C alone. The power of the panel and its backlight are switched by a power chip that
differs from board to board.

### Reading the ID

On a color panel with MISO (SDO) connected, you can read the controller ID.

```cpp
uint8_t id[3];
panel.readId(id);   // e.g. 00 93 41 for the ILI9341 family
```

All `00` or all `FF` means the data line isn't connected. An SSD1306 / SH1106 on I2C is write-only,
so it can't be read.

Apart from the ILI9342, TinyGFX doesn't use this value to detect the panel automatically. It's only for finding out
what you've connected when you aren't sure.
