# examples

> 日本語: [README.ja.md](README.ja.md)

| Example | What it shows | Added on CH32V003 (flash / RAM) |
| --- | --- | --- |
| [HelloWorld](HelloWorld) | A rectangle and some text. Start here | +3.3 KB / +76 B |
| [Shapes](Shapes) | Every shape, plus clipping | +5.0 KB / +76 B |
| [FlickerFree](FlickerFree) | Strip drawing to get rid of flicker | +3.3 KB / +612 B |
| [HardwareSPI](HardwareSPI) | The hardware SPI version | (not usable on cores without an SPI library) |
| [OledI2C](OledI2C) | An I2C monochrome OLED (SSD1306) | +4.0 KB / +1.1 KB |
| [OledText](OledText) | Text only on a monochrome OLED. No buffer, font built in (`TinyGFXText`) | +1.8 KB / +40 B |
| [OledText16](OledText16) | Big digits and small labels on one screen (`TinyGFXText16` with `TinyGFXText`) | +3.1 KB / +56 B |
| [OledTextGraph](OledTextGraph) | Text above (`TinyGFXText`), a graph below (`TinyGFX` with a 5-page band) | +4.3 KB / +0.9 KB |
| [M5StackBasic](M5StackBasic) | M5Stack Core / BASIC only. Try it with no wiring | — |

Features you don't use are not put in flash, so the cost differs from example to example.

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
