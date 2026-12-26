# Tests

> 日本語: [README.ja.md](README.ja.md)

The TinyGFX test suite. Strategy and case list live in
[../docs/DEVELOPMENT.md](../docs/DEVELOPMENT.md#3-tests).

- [pytest-embedded](https://docs.espressif.com/projects/pytest-embedded/en/latest/) with the Arduino CLI backend, dependencies managed by `uv`
- **Tier 0 (`footprint/`, `linkprune/`) never runs a sketch.** It builds and inspects
  size and the symbol table, so there is no `dut` fixture and no hardware
- **Tier 1 runs headless on the `lang-ship:host` core** and checks
  the drawn result pixel by pixel. No SDL2, no LovyanGFX, no hardware
- **Tier 2 (`build_matrix/`) only compiles** the examples for several cores

## Running

```sh
uv sync
uv run pytest -v -s          # everything (-s prints the footprint table)
uv run pytest linkprune -v   # one suite
```

The first run takes a while: arduino-cli fetches the platforms.

**Never build the same sketch concurrently.** arduino-cli derives the build directory from
the sketch path (`~/.cache/arduino/sketches/<hash>`), so two builds of the same sketch - even
under different profiles - overwrite each other's files. `Image does not have a valid ELF
header` and a missing `partitions.csv` are both this. Do not run `arduino-cli compile` by
hand while pytest is running.

**No core is installed globally.** Build-only tests (Tier 0 / 2) write a `sketch.yaml` that pins
the platform from `PLATFORMS` in `tinygfx_build.py` into `output/profiled/` and build with
`--profile`; arduino-cli fetches that platform itself.

To measure for another FQBN, set it in the environment (its platform has to be in `PLATFORMS`):

```sh
TINYGFX_FQBN='<package>:<arch>:<board>' uv run pytest footprint -s
```

## Layout

```text
tests/
  tinygfx_build.py    shared helper: drives arduino-cli, reads sizes and symbols
  tgfx_check.py       reads what a sketch left in output/ (report / image / lit / colour)
  constructs/         measurement sketches: base / a..e / t / p1 / p2
  common_libs/
    tgfx_test/        PPM output and key=value reporting into output/report.txt
    tgfx_font/        stopgap font; not shipped in the library
    tgfx_idf/         stand-in for ESP-IDF's SPI driver, so that TinyGFXBusQSPI runs on the host
  footprint/          size regression: increment over base must stay in budget
  linkprune/          unused features must not survive into the final binary
  capture/            BusCapture rebuilds an image from an ST7789 command stream
  window/             ST7789 rotation MADCTL, width/height, origin offset
  ili9342/            ILI9342C MADCTL, colour order (BGR), mirroring
  ili9341/            ILI9341, and the init sequence all three DCS panels send
  ownregs/            the controllers sent registers of their own: GC9A01, JD9853, ILI9342E; and
                      telling the two ILI9342 apart
  primitive/          every primitive plus degenerate cases
  clip/               inside the clip equals no clip, outside is untouched (invariant)
  fill/               exact number of pixels pushed
  tile/               tile height never changes the image (invariant)
  text/               text: return value, scaling, missing glyphs, background, transparency
  fontchain/          CellFont chaining, U+FFFD fallback, baseline alignment
  panels/             the panel catalogue: what a preset actually carries
  utf8/               UTF-8 decoding: code point and bytes consumed, per sequence
  textwrap/           wrapping at the right edge (TINYGFX_TEXT_WRAP=1)
  panels_seqcom/      the `_SeqCom` entry: same driver and size, different value
  image/              pushImage placement, cropping, transparency, byte swapping
  image_fmt/          every encoding of one picture draws the same pixels
  image_oracle/       converter output vs the converter's own expected image
  hostbus/            captures the bytes the real SPI bus emitted and rebuilds the image
  fillchunk/          block-writing must not change a single byte on the wire
  clifont/            a CellFont header **from the real generator** must render
  scene/              produces the golden the hardware test is compared against
  hw/m5stack/         **real hardware (Tier 3).** Runs only when .env is passed
  u8g2/               u8g2-format font decoding
  i2c/                I2C + SSD1306 (monochrome, page transfer, dirty pages)
  monospi/            SPI + SSD1306 / SH1106: transaction and CS etiquette
  softi2c/            the bit-banged I2C waveform, decoded back into bytes
  sh1106/             SH1106 wiring: the same picture an SSD1306 gives
  epd/                e-paper (SSD1681, SSD1677, JD79653A) on a model with its two pictures and BUSY: old traces show
  epd_it8951/         e-paper with greys (IT8951) on a model with its picture memory: nothing outside a part moves
  qspi_co5300/        AMOLED over QSPI (CO5300) on a model that watches the six pins: every window is made of pairs. The bus for an ESP32 runs too, on a stand-in for its driver
  textonly/           TinyGFXText, no buffer: the bytes on the bus against the glyph table
  textonly16/         the same for the big text of TinyGFXText16
  textonly_range/     TINYGFX_TEXT_FIRST / LAST: only that range of characters goes in
  builder_tool.py     helper: TinyGFXBuilder's output and preview, by way of Node
  builder_color/      TinyGFXBuilder's color sample, run, draws what the page previews
  builder_mono/       the same for the SSD1306 sample
  builder_gen/        sketches written with many settings, and the page itself in Chrome; also takes the
                      pictures of the page for the documentation
  builder_size/       the sketches build for real boards and take the RAM the page says
  example_pictures/   examples run whole draw the pictures in docs/images/examples/
  docs/               broken links in the documents, sections one language lacks (no Arduino)
  build_matrix/       examples compile for ch32v003 / uno / esp32 / m5stack (never run)
  zz_*/               sketches with one panel, two of different drivers, two of one driver (built by build_matrix/; the last has to stop with an error)
  manual/m5stack/     **hardware check sketch.** Not run by pytest (only compiled)
  manual/m5_boards/   **the panels of M5Stack's boards, on real hardware**: the round one, ILI9342E ... (only compiled)
  manual/epd/         **e-paper on real hardware**: CoreInk, AirQ, PaperMono, a module (only compiled)
  manual/it8951/      **e-paper with greys on real hardware**: M5Stack Paper, a module (only compiled)
  manual/co5300/      **AMOLED over QSPI on real hardware**: M5Stack StopWatch, a module (only compiled)
  manual/builder_*/   **what TinyGFXBuilder gives, to look at on hardware**, one way of drawing after another (only compiled)
```

## Passing values

A sketch writes `key=value` lines to `output/report.txt`, and pytest reads them with
`tgfx_check.report()`. **Only progress goes over serial** (`TEST start` / `SCENE <name>` /
`TEST done`): picking values up with `dut.expect` makes a test unstable.

## No expected images

`clip/` and `tile/` are written as **invariants**: inside the clip not one pixel differs from
drawing without a clip, and the height of a band never changes the picture. The scene can be
changed without breaking the test, and there are no expected images to look after.

## What `linkprune/` checks

Dropping unused code is the linker's job (`--gc-sections`). What this suite checks is
whether something that *should* have been dropped is still reachable through a chain
of references.

For example, a sketch that only calls `fillScreen` must not contain `drawCircle`,
font data, or `Print`. A failure means one of the rules R1-R9 in
[../docs/DEVELOPMENT.md](../docs/DEVELOPMENT.md#2-ground-rules) was broken.

Verdicts are computed as a **diff against base** (an empty sketch), so symbols the
core pulls in on its own (such as `_malloc_r`) are not blamed on TinyGFX.

## What `footprint/` checks

Whether the flash and RAM of each construct, counted from base, stay in the budget. **The numbers
are printed even when they do**, so run it with `-s` and look at the increments. The budget is in
[../docs/DEVELOPMENT.md](../docs/DEVELOPMENT.md#size-budget).

p1 (`print(long)`) and p2 (`print(float)`) are outside the budget; only their price is printed.
