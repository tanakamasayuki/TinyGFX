# Getting started with TinyGFX

> 日本語: [GUIDE_BEGINNER.ja.md](GUIDE_BEGINNER.ja.md)

This guide walks you through connecting a panel and drawing shapes and text on it.
It assumes you can already upload a sketch from the Arduino IDE.

**To see something on the panel before writing anything**, [TinyGFXBuilder](https://tanakamasayuki.github.io/TinyGFX/) is the short way. It runs
in the browser: pick your panel from the list, enter the pin numbers, choose a typeface, and you have a sketch that
shows a line of text ([how to use it](BUILDER.md#1-the-first-picture)). This guide helps you read that sketch, too.

## 1. Three parts

A TinyGFX sketch always starts with the same three lines.

```cpp
TinyGFXBusSPI              bus(SPI, /*dc*/ 3, /*cs*/ 4);   // ① bus: how data is sent
TinyGFXPanelST7789_240x240 panel(bus, /*rst*/ 2);         // ② panel: what is connected
TinyGFX                    lcd(panel);                    // ③ drawing: what you draw on
```

| | What it is | How to choose |
| --- | --- | --- |
| **Bus** | The link to the panel (SPI or I2C, and which pins) | Set by your wiring (§3) |
| **Panel** | The display you bought | Pick by controller name and size (§2) |
| **Drawing** | The object you call `fillRect` or `drawString` on | Always `TinyGFX` |

Include the header for the bus and for the panel.

```cpp
#include <TinyGFX.h>                         // always needed
#include <TinyGFX/BusSPI.h>                  // the bus you use
#include <TinyGFX/panels/ST7789_240x240.h>   // the panel you use
```

Buses and panels you don't include add not a single byte to flash.

## 2. Choosing a panel

Panel headers are named `TinyGFX/panels/<controller>_<width>x<height>.h`.
The class name is the file name with `TinyGFXPanel` in front.

| How it is typically sold | Header |
| --- | --- |
| 1.3 inch 240x240 IPS (ST7789) | `panels/ST7789_240x240.h` |
| 1.14 inch 135x240 (ST7789) | `panels/ST7789_135x240.h` |
| 1.8 inch 128x160 (ST7735) | `panels/ST7735_128x160.h` |
| 0.96 inch 80x160 (ST7735) | `panels/ST7735_80x160.h` |
| 2.4–2.8 inch 240x320 (ILI9341) | `panels/ILI9341_240x320.h` |
| 1.28 inch round 240x240 (GC9A01) | `panels/GC9A01_240x240.h` |
| The screen of an M5Stack Core / BASIC (ILI9342C) | `panels/ILI9342_320x240.h` |
| 0.96 inch 128x64 OLED (SSD1306) | `panels/SSD1306_128x64.h` |
| 0.91 inch 128x32 OLED (SSD1306) | `panels/SSD1306_128x32.h` |
| 1.3 inch 128x64 OLED (SH1106) | `panels/SH1106_128x64.h` |

The full list is in the [README](../README.md#panels). E-paper and AMOLED panels over QSPI have
headers of another kind and are used a little differently ([API.md](API.md#e-paper)).

- **Width and height are given for the panel in portrait orientation** (`80x160` and so on).
  To use it in landscape, rotate it with `lcd.setRotation(1)`.
- A 1.3 inch 128x64 OLED is often an **SH1106**, even when sold as an "SSD1306".
  If the SSD1306 header leaves a stripe of garbage down the right edge, try SH1106.
- Names ending in `_SeqCom`, `_Offset24` and so on are different variants of the same size.
  Start with the one without a suffix, and try these if the picture looks wrong
  ([PANEL_TUNING.md](PANEL_TUNING.md)).

## 3. Choosing a bus

| Panel | Your board | Bus | Header |
| --- | --- | --- | --- |
| Colour TFT (SPI) | Can connect to the hardware SPI pins | `TinyGFXBusSPI` | `TinyGFX/BusSPI.h` |
| Colour TFT (SPI) | Want to use any pins / core has no SPI library | `TinyGFXBusSoftSPI` | `TinyGFX/BusSoftSPI.h` |
| Monochrome OLED (I2C) | Can connect to the hardware I2C pins | `TinyGFXBusI2C` | `TinyGFX/BusI2C.h` |
| Monochrome OLED (I2C) | Want to use any 2 pins | `TinyGFXBusSoftI2C` | `TinyGFX/BusSoftI2C.h` |

If in doubt, pick the hardware one (`BusSPI` / `BusI2C`). It is faster and needs fewer pins specified.

### Hardware buses: your sketch calls `begin()`

`TinyGFXBusSPI` and `TinyGFXBusI2C` take the core's `SPI` or `Wire`.
**TinyGFX calls neither `SPI.begin()` nor `Wire.begin()`.** Call it yourself in `setup()`,
before `lcd.begin()`.

```cpp
void setup() {
  SPI.begin();      // <- forget this and nothing appears
  lcd.begin();
}
```

To change pins or speed, use `SPI.begin(...)`, `Wire.begin(...)` and `Wire.setClock(...)`
as usual. TinyGFX never overrides those settings.

### Software buses: pass pin numbers

`TinyGFXBusSoftSPI` and `TinyGFXBusSoftI2C` drive the pins you give them themselves.
No `begin()` is needed. Those pins can't be used for anything else.

```cpp
TinyGFXBusSoftSPI bus(/*sck*/ 5, /*mosi*/ 6, /*dc*/ 3, /*cs*/ 4);
TinyGFXBusSoftI2C bus(/*sda*/ 8, /*scl*/ 9, /*address*/ 0x3C);
```

## 4. Wiring

### SPI colour TFTs

Pin labels on modules differ from maker to maker.

| Label on the module | Meaning | Connect to |
| --- | --- | --- |
| VCC | Power | 3.3V (5V is fine if the module supports it) |
| GND | Ground | GND |
| SCL / SCK / CLK | SPI clock | The board's SCK (any pin with software SPI) |
| SDA / MOSI / DIN | SPI data | The board's MOSI (any pin with software SPI) |
| DC / RS / A0 | Command / data select | Any pin |
| CS | Chip select | Any pin |
| RES / RST | Reset | Any pin |
| BL / BLK / LED | Backlight | 3.3V, or a pin to switch it on |

- Even if the pins say "SDA" and "SCL", an SPI module is not I2C.
- If the module has no CS pin, pass `-1` as the bus's `cs`.
- If there is no RST pin (or the module wires it up itself), pass `-1` as the panel's `rst`.
- TinyGFX doesn't touch the backlight pin. If you connect it to a pin,
  turn it on in your sketch with `digitalWrite(PIN_BL, HIGH)`.

### I2C monochrome OLEDs

| Label on the module | Connect to |
| --- | --- |
| VCC | 3.3V (5V is fine if the module supports it) |
| GND | GND |
| SDA | The board's SDA |
| SCL | The board's SCL |

- The address is usually `0x3C`, or `0x3D` if the jumper has been changed.
- I2C needs pull-up resistors. Most modules have them; if yours doesn't,
  pull SDA and SCL up to 3.3V with 4.7kΩ resistors.

## 5. Your first sketch

### Colour TFT (hardware SPI)

```cpp
#include <TinyGFX.h>
#include <TinyGFX/BusSPI.h>
#include <TinyGFX/panels/ST7789_240x240.h>

TinyGFXBusSPI bus(SPI, /*dc*/ 3, /*cs*/ 4);
TinyGFXPanelST7789_240x240 panel(bus, /*rst*/ 2);
TinyGFX lcd(panel);

void setup() {
  SPI.begin();
  lcd.begin();
  lcd.fillScreen(TFT_BLACK);
  lcd.drawRect(0, 0, lcd.width(), lcd.height(), TFT_WHITE);  // screen border
  lcd.fillCircle(120, 120, 60, TFT_CYAN);
}

void loop() {}
```

If you see a 1-pixel white border around the edge of the screen and a cyan circle in the middle, it works.

### Colour TFT (software SPI)

Only the bus line differs, and `SPI.begin()` is not needed. The drawing code is the same.

```cpp
#include <TinyGFX.h>
#include <TinyGFX/BusSoftSPI.h>
#include <TinyGFX/panels/ST7789_240x240.h>

TinyGFXBusSoftSPI bus(/*sck*/ 5, /*mosi*/ 6, /*dc*/ 3, /*cs*/ 4);
TinyGFXPanelST7789_240x240 panel(bus, /*rst*/ 2);
TinyGFX lcd(panel);

void setup() {
  lcd.begin();
  lcd.fillScreen(TFT_BLACK);
  lcd.fillCircle(120, 120, 60, TFT_CYAN);
}

void loop() {}
```

### Monochrome OLED (I2C)

An SSD1306 / SH1106 has two rules that colour panels don't.

1. **You provide a framebuffer.** For 128x64 it is 1,024 bytes. Write the size as
   `PanelClass::kBufferBytes` and you can't get it wrong.
2. **The screen doesn't change until you call `panel.display()`.** Drawing only writes to the
   buffer; `display()` sends everything that changed in one go.

```cpp
#include <TinyGFX.h>
#include <TinyGFX/BusI2C.h>
#include <TinyGFX/panels/SSD1306_128x64.h>

static uint8_t fb[TinyGFXPanelSSD1306_128x64::kBufferBytes];  // 1,024 bytes

TinyGFXBusI2C bus(Wire, /*address*/ 0x3C);
TinyGFXPanelSSD1306_128x64 panel(bus, fb);
TinyGFX lcd(panel);

void setup() {
  Wire.begin();
  lcd.begin();
  lcd.drawRect(0, 0, 128, 64, TFT_WHITE);
  lcd.fillCircle(64, 32, 20, TFT_WHITE);
  panel.display();   // this is when it appears on screen
}

void loop() {}
```

The drawing API is the same as for colour. A colour of 0 (`TFT_BLACK`) means off; anything else means on.

If you are short of RAM, you can also skip the 1,024-byte buffer and draw 8 rows at a time
([GUIDE_ADVANCED.md](GUIDE_ADVANCED.md#5-monochrome-oleds-with-less-ram)).
If all you show is text, `TinyGFXText` is the smallest option: no buffer and no font to prepare
([GUIDE_ADVANCED.md](GUIDE_ADVANCED.md#text-only-with-tinygfxtext); example: [OledText](../examples/OledText)).
For bigger characters there is `TinyGFXText16`, twice the height (example: [OledText16](../examples/OledText16)).

### Writing the panel class name only once

Including a panel header lets you refer to its class as `TINYGFX_PANEL`.
Then changing panels means editing just the include line.

```cpp
#include <TinyGFX/panels/SSD1306_128x64.h>

static uint8_t fb[TINYGFX_PANEL::kBufferBytes];
TINYGFX_PANEL panel(bus, fb);
```

In a sketch with two panels, `TINYGFX_PANEL` can't be used (it would be unclear which one it means).
Write the class names instead.

## 6. Drawing shapes

The top-left corner is `(0, 0)`; x grows to the right and y grows downwards.
`lcd.width()` and `lcd.height()` return the size with rotation taken into account.

```cpp
lcd.fillScreen(TFT_BLACK);                       // fill the whole screen
lcd.drawPixel(10, 10, TFT_WHITE);                // pixel
lcd.drawLine(0, 0, 100, 50, TFT_YELLOW);         // line
lcd.drawRect(10, 20, 80, 40, TFT_GREEN);         // rectangle outline (x, y, width, height)
lcd.fillRect(10, 70, 80, 40, TFT_BLUE);          // filled rectangle
lcd.drawCircle(160, 60, 30, TFT_RED);            // circle (centre x, y, radius)
lcd.fillCircle(160, 140, 30, TFT_MAGENTA);
lcd.drawRoundRect(10, 120, 80, 40, 8, TFT_CYAN); // rounded corners (second-to-last is the corner radius)
lcd.fillTriangle(120, 200, 150, 150, 180, 200, TFT_ORANGE);
```

Anything that goes off the screen is clipped automatically.

### Colours

These 16 colours are available: `TFT_BLACK` `TFT_WHITE` `TFT_RED` `TFT_GREEN` `TFT_BLUE`
`TFT_CYAN` `TFT_MAGENTA` `TFT_YELLOW` `TFT_ORANGE` `TFT_PINK` `TFT_NAVY` `TFT_DARKGREEN`
`TFT_MAROON` `TFT_PURPLE` `TFT_OLIVE` `TFT_DARKGREY`. Make any other colour with
`TinyGFX::color565(r, g, b)` (r, g and b are 0–255).

```cpp
const uint16_t SKY = TinyGFX::color565(100, 180, 255);
lcd.fillRect(0, 0, 50, 50, SKY);
```

### Orientation

```cpp
lcd.setRotation(1);   // 0..3. 1 and 3 are landscape
```

Each step turns the picture 90 degrees clockwise. If it is upside down, use 3 instead of 1, or 1 instead of 3.

## 7. Drawing text

**TinyGFX contains no fonts.** To draw text, make one font file and put it in your
sketch folder.

### Making a font

The easiest way is [TinyGFXBuilder](https://tanakamasayuki.github.io/TinyGFX/), which runs in the browser. There is nothing to install.

1. In "Panel", pick your panel and enter the pin numbers
2. In "Fonts", choose the card of a typeface. You can change the size and the characters it holds later
3. In "Code", save the `.ino` and open it in the Arduino IDE

It is a sketch with the panel set up and the font in it, showing one line of text. Add the rest of your drawing to
`setup()` and `loop()`. The font has a name such as `fontBody`; use it with `lcd.setFont(&fontBody)`.

**To add a font to a sketch you already have**, make it as a `.h` file.
If you have [Node.js](https://nodejs.org/) installed, this one line makes a font with letters, digits and symbols.

```sh
npx lgfx-font-tool build --font lgfxJapanGothic_12 --sets ascii --format cellfont --out my_font.h --name myFont
```

If you also need Japanese, list the characters you use in `--chars`. Only those characters go in, so the font stays small.

```sh
npx lgfx-font-tool build --font lgfxJapanGothic_12 --sets ascii --chars "温度湿度設定" --format cellfont --out my_font.h --name myFont
```

Put the resulting `my_font.h` in the same folder as your sketch (`.ino`).
Details and other methods are in [FONTS.md](FONTS.md).

### Drawing it

```cpp
#include <TinyGFX.h>
#include <TinyGFX/FontCell.h>   // font reader (CellFont format)
#include "my_font.h"            // the font you made

static const TinyGFXFontRef font = {&myFont, &tinygfxFontCellOps};

void setup() {
  // ... bus, panel and lcd.begin() as above
  lcd.setFont(&font);
  lcd.setTextColor(TFT_WHITE);
  lcd.drawString("Hello", 10, 10);
  lcd.drawString("温度 23℃", 10, 30);   // write UTF-8 as is
}
```

The example [HelloWorld](../examples/README.md#helloworld) puts text in a navy rectangle.

![The screen of HelloWorld](images/examples/HelloWorld.png)

- The `y` in `drawString` is the **top of the text**.
- Until you call `setFont`, drawing text shows nothing.

### Common text features

```cpp
lcd.setTextColor(TFT_YELLOW);              // draw only the text (background left as is)
lcd.setTextColor(TFT_YELLOW, TFT_BLACK);   // fill the background too; for updating numbers in place
lcd.setTextSize(2);                        // 2x (integer scaling)
lcd.drawCenterString("OK", lcd.width() / 2, 100);   // centre on x
lcd.drawRightString("123", lcd.width() - 4, 120);   // align the right edge
int16_t w = lcd.textWidth("Hello");        // width when drawn
int16_t h = lcd.fontHeight();              // height of one line
```

For a number that changes often, drawing over it with a background colour flickers less
than erasing it and drawing again.

```cpp
char buf[8];
snprintf(buf, sizeof buf, "%d", count);
lcd.setTextColor(TFT_WHITE, TFT_BLACK);
lcd.drawString(buf, 10, 50, 60);           // 60: how wide the longest value is
```

With the `60` at the end, what a shorter value no longer covers is filled with the background too, so nothing
of the old one is left. `drawCenterString` and `drawRightString` take it the same way.

### Using `print`

To write the same way as `Serial.print`, use `TinyGFXPrint` instead of `TinyGFX`.

```cpp
#include <TinyGFX/Print.h>

TinyGFXPrint lcd(panel);

lcd.setCursor(0, 0);
lcd.println("count:");
lcd.println(42);
```

Decimals such as `print(1.5)` print too. On a CH32V003 they take about 0.8 KB more flash than integers.
Whether `printf` is available depends on the board's core.

## 8. Troubleshooting

| Symptom | Check first |
| --- | --- |
| Nothing appears | With a hardware bus: did you call `SPI.begin()` / `Wire.begin()`? With an SSD1306 / SH1106: did you call `panel.display()`? |
| Nothing appears | Did `lcd.begin()` return `true`? (`false` means the buffer was given wrongly) |
| Nothing appears (I2C) | The address (`0x3C` / `0x3D`) and the pull-ups |
| Nothing appears (SPI) | The DC, CS and RST pin numbers, and power to the backlight |
| Black and white or colours are inverted | `panel.invertDisplay(true)` (or `false`) after `lcd.begin()` |
| Red and blue are swapped | `panel.setRgbOrder(false)` (or `true`) |
| Picture shifted by a few pixels, garbage at the edge | Wrong panel chosen. Try another header of the same size |
| No text appears | Did you call `setFont`? Does the font contain those characters? |

For a table that goes from symptom to fix, see [PANEL_TUNING.md](PANEL_TUNING.md).

## 9. What to read next

- Examples: [examples/](../examples/README.md)
- Getting rid of flicker, saving RAM, speeding up: [GUIDE_ADVANCED.md](GUIDE_ADVANCED.md)
- Making whole screens in the browser: [BUILDER.md](BUILDER.md)
- Making fonts: [FONTS.md](FONTS.md)
- Drawing images: [IMAGES.md](IMAGES.md)
- The full API: [API.md](API.md)
