# Development guide

> 日本語: [DEVELOPMENT.ja.md](DEVELOPMENT.ja.md)

For people working on TinyGFX itself: running the tests, adding panels, regenerating generated
files, checking on real hardware, and the release procedure.

## 1. Repository layout

```
src/
  TinyGFX.h               Entry point. Pulls in drawing, types and colors
  TinyGFX/                Buses, drivers, font and image decoders, extensions
  TinyGFX/panels/         Panel headers (generated; don't edit by hand)
examples/                 Examples. Each folder has a sketch.yaml
tests/                    pytest test suite
tools/
  gen_panels.py           Panel catalogue → panels/*.h, README tables, keywords.txt, web/src/panels.js
  gen_text_font.py        TinyGFXText / TinyGFXText16 built-in fonts (misc-fixed 5x8 / 7x14)
  gen_u8g2_ref.mjs        Builds reference images for the u8g2 decoder tests
  bump_version.py         Version bump at release (shared toolkit)
  release_hooks/          Leaves web/ out of the release branch and ZIP
docs/                     User documentation (Japanese and English)
docs/emu/                 Design of the embedded verification platform (internal notes, Japanese only)
docs/builder/             Policy for TinyGFXBuilder (internal notes, Japanese only)
web/                      TinyGFXBuilder (ES modules, no build step), served by GitHub Pages as it is
```

## 2. Ground rules

- **Size decisions are based on measurements.** When you add a feature or switch, measure the
  increase on CH32V003 and put the number in the price tags of [API.md](API.md) or in
  [DESIGN.md](DESIGN.md). Unmeasured switches don't go in.
- **Don't break "unused code isn't linked".** The linker (`--gc-sections`) removes unused
  functions, but once a reference chain links them up, they can no longer be removed. Follow the
  rules below. `tests/linkprune/` checks the final binary of each configuration for "symbols that must not be there".

| # | Rule | What happens if you break it |
| --- | --- | --- |
| R1 | Don't make drawing methods virtual | The vtable references every method; use one and you get them all |
| R2 | Don't keep tables of function pointers | Same as a vtable: everything in the table gets linked |
| R3 | Don't reference extension headers from the core (references go one way: extension → core) | Everyone pays for `Print` and font decoders |
| R4 | Don't reference `Serial` in the core (including debug output and asserts) | One line pulls in all of `Print`, and depending on the format, floating point too |
| R5 | Don't initialize every feature in constructors or `begin()` | Merely setting a default font links the font data |
| R6 | Don't auto-detect panels (the panel is specified by type) | Every panel's init table gets linked |
| R7 | Don't give shared helpers heavy dependencies | Light features pull in heavy ones through the helper |
| R8 | Don't create entry points that list every feature in a `switch` or table | Everything is reachable from one entry point |
| R9 | Don't use function-local `static` | Guard variables and initialization code get linked and can't be removed |

- **Don't install Arduino cores.** Every build goes through a `sketch.yaml` profile, and
  arduino-cli fetches platforms at pinned versions.
- **Work on `main`.**
- The Japanese documents are canonical, and the English ones follow them (user documents exist in
  both). Comments in code are in English.

## 3. Tests

You need [uv](https://docs.astral.sh/uv/) and arduino-cli. No hardware is required.

```sh
cd tests
uv sync
uv run pytest -v -s          # everything (-s prints the size tables)
uv run pytest linkprune -v   # just one
```

The first run takes a while because arduino-cli fetches the platforms.
Don't build the same sketch in parallel (arduino-cli's build folders collide).

### Stages

| Stage | What it checks | Examples |
| --- | --- | --- |
| **Size** | Builds and inspects sizes and the symbol table. Doesn't run anything | `footprint/`, `linkprune/` |
| **Drawing** | Runs Arduino sketches on the PC (`lang-ship:host`) and inspects the drawn pixels and the bytes sent over the bus | `primitive/`, `clip/`, `tile/`, `text/`, `i2c/`, `hostbus/`, etc. |
| **Portability** | Whether examples, panels and headers build on CH32V003 / Uno / ESP32 | `build_matrix/` |
| **Hardware** | Whether the picture drawn on an M5Stack matches the host-generated reference pixel for pixel | `hw/m5stack/` (only when you pass `.env`) |

