# Drawing images

> 日本語: [IMAGES.ja.md](IMAGES.ja.md)

There are three ways to draw an image. Choose by where the data comes from.

| Method | You pass | Tool | Best for |
| --- | --- | --- | --- |
| `pushImage` | An RGB565 array (in RAM) | None | Images made at run time, things drawn off screen |
| `drawBitmap` | A 1bpp bit array | None (output of online icon converters works as is) | Single-colour icons |
| `drawImage` | An image made by the converter | **gfx-image-tool** | Anything made from PNG etc. Compression and transparency |

To put PNG or JPEG images on screen, use `drawImage`.

## 1. `drawImage` — images made by the converter

[gfx-image-tool](https://www.npmjs.com/package/gfx-image-tool) converts image files into C arrays.
With TinyGFX as the target, **it picks the smallest encoding for each image automatically**.

| Encoding | Suits |
| --- | --- |
| Raw RGB565 | Photos, images with many colours |
| RLE | Many colours with long runs of the same colour |
| RLE + 16-colour palette | Icons and UI parts (often the smallest) |
| 1bpp (horizontal / vertical packing) | Two-colour images |

Whatever encoding is chosen, the sketch code is the same. Only the readers for the encodings
actually used go into flash (about 400 bytes each).

### Steps

You need [Node.js](https://nodejs.org/). In your sketch folder:

```sh
npx gfx-image-tool init .
```

This creates an `images/` folder and a settings file, `images/.imagesconfig`. Change `target` in
the settings file to **`tinygfx`**.

```ini
[general]
target = tinygfx
```

Put PNGs (or other images) in `images/` and convert:

```sh
npx gfx-image-tool build .
```

This writes `images.h` into your sketch folder.

```
MySketch/
  MySketch.ino
  images.h              ← generated. Contains every image
  images/
    .imagesconfig
    logo.png
    icon_ok.png
```

In your sketch, include `images.h` after `<TinyGFX/Image.h>` and pass `<file name>Ref` to
`drawImage`.

```cpp
#include <TinyGFX.h>
#include <TinyGFX/Image.h>
#include "images.h"

void setup() {
  // ... bus, panel and lcd.begin()
  lcd.drawImage(&logoRef, 0, 0);
  lcd.drawImage(&icon_okRef, 100, 40);
}
```

- Run `build` again whenever you add or change images.
- Symbols in file names become valid C names (`my icon.png` → `my_iconRef`,
  `sub/icon.png` → `sub_iconRef`).
- **Convert all images together.** Each encoding's reader is linked in only once, so the tool
  chooses encodings to keep the project-wide total small.
- Include `images.h` from only one `.ino` / `.cpp`.

### Transparency

PNG transparency (alpha) is kept as transparency. Transparent pixels aren't drawn, so whatever is
underneath stays.

To make a particular colour transparent in an image without alpha, set it per image in the settings
file.

```ini
[image "icon_ok.png"]
source_key = 000000     # make black transparent
```

In 1bpp images, 0 bits are transparent. 1 bits are drawn in the lighter colour of the original
image.

### Per-image settings

A `[image "<pattern>"]` section in `images/.imagesconfig` changes how matching images are
converted.

```ini
[image "icons/*.png"]
mode = monochrome          # threshold to two levels and store as 1bpp
threshold = 128

[image "photo.png"]
dither = floyd-steinberg   # dithering when reducing colours (none / floyd-steinberg / bayer2 / bayer4 / bayer8)
```

To see what the converted images look like, enable `output_dir` under `[preview]`, or add
`--preview <folder>` to `build`. The converted pixels are written out as PNGs.

### Converting a single image

You can also convert a single image without setting up a project.

```sh
npx gfx-image-tool build logo.png --target tinygfx --out logo.h
```

### Choosing an image by number

`images.h` also contains a list of every image, `images_file_refs[]`.

```cpp
lcd.drawImage(images_file_refs[2], 0, 0);   // the third image (indices start at 0)
```

**With a constant index, only the images you use are linked in.** With a runtime variable, the
compiler can't tell which one will be chosen, so **every image goes into flash**. On a CH32V003,
indexing a list of 11 images with a variable added more than 6KB.

### Pinning the tool version

If you commit the generated `images.h` and share it, run the tool with a version number to always
get the same output.

```sh
npx gfx-image-tool@1.0.1 build .
npx gfx-image-tool@1.0.1 build . --check   # check that images.h is up to date without rebuilding
```

## 2. `drawBitmap` — 1bpp icons

Draws an array with one bit per pixel in the colour you choose. 0 bits aren't drawn (transparent).

```cpp
static const uint8_t heart[] TINYGFX_FONT_PROGMEM = {
  0x66, 0xFF, 0xFF, 0xFF, 0x7E, 0x3C, 0x18, 0x00,
};

lcd.drawBitmap(10, 10, heart, 8, 8, TFT_RED);
```

- The bit layout is the same as `drawBitmap` in Adafruit GFX, U8g2 (the non-XBM format) and
  LovyanGFX. The leftmost pixel of each row is the most significant bit, and each row starts on a
  byte boundary (`(width + 7) / 8` bytes per row).
- Mark the array `TINYGFX_FONT_PROGMEM`. Without it, AVR draws garbage.
- To fill the background too, `fillRect` it first.

## 3. `pushImage` — RGB565 arrays

Draws a `uint16_t` RGB565 array as is.

```cpp
lcd.pushImage(x, y, w, h, pixels);                // draw everything
lcd.pushImage(x, y, w, h, pixels, TFT_BLACK);     // skip TFT_BLACK pixels
```

- The array goes row by row, left to right, top to bottom.
- **On AVR, keep the array in RAM.** Elsewhere (ESP32, CH32V, etc.) you can pass a `static const`
  array (in flash) directly. To draw an image from flash on AVR, use `drawImage`.
- For an array with the bytes the other way round (high and low swapped), swap them in place with
  `tinygfx_swapBytes565(data, count)` before passing it.

For pasting something drawn off screen, see [GUIDE_ADVANCED.md](GUIDE_ADVANCED.md#6-drawing-off-screen).

## 4. Full-screen pictures on monochrome OLEDs

The SSD1306 / SH1106 buffer is vertically packed: each byte holds 8 pixels in a column. An image
converted by gfx-image-tool to vertically packed 1bpp (`bitmap1v`) can be copied straight into the
buffer if it sits on a page boundary (y a multiple of 8).

```cpp
if (!panel.pushVBitmap(0, 0, 128, 64, splash_vData)) {
  lcd.drawImage(&splash_vRef, 0, 0);   // if not aligned, take the normal path
}
panel.display();
```

`pushVBitmap` returns `false` if the position isn't page-aligned, the display is rotated, or the
image goes off screen. In that case draw it with `drawImage`; the result is the same.

To get vertical packing, set `format = bitmap1v` and `mode = monochrome` in the settings file.

## 5. Sizes

Reader (decoder) sizes in bytes. Any you don't use cost 0 bytes.

| | CH32V003 | AVR | ESP32 |
| --- | ---: | ---: | ---: |
| Raw RGB565 | 400 | 638 | 492 |
| RLE | 387 | 663 | 467 |
| RLE + palette | 395 | 679 | 483 |
| 1bpp | 392–400 | 654–690 | 592 |
| `drawBitmap` | 308 | 368 | — |

A single image can be up to 64KB with the RLE encodings; otherwise it is limited only by flash
size.
