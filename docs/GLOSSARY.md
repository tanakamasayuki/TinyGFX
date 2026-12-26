# Glossary

> 日本語: [GLOSSARY.ja.md](GLOSSARY.ja.md)

What the terms in TinyGFX's documents and code mean. Class names in the code follow these terms.

## 1. What the sketch chooses

The sketch writes class names for only two things: the **bus** and the **panel**.

### Bus

**What carries the bytes to the panel.** SPI or I2C, and which pins.

Buses are divided not by "hardware or software" but by **what you pass in**.

| Kind | What you pass | Who initializes it | Classes |
| --- | --- | --- | --- |
| **Peripheral bus** | The core's `SPIClass&` / `TwoWire&` | The sketch | `TinyGFXBusSPI` / `TinyGFXBusAsyncSPI` / `TinyGFXBusI2C` |
| **Pin bus** | Pin numbers | TinyGFX | `TinyGFXBusSoftSPI` / `TinyGFXBusSoftI2C` / `TinyGFXBusDmaSPI` / `TinyGFXBusQSPI` / `TinyGFXBusSoftQSPI` |

- A peripheral bus **belongs to the sketch**. TinyGFX doesn't initialize it and drives only the
  DC and CS pins. The same bus can be shared with other devices.
- A pin bus **belongs to TinyGFX**. TinyGFX drives the pins you give it,
  so they can't be used for anything else. `TinyGFXBusDmaSPI` and `TinyGFXBusQSPI` drive them with an SPI controller of the ESP32.
- The "Soft" in `TinyGFXBusSoftSPI` means "TinyGFX drives the pins itself". Even if the `SPI`
  you pass to `TinyGFXBusSPI` is implemented in software inside the core, it counts as a
  peripheral bus.

### Panel

**The display you bought.** Something like "a 0.96-inch 128x64 I2C OLED".

Panels are named by controller and dimensions, e.g. `TinyGFXPanelSSD1306_128x64`.
You include one header (`TinyGFX/panels/SSD1306_128x64.h`) to use it.

Even with the same controller, different glass means a different panel (the dimensions,
offsets and COM wiring change).

## 2. Internal layers

The sketch never writes these class names, but the documents use them to refer to layers.

### Target

**Where drawing hands its pixels.** Something that accepts a rectangular window and a run of
pixels (`TinyGFXTarget`). The `x` in `TinyGFX lcd(x)`.

A panel is a target, but so is a RAM buffer (`TinyGFXMemoryTarget`). Tiled drawing
(`TinyGFXTileCanvas`) works by putting a RAM target in front of the panel.

### Protocol

**The command scheme used to send a picture to the panel.** There are two.

| Protocol | What it is | Drivers |
| --- | --- | --- |
| **DCS** | Set a window, then send pixels. MIPI DCS `0x2A` (column), `0x2B` (row), `0x2C` (write). Colors are RGB565 | ST7789 / ST7735 / ST7796 / ILI9341 / ILI9342 / ILI9342E / GC9A01 / JD9853 |
| **Page** | One byte is 8 vertical pixels. Keeps a frame buffer and sends it with `display()` | SSD1306 / SH1106 |

Most new controllers fit one of the two, so adding one barely grows the library code.
The implementations are `TinyGFXDriverDcs` / `TinyGFXDriverPaged`.

### Driver

**The controller IC.** ST7789, SSD1306, SH1106 and so on (`TinyGFXDriverST7789` etc.).
The shared part of the protocol plus that IC's initialization and quirks.

Same protocol but a different way of sending means a different driver. SSD1306 and SH1106 both
use the page protocol, but SH1106 has no range-setting command and sets the write position page by page.

### How the layers stack

```
Sketch
  ↓ chooses
Bus ────────── how bytes are carried
  ↓
Panel ──────── what you bought (a set of values such as dimensions)
  ↓ made of
Driver ─────── which IC (code)
  ↓ implements
Protocol ───── which command scheme (code)
  ↓ satisfies
Target ─────── accepts windows and pixels
  ↑
Drawing (TinyGFX)
```

## 3. Panel settings

### Preset

**The set of values a panel header holds.** Shipped with the library.

Why panel presets are shipped when fonts aren't:

| | Fonts | Panel presets |
| --- | --- | --- |
| Size | Hundreds to thousands of bytes | About 30 bytes (0 if unused) |
| Decided by | The characters the sketch uses | The product you bought |
| If not shipped | Choosing your characters takes the same effort anyway | You can't get your first panel working |

### No double include

Including two panel headers for the same driver stops the build with `#error`. Otherwise the
second would be silently ignored and the second panel would be drawn with the first one's values.
Panels with different drivers (a TFT and an OLED) can both be included.

### Values decided per panel

Most values can be computed from the dimensions or are fine at the controller's reset value.

**Page protocol (SSD1306 / SH1106)**

| Item | Command | How it's decided |
| --- | --- | --- |
| Multiplex ratio | `0xA8` | Height − 1 |
| Column offset | — | Computed assuming the glass is centered in memory. Specified only for variants where it isn't |
| **COM pin configuration** | `0xDA` | **Decided per panel.** `0x12` (Alternative) or `0x02` (Sequential) |
| Precharge | `0xD9` | Reset value `0x22` |
| VCOMH | `0xDB` | Reset value `0x20` |
| Clock divide | `0xD5` | Reset value `0x80` |

**DCS (ST7789 / ILI934x etc.)**

| Item | Command | How it's decided |
| --- | --- | --- |
| Memory size | — | Per controller (240x320, etc.) |
| Origin offset | Added to `0x2A` / `0x2B` | Per module |
| Color order RGB / BGR | Bit 3 of `0x36` | Glass wiring |
| Inversion | `0x21` / `0x20` | Panel characteristic (IPS is often inverted) |
| Mirror X / Y | Bits 6 / 7 of `0x36` | Module orientation |

## 4. Hardware terms

| Term | Meaning |
| --- | --- |
| **GRAM** | The controller's image memory. It can be larger than the glass (e.g. 240x320 GRAM behind 135x240 glass), which is why an origin offset is needed |
| **MADCTL** | DCS `0x36`. Encodes rotation, mirroring and color order in one byte. TinyGFX rotates with it |
| **Multiplex ratio** | The number of COM lines the OLED scans. Effectively the height |
| **COM pin configuration** | The order of COM lines on the OLED glass. Sequential or Alternative; getting it wrong gives stripes on every other line |
| **Page** | The memory unit of a monochrome OLED: 1 row across × 8 pixels down |
| **Tab** | The habit of naming ST7735 module variants by the color of the pull tab on the protective film. TinyGFX doesn't use it and names variants by dimensions and differences (`_Offset24`, etc.) |

## 5. Other

| Term | Meaning |
| --- | --- |
| **Drawing (core)** | The `TinyGFX` class. Has no virtual functions |
| **Tiled drawing** | `TinyGFXTileCanvas`. Splits the screen into horizontal bands and draws and sends them one at a time through a small RAM buffer. Prevents flicker |
| **Price tag** | How many bytes of flash an API adds when you use it. Measured on the reference board |
| **Reference board** | CH32V003 (16KB flash / 2KB RAM). The yardstick for size decisions. The core is ch32-riscv-ug's ArduinoCore-CH32RV (`ch32-riscv-ug:ch32rv:CH32V003`, menus at their defaults) |
| **CellFont** | TinyGFX's main font format. The spec lives in LGFXFontToolJs |
| **Decoder** | Code that reads font or image data and draws it. One per format |