Build-only tests automatically generate profiles with pinned versions from `PLATFORMS` in
`tests/tinygfx_build.py` (`tests/output/profiled/`). To add a platform, add one line there.

### Size budget

`footprint/` checks that the increase over an empty sketch on CH32V003 stays within budget.
If a budget is exceeded, first find out why it grew. Raise the budget only when you can explain
the reason and it brought a feature worth the cost.

| Config | Contents | Flash budget | RAM budget |
| --- | --- | ---: | ---: |
| A | Bus + panel + `fillScreen` | 1,900 | 96 |
| B | + rectangles, pixels, lines | 2,200 | 96 |
| C | + all shapes | 5,200 | 96 |
| D | + text | 6,400 | 96 |
| E | + `pushImage` | 7,200 | 96 |
| T | + tiled drawing | 8,400 | 700 |

The configuration sketches are in `tests/constructs/`.

### Main tests

| Test | What it protects |
| --- | --- |
| `linkprune/` | Unused features, font formats and images don't remain in the final binary |
| `footprint/` | Each configuration's increase is within budget. Also prints the price of `print(long)` and `print(float)` |
| `clip/` | Inside the clip, the picture is the same as without clipping; outside is untouched |
| `tile/` | Changing the band height gives a picture identical, pixel for pixel, to drawing directly |
| `text/`, `fontchain/`, `utf8/` | Text drawing, chaining, U+FFFD, UTF-8 decoding |
| `textonly/`, `textonly16/`, `textonly_range/` | The bytes `TinyGFXText` / `TinyGFXText16` put on the bus, turned back into a picture and held against the glyph table; only the range of characters in use goes in |
| `clifont/`, `u8g2/` | Fonts produced by the real font tools can be drawn |
| `image_fmt/`, `image_oracle/` | Same picture with every encoding. The converter's output matches the tool's own pixels |
| `hostbus/`, `monospi/`, `softi2c/`, `i2c/` | Captures the bytes sent by the real buses and turns them back into a picture. Transaction etiquette |
| `epd/` | What goes to an e-paper panel, on a model of the controller (SSD1681, SSD1677, JD79653A) with its two pictures and BUSY: no traces of an old picture, nothing sent during a refresh or in sleep |
| `epd_it8951/` | The words an IT8951 is sent, on a model of it with its picture memory: the greys are right, nothing outside a part moves, nothing is sent while BUSY is low or during a refresh |
| `qspi_co5300/` | What a CO5300 is sent, on a model of it that watches the six pins: the picture is right at every rotation, in bands and for a part of the screen, and every window is made of pairs |
| `builder_color/`, `builder_mono/` | What TinyGFXBuilder's sample sketches draw when run from `setup()` on the host core: the same as the page's preview to the pixel, nothing left behind by a shorter value |
| `builder_size/` | Sketches exported with all sorts of settings build as they are on each MCU |
| `builder_gen/` | The sample sketches are up to date; sketches exported with all sorts of settings draw the same as the preview, directly and in bands; the page is used from start to finish in Chrome (skipped without Node or Chrome) |
| `example_pictures/` | Each example, run whole, draws what the documentation shows in `docs/images/examples/`, to the pixel |
| `docs/` | Links, headings and pictures in the documentation all lead somewhere; the English and the Japanese of a document have the same sections |
| `window/`, `ili9341/`, `ili9342/`, `ownregs/`, `panels/` | MADCTL for rotation, origin offsets, init sequences, catalogue values |

## 4. Adding a panel

Panel headers are generated from the catalogue in `tools/gen_panels.py`. **Hand edits to a header
are lost on the next generation** (the tests detect the mismatch).

Add one line to the catalogue.

```python
dict(driver="SSD1306", w=128, h=64, suffix="MyModule", com_pins=SEQUENTIAL,
     note="Where to buy it and how to tell it apart"),
```

| Field | If omitted |
| --- | --- |
| `driver` / `w` / `h` | Required |
| `suffix` | None (add one when the same driver and dimensions differ inside, e.g. `SeqCom`, `Offset24`) |
| `com_pins` (SSD1306 / SH1106) | `0x12` |
| `col0` (SSD1306 / SH1106) | Computed assuming the glass is centered in memory |
| `gram` / `offset` (color) | Same as the panel dimensions / `(0, 0)` |
| `rgb` / `invert` (color) | The driver's default (`True` for RGB order / inversion on) |
| `note` | Description in the header |

