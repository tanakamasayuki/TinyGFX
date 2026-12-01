# Making fonts

> 日本語: [FONTS.ja.md](FONTS.ja.md)

**TinyGFX ships without a single byte of font data.** You build a font for each sketch, containing
**only the characters you use**. Digits for a clock take a few hundred bytes; all of ASCII is
around 1KB.

Fonts are made with [LGFXFontToolJs](https://github.com/tanakamasayuki/LGFXFontToolJs). It has a
command-line CLI and pages you use in a browser.

## 1. How it works

Drawing text takes two things.

| | What it is | Where it lives |
| --- | --- | --- |
| **Font data** | An array of glyph shapes | The `.h` the tool writes. Put it in your sketch folder |
| **Reader (decoder)** | Code that reads the data and draws it | TinyGFX's `TinyGFX/FontCell.h` or `TinyGFX/FontU8g2.h` |

In your sketch, pair the two in a `TinyGFXFontRef` and pass it to `setFont()`.

```cpp
#include <TinyGFX.h>
#include <TinyGFX/FontCell.h>   // reader
#include "my_font.h"            // data

static const TinyGFXFontRef font = {&myFont, &tinygfxFontCellOps};

lcd.setFont(&font);
```

A reader you don't include takes no flash.

## 2. Choosing a format

There are two readers. Both are about 0.7–1KB, so they cost about the same. The difference is in
**the size of the data**.

| Format | Best for | Made with |
| --- | --- | --- |
| **CellFont** (`FontCell.h`) | 16 pixels tall or less, or few characters (clock digits, etc.) | CLI |
| **u8g2** (`FontU8g2.h`) | Taller than 16 pixels *and* many characters | CLI, browser Generator / Converter |

Measured examples (data size in bytes):

| Contents | CellFont | u8g2 |
| --- | ---: | ---: |
| ASCII 95 chars, 8 px | 408 | — |
| ASCII 95 chars, 12 px | 883 | — |
| ASCII 95 chars, 16 px | 1,548 | **1,282** |
| 2,473 chars for a Japanese UI, 12 px | **53,026** | 59,629 |
| 15 clock characters, 24 px | **430** | — |

If unsure, use CellFont, and compare with u8g2 only when you need more than ASCII at a large size.
To compare, build both formats with the same characters and look at the `Data :` line in each
generated header.

You can use both formats in one sketch (both readers are linked in).

## 3. Using the CLI (recommended)

If you have [Node.js](https://nodejs.org/), you can run it with `npx` without installing anything.

```sh
npx lgfx-font-tool build --font lgfxJapanGothic_12 --sets ascii --format cellfont --out my_font.h --name myFont
```

Put the resulting `my_font.h` in the same folder as your sketch (`.ino`).

### Building the command

Give `build` one each of **source typeface**, **characters** and **output**.

#### Source typeface (pick one)

| Option | Meaning |
| --- | --- |
| `--font <name>` | A bitmap font bundled with the tool. The size is part of the name |
| `--google "<family>"` | A Google Fonts family (SIL OFL / Apache licensed only). Needs `--em` |
| `--ttf <file or URL>` | A local TTF / OTF / WOFF. Needs `--em`. Check the licence yourself |
| `--input <file>` | Convert an existing bitmap font (BDF, u8g2, Adafruit GFX C source, etc.) |

Main names for `--font`:

| Name | Meaning |
| --- | --- |
| `lgfxJapanGothic_8` to `_40` (steps of 4) | Japanese Gothic (from IPA fonts). Names with `P` are proportional (`lgfxJapanGothicP_16`, etc.) |
| `lgfxJapanMincho_8` to `_40` | Japanese Mincho. `P` versions too |
| `efontJA_10` / `_12` / `_14` / `_16` / `_24` | efont Japanese. Also `_b` (bold), `_i` (italic) and `_bi`. Same for `efontCN` / `efontTW` / `efontKR` |
| `FreeSans9pt7b` etc. | Adafruit GFX FreeFonts (Sans / Serif / Mono, 9, 12, 18, 24pt) |
| `Font0` / `Font2` / `Font4` etc. | TFT_eSPI's standard fonts |

For `--google` / `--ttf`, `--em <pixels>` is the text size: full-width characters advance by exactly
this amount. The line height comes out slightly larger, so if you have a height limit, add something
like `--max-height 16` to stop with an error when it's exceeded.

#### Characters (can be combined)

| Option | Example | Meaning |
| --- | --- | --- |
| `--chars "<text>"` | `--chars "温度設定 ℃"` | Exactly the characters written |
| `--sets <ID,...>` | `--sets ascii,hiragana` | Named character sets |
| `--template <ID>` | `--template clock` | Ready-made combinations for common uses |
| `--charset <file>` | `--charset chars.txt` | A file listing characters |

Main `--sets`:

| ID | Contents | Count |
| --- | --- | ---: |
| `digits` | 0–9 | 10 |
| `ascii` | Letters, digits and symbols (space to `~`) | 95 |
| `latinExt` | Accented Latin letters | 96 |
| `hiragana` / `katakana` / `katakanaHalf` | Hiragana, katakana, half-width kana | 91 / 95 / 63 |
| `jaPunct` | Japanese punctuation and brackets | 31 |
| `hanJaG1` to `hanJaG6` | Kanji taught in grades 1–6 of Japanese primary school (cumulative) | 80 to 1,026 |
| `hanJa1` / `hanJa2` | JIS level 1 / level 2 kanji | 2,139 / 3,002 |
| `symUnits` / `symMath` / `symArrows` | Units, maths symbols, arrows | 44 / 41 / 22 |

`--template` includes `clock`, `clockJa`, `sensor`, `latinUi`, `japaneseUi`, `japaneseFull` and
others. This command prints the full list with character counts:

```sh
npx lgfx-font-tool charset --list
```

A `--charset` file has one entry per line: characters written as is, `@ascii` (a set ID), or
`U+00B0-U+00B1` (a range). Lines starting with `#` are comments.

#### Output

| Option | Meaning |
| --- | --- |
| `--format cellfont` | Output CellFont (read with `FontCell.h`) |
| `--format u8g2 --no-wrapper` | Output only the u8g2 data array (read with `FontU8g2.h`). **Don't forget `--no-wrapper`** |
| `--out <file>.h` | Output file |
| `--name <name>` | C variable name. Derived from the file name if omitted |
| `--target avr` | Optimise the size for AVR such as the Uno (CellFont only; the default targets 32-bit MCUs) |

### Examples

```sh
# Clock (digits, : . and space)
npx lgfx-font-tool build --font lgfxJapanGothic_24 --template clock --format cellfont --out clock_font.h --name clockFont

# Alphanumeric UI
npx lgfx-font-tool build --font lgfxJapanGothic_12 --sets ascii --format cellfont --out ui_font.h --name uiFont

# Only the characters used in Japanese messages
npx lgfx-font-tool build --font lgfxJapanGothic_12 --sets ascii --chars "温度湿度設定完了エラー℃" --format cellfont --out jp_font.h --name jpFont

# Large digits from Google Fonts
npx lgfx-font-tool build --google "Noto Sans JP" --em 32 --sets digits --chars ".:-" --format cellfont --out big_digits.h --name bigDigits

# All of ASCII at a large size (u8g2 is often smaller)
npx lgfx-font-tool build --font lgfxJapanGothic_24 --sets ascii --format u8g2 --no-wrapper --out ascii24.h --name ascii24
```

### Checking the result

- `--preview sheet.png` writes an image of every character; add `--preview-text "温度 23℃"` to also
  get a sample image of that string.
- Each run prints the character count, line height and file size. The size of the data itself is on
  the `Data :` line of the generated header.
- Asking for a character the source doesn't have stops with an error. Add `--allow-missing` to skip
  missing characters and carry on, or `--fallback "google:Noto Sans JP"` to fill them from another
  typeface.

### Rebuilding

The top of the generated header records the command that built it (the `Rebuild with:` line). To
add characters, extend that command's `--chars` (or similar) and run it again.

To pin the tool version, write it in: `npx lgfx-font-tool@3.0.0 build ...`. With `--pin-version`,
the version also goes into the `Rebuild with:` line.

## 4. Using the browser

If you'd rather not install Node.js, you can use the browser pages. **They output u8g2 format**
(the browser pages don't produce CellFont).

### Generator — from TTF or Google Fonts

<https://tanakamasayuki.github.io/LGFXFontToolJs/generator.html>

1. Under **Typeface**, choose `Google Fonts` or `Local file` (TTF / OTF / WOFF)
2. Under **Size & name**, set `Em size (px)` and `Font name (C identifier)`
3. Under **Characters**, enter the characters you need (list them in `Extra characters`, ranges in `Extra ranges`)
4. Under **Generate**, set `Output format` to **`u8g2 (uint8_t[])`** and press `Generate font`
5. Save with `Download .h` and put it in your sketch folder

`u8g2 (lgfx::U8g2font)` is for LovyanGFX and doesn't work with TinyGFX.

### Converter — converting an existing font

<https://tanakamasayuki.github.io/LGFXFontToolJs/converter.html>

Load a font file such as BDF, u8g2 or Adafruit GFX (a `GFXfont` C header), choose
**`C header (u8g2, uint8_t[])`** under `Target`, and `Download`.

To convert to CellFont, or to cut down the characters, use the CLI's `--input`.

```sh
npx lgfx-font-tool build --input MyFont.bdf --sets ascii --format cellfont --out my_font.h --name myFont
```

### Other pages

| Page | What it does |
| --- | --- |
| [Viewer](https://tanakamasayuki.github.io/LGFXFontToolJs/viewer.html) | Type a string and compare the fonts bundled with the tool |
| [Inspector](https://tanakamasayuki.github.io/LGFXFontToolJs/inspector.html) | See which characters a font contains, and check a string for characters it can't draw |

## 5. Using it in a sketch

### CellFont

```cpp
#include <TinyGFX.h>
#include <TinyGFX/FontCell.h>
#include "my_font.h"

static const TinyGFXFontRef font = {&myFont, &tinygfxFontCellOps};
```

CellFont data is a struct, so pass it **with `&`**.

### u8g2

```cpp
#include <TinyGFX.h>
#include <TinyGFX/FontU8g2.h>
#include "ascii24.h"

static const TinyGFXFontRef font = {ascii24, &tinygfxFontU8g2Ops};
```

u8g2 data is an array, so pass it **without `&`**.

Ready-made fonts from the U8g2 library (`u8g2_font_6x10_tf`, etc.) also work as is once you extract
the array. The u8g2 distribution has one C source file per font in
`tools/font/build/single_font_files/`. Define `U8G2_FONT_SECTION` before including it.

```cpp
#define U8G2_FONT_SECTION(name) TINYGFX_FONT_PROGMEM
#include "u8g2_font_6x10_tf.h"   // u8g2's .c turned into a header

static const TinyGFXFontRef font = {u8g2_font_6x10_tf, &tinygfxFontU8g2Ops};
```

Check each font's licence in the comment at the top of its file.

### Where to include things

- **Include TinyGFX.h first.** A CellFont header stops with an error if its types are missing.
- A font header defines a `static const` array. **Include it from only one `.ino` / `.cpp`.**
  Including it from several files duplicates the data.
- On AVR (Uno, etc.) the data must be in PROGMEM; headers from the tool already do this. Don't
  remove the attribute by hand.

## 6. Text position and size

```cpp
lcd.drawString("Hello", x, y);   // y is the top of the line
```

- `y` is the top of the line, not the baseline (the line the characters sit on).
- `lcd.fontHeight()` is the height of one line (including the `setTextSize` factor);
  `lcd.getTextAscent()` is the distance from the top of the line to the baseline (without the
  factor).
- Code that positions text by baseline (ported from U8g2, for example) becomes:

```cpp
lcd.drawString(s, x, baseline - lcd.getTextAscent() * lcd.getTextSize());
```

- `setTextSize(n)` scales by whole numbers. Enlarged small text looks blocky, so when you need large
  text, building a larger font looks better.

## 7. Licences

The top of each generated header contains the source typeface's name, author and licence.
**Don't remove this comment.** When you distribute firmware, follow each licence's notice
requirements.

| Source | Example licence |
| --- | --- |
| `lgfxJapanGothic` / `lgfxJapanMincho` | IPA Font License v1.0 |
| `efont` | efont's licence (BSD style) |
| Google Fonts (`--google`) | SIL OFL 1.1 or Apache 2.0 (the tool handles only these two) |
| `--ttf` / `--input` | Check the original file's licence yourself |

## 8. Troubleshooting

| Symptom | Cause and fix |
| --- | --- |
| Nothing is drawn | `setFont` wasn't called. Or the reader in `TinyGFXFontRef` doesn't match the format (e.g. CellFont paired with `tinygfxFontU8g2Ops`) |
| Some characters don't appear | The font doesn't have them. Check the `Coverage :` line in the generated header, add them to `--chars` and rebuild |
| `Include your renderer CellFont header before this font header` | Put `#include <TinyGFX.h>` before the font header |
| `tinygfxFontCellOps` is undefined | `#include <TinyGFX/FontCell.h>` is missing |
| Multiple-definition errors, or flash is oddly large | The font header is included from more than one file |
| `lgfx::U8g2font` appears in the u8g2 header | It was built without `--no-wrapper`. Rebuild with it (in the browser, `u8g2 (uint8_t[])`) |
| Characters come out as different characters | `TINYGFX_FONT_SPARSE=0` / `TINYGFX_FONT_RECORDS=0` is set and doesn't match the font's format ([GUIDE_ADVANCED.md](GUIDE_ADVANCED.md#compile-time-settings)) |
