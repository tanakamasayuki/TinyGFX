# TinyGFX

> 日本語: [README.ja.md](README.ja.md)

**The drawing API you know from Arduino graphics libraries, in a library small enough
for an MCU with 16 KB of flash and 2 KB of RAM.**

The same drawing code runs on SPI colour TFTs (ST7789 / ST7735 / ILI9341 and others)
and on I2C monochrome OLEDs (SSD1306 / SH1106).

```cpp
#include <TinyGFX.h>
#include <TinyGFX/BusSPI.h>
#include <TinyGFX/panels/ST7789_240x240.h>

TinyGFXBusSPI bus(SPI, /*dc*/ 3, /*cs*/ 4);
TinyGFXPanelST7789_240x240 panel(bus, /*rst*/ 2);
TinyGFX lcd(panel);

void setup() {
  SPI.begin();          // the sketch sets up the bus
  lcd.begin();
  lcd.fillScreen(TFT_BLACK);
  lcd.fillCircle(120, 120, 60, TFT_CYAN);
}
void loop() {}
```

| [BuilderDisplay](examples/README.md#builderdisplay) | [Shapes](examples/README.md#shapes) | [BuilderScreens](examples/README.md#builderscreens) (OLED) |
| --- | --- | --- |
| ![An indoor monitor](docs/images/examples/BuilderDisplay.png) | ![Shapes as outlines and filled](docs/images/examples/Shapes.png) | ![The temperature now, on an OLED](docs/images/examples/BuilderScreens.png) |

## Features

| | |
| --- | --- |
| **Features you don't use cost 0 bytes** | A sketch that only calls `fillScreen` contains no circle or text code. Tests check this by inspecting the symbols in the binary |
| **Small** | On a CH32V003, using everything — shapes, text and images — adds **+5.1 KB / +80 B RAM** over an empty sketch |
| **No framebuffer needed** | Drawing goes straight to the screen. A small strip buffer is there only for when you want to get rid of flicker |
| **No dynamic allocation** | No `malloc`, `new` or `String`. Your sketch supplies the buffers |
| **Never initialises the bus for you** | It calls neither `SPI.begin()` nor `Wire.begin()`. The pins and speed you set are left alone, and the bus can be shared with an SD card or other devices |
| **Needs only the standard Arduino API** | Code for one chip is found in a few buses, where it makes them faster. Every other board gets the standard API, so it works on most boards that run Arduino |
| **Panels are presets** | Include the one header for the panel you bought, and its size and offsets are already set |

## What it can do

- Shapes: pixels, lines, rectangles, circles, rounded rectangles, triangles (outline and filled), clipping, rotation
- Text: UTF-8 strings, any characters including Japanese, integer scaling, background colour, centre and right alignment, `print` / `printf`
- Images: RGB565 arrays, 1bpp icons, compressed images made with the converter tool (with transparency)
- Flicker-free drawing: `TinyGFXTileCanvas` draws the screen in strips
- Off-screen drawing: `TinyGFXMemoryTarget` draws into a RAM buffer, then copies it to the screen
- Text-only mode: `TinyGFXText` puts text on a monochrome OLED with no buffer and no font to prepare (a built-in 5x8 font with special symbols; about +1.5 KB on a CH32V003). `TinyGFXText16` is the same at twice the height (7x16), and the two mix

**No font data is included.** You make a font containing only the characters you need
with [LGFXFontToolJs](https://github.com/tanakamasayuki/LGFXFontToolJs) and put it in
your sketch ([docs/FONTS.md](docs/FONTS.md)).

**[TinyGFXBuilder](https://tanakamasayuki.github.io/TinyGFX/)** sets up the panel, the fonts and the screen layout in your browser and
writes one sketch that runs as it is. It is useful for the panel and fonts alone, too ([how to use it](docs/BUILDER.md)).

## Supported hardware

### Panels

<!-- BEGIN PANEL TABLE -->
| Driver | Kind | Panels (`TinyGFX/panels/<driver>_<size>.h`) |
| --- | --- | --- |
| **ST7789** | Colour (RGB565) | `240x240` / `135x240` / `240x320` / `240x280` / `170x320` / `172x320` |
| **ST7735** | Colour (RGB565) | `128x160` / `128x160 (FlushRgb)` / `128x128` / `80x160` / `80x160 (Offset24)` |
| **ST7796** | Colour (RGB565) | `320x480` |
| **ILI9341** | Colour (RGB565) | `240x320` |
| **ILI9342C** | Colour (RGB565) | `320x240` |
| **ILI9342E** | Colour (RGB565) | `320x240` |
| **GC9A01** | Colour (RGB565) | `240x240` |
| **JD9853** | Colour (RGB565) | `240x240` |
| **SSD1306** | Monochrome (1bpp) | `128x64` / `128x64 (SeqCom)` / `128x32` / `96x16` / `96x40` / `72x40` / `64x48` / `64x32` / `48x64` |
| **SH1106** | Monochrome (1bpp) | `128x64` |
<!-- END PANEL TABLE -->

There are drivers for these panels, too. You write the pins and the size yourself. **None of them has been checked on hardware yet.**

| Driver | Kind | For example |
| --- | --- | --- |
| [SSD1681 / JD79653A / SSD1677](docs/API.md#e-paper) | Black and white e-paper | 1.54 inch 200x200 (M5Stack CoreInk and others), 4.26 inch 800x480 |
| [IT8951](docs/API.md#e-paper-sixteen-greys-it8951) | E-paper with sixteen greys | 960x540 (M5Stack Paper) |
| [CO5300](docs/API.md#amoled-co5300-qspi) | AMOLED (RGB565) | 468x468 (M5Stack StopWatch) |

### Buses

| Bus | Header | When to use |
| --- | --- | --- |
| Hardware SPI | `TinyGFX/BusSPI.h` | The usual choice. Pass the core's `SPI` |
| Software SPI | `TinyGFX/BusSoftSPI.h` | Any 4 pins you like. For cores without an SPI library |
| I2C | `TinyGFX/BusI2C.h` | SSD1306 / SH1106 OLEDs. Pass the core's `Wire` |
| Software I2C | `TinyGFX/BusSoftI2C.h` | Any 2 pins you like |
| SPI sent by DMA | `TinyGFX/BusAsyncSPI.h` (CH32), `TinyGFX/BusDmaSPI.h` (ESP32) | [Bands with two buffers](docs/API.md#tinygfxdmacanvas-tinygfxdmacanvash), to draw the next while one is sent |
| QSPI | `TinyGFX/BusQSPI.h` | AMOLED panels with four data lines. ESP32 only |
| Software QSPI | `TinyGFX/BusSoftQSPI.h` | The same on every microcontroller |

### Boards

The library declares `architectures=*` and needs only the standard Arduino API.

| What has been checked | Boards |
| --- | --- |
| Display confirmed on real hardware | M5Stack BASIC (ESP32 + ILI9342C, hardware SPI), WeAct CH32X035 (SH1106 128x64, I2C), ppvision CH32X035 (ST7735 80x160, hardware SPI) |
| Build and size tested on every run | CH32V003, Arduino Uno R3, ESP32 |
| Drawing tested pixel by pixel on every run | Host (an environment that runs Arduino sketches on a PC) |

For the other panel and bus combinations, the host tests check the bytes sent and the
picture drawn. Reports of what did or didn't work on real hardware are welcome.

## Installation

Search for **TinyGFX** in the Arduino IDE Library Manager and install it.
With arduino-cli:

```sh
arduino-cli lib install TinyGFX
```

You can also download the ZIP from [Releases](https://github.com/tanakamasayuki/TinyGFX/releases)
on GitHub and install it with "Add .ZIP Library" in the Arduino IDE.

## Documentation

| What you want to read | Document |
| --- | --- |
| **Getting started** (wiring, first picture, text, troubleshooting) | [docs/GUIDE_BEGINNER.md](docs/GUIDE_BEGINNER.md) |
| **Going further** (flicker, saving space, speed, your own bus or panel) | [docs/GUIDE_ADVANCED.md](docs/GUIDE_ADVANCED.md) |
| **Set up the panel, fonts and screens in a browser** (TinyGFXBuilder) | [docs/BUILDER.md](docs/BUILDER.md) |
| **Making fonts** | [docs/FONTS.md](docs/FONTS.md) |
| **Making images** | [docs/IMAGES.md](docs/IMAGES.md) |
| Picture shifted, wrong colours, nothing on screen | [docs/PANEL_TUNING.md](docs/PANEL_TUNING.md) |
| The full API and the flash cost of each call | [docs/API.md](docs/API.md) |
| Terms (bus, panel, driver…) | [docs/GLOSSARY.md](docs/GLOSSARY.md) |
| Why it is designed this way | [docs/DESIGN.md](docs/DESIGN.md) |
| Developing and testing the library, adding panels | [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md) |
| Example sketches | [examples/](examples/README.md) |

## License

MIT. See [LICENSE](LICENSE). The initialization values of the GC9A01, JD9853, ILI9342E and JD79653A drivers come from
[LovyanGFX](https://github.com/lovyan03/LovyanGFX) and are under its BSD license: [LICENSE-LovyanGFX.txt](LICENSE-LovyanGFX.txt).
The digits in `tgfx_clock.h` of three examples are from /efont/, BSD-style too: [LICENSE-efont.txt](LICENSE-efont.txt).