```sh
python3 tools/gen_panels.py          # rewrite headers, README tables and keywords.txt
python3 tools/gen_panels.py --check  # only check they're up to date
```

The name is `<driver>_<width>x<height>[_<suffix>]`. Dimensions are those in portrait orientation (rotation 0).

To add a new controller (driver), write a class in `src/TinyGFX/Driver*.h` that inherits the shared
DCS or page part, and have its init sequence send only what differs from the datasheet reset values.

## 5. Regenerating generated files

All fonts and images in the tests and examples are output from the real tools.

### Fonts

The `Rebuild with:` line at the top of each header is the exact command to regenerate it. CI
checks they're up to date by running it with `--check` in `.github/workflows/tests.yml`.

### Images

```sh
cd tests
python3 regen_images.py           # everything
python3 regen_images.py --check   # only check they're up to date
```

The gfx-image-tool version is pinned by `TOOL_VERSION` in `regen_images.py`. To upgrade, change
it, regenerate, and commit once the tests pass.

### The built-in fonts of TinyGFXText / TinyGFXText16

`src/TinyGFX/TextFont5x8.h`, `TextFont7x14.h` and `TextSymbols.h` are written by
`tools/gen_text_font.py` from the X11 misc-fixed 5x8 and 7x14 BDFs (public domain), which it fetches
into `tools/cache/` on first use. The special-symbol assignments and, per font, the drawings of the
special symbols the sources lack (check, battery, signal) live in the generator. The output
is CC0-1.0.

```sh
python3 tools/gen_text_font.py           # rewrite it
python3 tools/gen_text_font.py --check   # only check it is current
```

### TinyGFXBuilder examples

What is exported from the projects in `web/samples/` - `ColorDisplay.h` and `ColorBands.h` in `tests/builder_color/`,
`MonoDisplay.h` in `tests/builder_mono/` - has to be rebuilt after a change in `web/src/`. They are the page's sketches
as they come, with the extension `.h` only so that a test can include them (those with a class for each screen, such as
`MonoClass.h`, are the files of one sketch joined into one).
In `examples/BuilderScreens` only the `.ino` is written by hand; the same command rebuilds its `.h` files.
`examples/BuilderDisplay` is an exported sketch changed by hand, so it is not rebuilt.

```sh
cd tests/builder_gen
npm ci                               # the first time
node builder.mjs samples             # rewrite them
node builder.mjs samples --check     # only check that they are up to date
```

The page loads `lgfx-font-tool` and `gfx-image-tool` from a CDN. Their versions are pinned both in
`web/index.html` and in `tests/builder_gen/package.json`; change the two together (a test catches a mismatch).
To run the page locally, use `python3 -m http.server -d web` and open <http://localhost:8000/>.

### Pictures in the documentation

After a change to what an example or the page looks like, make its pictures again, and look at them before committing.

```sh
cd tests
TINYGFX_UPDATE_PICTURES=1 uv run pytest example_pictures                       # docs/images/examples/
TINYGFX_UPDATE_PICTURES=1 uv run pytest builder_gen/test_builder_pictures.py   # docs/images/builder/
```

A test fails when an example has changed and its picture has not. The pictures of the page show the typefaces of the
machine they were taken on, so they are not compared.

### The rules for an AI

The rules given to an AI are written in `web/AI_SCREENS.md` and nowhere else: the page reads it and puts all of it into the first request of a chat. Change it
when an item or a field is added (a test looks for missing names, and takes in the example).

Pushing a change in `web/` to `main` makes `.github/workflows/pages.yml` test the page and then publish it
(Settings → Pages → Source has to be "GitHub Actions").

### u8g2 reference images

`tools/gen_u8g2_ref.mjs` builds the reference images (`tests/u8g2/*.ref.txt`) drawn with LGFXFontToolJs.

## 6. Checking on real hardware

Host tests can't tell you three things: whether the init sequence and delays, the SPI mode and
clock, and the MADCTL and offset tables match the real device.

