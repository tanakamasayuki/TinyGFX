# examples

> 日本語: [README.ja.md](README.ja.md)

| Example | What it shows | Added on CH32V003 (flash / RAM) |
| --- | --- | --- |
| [HelloWorld](HelloWorld) | A rectangle and some text. Start here | +2.8 KB / +80 B |
| [Shapes](Shapes) | Every shape, plus clipping | +3.4 KB / +56 B |
| [FlickerFree](FlickerFree) | Strip drawing to get rid of flicker | +2.7 KB / +616 B |
| [HardwareSPI](HardwareSPI) | The hardware SPI version | +2.7 KB / +112 B |
| [OledI2C](OledI2C) | An I2C monochrome OLED (SSD1306) | +5.6 KB / +1.2 KB |
| [OledText](OledText) | Text only on a monochrome OLED. No buffer, font built in (`TinyGFXText`) | +4.5 KB / +180 B |
| [OledText16](OledText16) | Big digits and small labels on one screen (`TinyGFXText16` with `TinyGFXText`) | +5.8 KB / +200 B |
| [OledTextGraph](OledTextGraph) | Text above (`TinyGFXText`), a graph below (`TinyGFX`, `render` over a range of pages) | +6.3 KB / +496 B |
| [BuilderDisplay](BuilderDisplay) | A screen made in [TinyGFXBuilder](../docs/BUILDER.md): updating values, and drawing directly in a reserved area | +5.7 KB / +92 B |
| [M5StackBasic](M5StackBasic) | M5Stack Core / BASIC only. Try it with no wiring | — |

Features you don't use are not put in flash, so the cost differs from example to example. The cost is over an empty
sketch, and the I2C examples (Oled...) include what sending over `Wire` takes (about 2.5 KB).

## Wiring

Every example sets its pins at the top. Change them to match your wiring.

| Signal | Role |
| --- | --- |
| SCK / MOSI | SPI. Not set in the hardware SPI example (the board's default pins are used) |
| DC | Switches between command and data |
| CS | Chip select. `-1` if there is no pin for it |
| RST | Reset. `-1` if there is no pin for it |

Wiring is explained in detail in [GUIDE_BEGINNER.md](../docs/GUIDE_BEGINNER.md#4-wiring).

## No wiring: M5StackBasic

[M5StackBasic](M5StackBasic) is for M5Stack Core / BASIC only and needs no wiring.
It puts the screen border, colour order, text orientation and shapes on one screen,
and shows on the screen and over serial how to fix anything that comes out wrong.

```sh
arduino-cli compile --profile m5stack -u -p /dev/ttyUSB0 examples/M5StackBasic
```

## Fonts

TinyGFX contains no fonts, so the examples that draw text include `tgfx_clock.h`.
It is a font of just 13 characters — the digits, `:`, `.` and space (71 bytes of data) —
made with this command:

```sh
npx lgfx-font-tool build --font lgfxJapanGothic_8 --chars ':. ' --sets digits --format cellfont --out tgfx_clock.h --name tgfxClock
```

To show other characters, make a font as described in [FONTS.md](../docs/FONTS.md) and swap it in.

## sketch.yaml

Each example's `sketch.yaml` contains build profiles for CH32V003, Uno, ESP32 and others.

```sh
arduino-cli compile --profile uno examples/Shapes
```