### Bringing up a new panel — `tests/manual/bringup/`

Edit only three places at the top of the sketch.

1. **Panel**: the header to include and its class name
2. **Bus**: exactly one of `USE_SPI` / `USE_SOFT_SPI` / `USE_I2C`
3. **Pins**: only those for the bus you use

The screen shows a frame, corner blocks, diagonals and RGB bars, rotating every 3 seconds.
It prints the dimensions, the bus and the result of `begin()` over serial, so even if the screen
stays black you can tell whether the sketch is running.

| Pattern | What it tells you |
| --- | --- |
| 1-pixel frame | Whether the whole glass is used (garbage vertical stripes at an edge = offset) |
| Corner block | Which corner the origin is in (mirroring, rotation) |
| Diagonals | Orientation, and whether both axes reach the edges |
| RGB bars (red on top) | Color order |
| White frame on black | Inversion |

Confirm the corrected values using the methods in [PANEL_TUNING.md](PANEL_TUNING.md), then add them to the catalogue.

### The panels of M5Stack's boards — `tests/manual/m5_boards/`

GC9A01, JD9853 and ILI9342E have not been seen on glass yet. With one of these boards they can be, without any wiring.

| Board | Profile | Panel |
| --- | --- | --- |
| Dial | `dial` | GC9A01 (round) |
| ChainCaptain | `chaincaptain`, and uncomment `#define BOARD_CHAINCAPTAIN` at the top | JD9853 |
| Core2 / Tough / CoreS3 | `core2` / `tough` / `cores3` | ILI9342C or ILI9342E: found out at the start, and told on the screen and over serial |

```sh
cd tests/manual/m5_boards
arduino-cli compile --profile dial . && arduino-cli upload --profile dial -p <port> .
```

The screen changes every 5 seconds.

| Screen | What to look at |
| --- | --- |
| 0–3 (rotations) | The frame touches all four edges (a circle on the Dial). The block is at the top left. The digit reads normally. The bars have the colour written on them (R, G, B) |
| 4 (shades) | Grey, red, green and blue get brighter in even steps, and the last grey is white |
| 5 (read-back) | `ok` in all four rotations. `cannot be read` means a panel whose line for reading is not connected |

The power chips are set in the order M5GFX does it. A chip it does not know is sent nothing.

### E-paper — `tests/manual/epd/`, `tests/manual/it8951/`

The three drivers for black and white e-paper have not been seen on glass either. A CoreInk or an AirQ comes with one of two panels, and nothing
outside tells which. The sketch asks when it starts and goes on with the driver that suits it (SSD1681 or JD79653A).

| Board | Profile | Before building |
| --- | --- | --- |
| CoreInk | `coreink` | nothing |
| AirQ | `airq` | uncomment `#define BOARD_AIRQ` at the top |
| PaperMono | `papermono` | uncomment `#define BOARD_PAPERMONO` at the top |
| a 1.54 inch module | `module` | write your pins under `// a module` in the sketch |
| a 4.26 inch module | `module` | uncomment `#define MODULE_426` and write your pins below it |

It goes round once and stops, to spare the panel. Press reset to see it again.

| Step | What to look at |
| --- | --- |
| 1 rotations | The frame touches all four edges, the block is at the top left, the digits read normally |
| 2 fast, 8 times | **The ring moves and leaves nothing behind**, without a flash |
| 3 full, then fast | Only the slanted line and the ring on the right |
| 4 bands | The picture of step 3 once more |
| 5 sleep | The picture stays for 10 seconds, then changes to `5 awake` |

Step 2 is the one that matters most. If traces remain, the two pictures in the panel do not change places as the driver
thinks, and the driver has to be mended. Serial (115200) tells how long each refresh took.

`it8951/` is for the IT8951 with its sixteen greys. For an M5Stack Paper use the profile `paper`, with nothing to prepare;
for others `module`, with your pins and size written under `// a module`. Besides the rotations and the sleep, look at these:

| Step | What to look at |
| --- | --- |
| 2 greys | Sixteen steps from black to white, no two the same |
| 4 a part | Only the number in the box changes; **nothing outside the box moves or flashes** |

### AMOLED (QSPI) — `tests/manual/co5300/`

The CO5300 driver has not been seen on glass either. For an M5Stack StopWatch take the `//` off `#define BOARD_STOPWATCH` and build with the
profile `stopwatch`; TinyM5Board does the power and the reset, so have it beside this repository. For a module use `module`,
with your pins and size written under `// a module`. The screen changes every 5 seconds.

| Screen | What to look at |
| --- | --- |
| 0–3 (rotations) | The frame (on round glass the circle) touches the edges, the block is at the top left, the digits read normally, the bars have the colour of the letter on them (R, G, B) |
| 4 (shades) | Even steps from dark to bright |
| 5 (a part) | Only the number in the box changes and nothing outside moves. **The slanted lines are not broken where they enter the box** |
| 6 (motion) | The ball moves without a flicker. The time for a frame is on serial (115200) |
| 7 (the panel) | Bright, half, dim; inverted; dark for 3 seconds, and back |

If the picture is a pixel or two to the side, mend `setOffset()`; if red and blue are swapped, `setRgbOrder()`.

### Looking at what TinyGFXBuilder gives — `tests/manual/builder_m5stack/`, `builder_oled/`

These show the classes the builder writes, in one way of drawing after another. No test on a PC can tell flicker or speed.
They move on every 6 seconds. The top of the screen says how it is drawn and how long one round takes, and serial (115200) says the same.

```sh
cd tests/manual/builder_m5stack      # M5Stack Core / BASIC. No wiring. Button A goes on, C goes back
arduino-cli compile . && arduino-cli upload -p <port> .

cd tests/manual/builder_oled         # an ESP32 and a 128x64 I2C OLED (SDA 21, SCL 22)
arduino-cli compile . && arduino-cli upload -p <port> .
```

| Drawn | What to look for |
| --- | --- |
| The whole screen, straight (M5Stack) | **It should flicker**: it is there to compare with |
| The whole screen in bands / both on the OLED | No flicker |
| Values only, straight (M5Stack) | None on black. The value on the ball blinks, as the ball is drawn again under it |
| Values only, in bands / both on the OLED | No flicker, and faster than the whole screen |
| The dialog | Nothing stays behind when it closes, and the values below have moved on |

In all of them, no digit may be left over when a value gets shorter. A picture on the OLED that is two dots off sideways means an SH1106:
turn on `IS_SH1106` at the top of the sketch.

### Automated tests on M5Stack — `tests/hw/m5stack/`

Flashes an M5Stack Core / BASIC, reads back the drawn picture and compares it with the
host-generated reference (`tests/scene/golden/scene.ppm`).

```sh
cp .env.example .env    # set the serial port
uv run --env-file .env pytest hw
```

Skipped unless you pass `.env`.

### Verified setups

| Setup | Status |
| --- | --- |
| M5Stack BASIC (ESP32, ILI9342C, hardware SPI) | Display, rotation, text and readback confirmed |
| WeAct CH32X035 (SH1106 128x64, I2C) | Display confirmed |
| ppvision CH32X035 (ST7735 80x160, hardware SPI) | Display, colours and orientation confirmed (rotation 1) |
| GC9A01, JD9853, ILI9342E | Not seen yet. Host tests hold what is sent against the table in the driver; the values are LovyanGFX's |
| Everything else | Host tests and builds only |

When you verify a setup, update this table and the one in the README.

## 7. Releasing

Run the **Release** workflow in GitHub Actions manually (`workflow_dispatch`).
Choose which part to bump (`patch` / `minor` / `major`), and it will:

1. Bump the version in `library.properties` and `src/tinygfx_version.h` with `tools/bump_version.py`
2. Commit that, together with `CHANGELOG.md`, to `main`
3. Create a `release` branch without `tests/`, tag it, and create the GitHub Release

Before releasing:

- Write the changes under `Unreleased` in `CHANGELOG.md` (in English and Japanese)
- Make all tests pass (`uv run pytest`)
- If you verified any setups on hardware, update the table in §6

`release.yml` and `bump_version.py` are managed by a shared toolkit
([arduino-library-release-toolkit](https://github.com/tanakamasayuki/arduino-library-release-toolkit)).
Don't fix them in this repository; fix them in the toolkit and sync.
