"""Tier 2 - portability, by compiling. **Nothing is run; only that it builds.**

Catches type errors and API changes in `TinyGFXBusSPI` / `TinyGFXBusSoftSPI`,
neither of which can run on the host. The examples serve as the material.

The examples carry profiles in sketch.yaml, so they build with `--profile`.
"""

import shutil
import tempfile
from pathlib import Path

import pytest

import tinygfx_build as tb

EXAMPLES = tb.REPO / "examples"
ALL = ["HelloWorld", "Shapes", "FlickerFree", "HardwareSPI", "OledI2C", "OledText", "OledText16", "OledTextGraph", "BuilderDisplay",
       "BuilderScreens"]
# Board-specific examples. They cannot build on another core (the pins are fixed)
BOARD_ONLY = [("m5stack", "M5StackBasic")]

# Profile name -> its FQBN. The profile in each sketch.yaml pins and fetches
# the platform itself; no core is installed globally.
PROFILE_CORE = {
    "ch32v003": "ch32-riscv-ug:ch32rv:CH32V003",
    "uno": "arduino:avr:uno",
    "esp32": "esp32:esp32:esp32",
    "m5stack": "esp32:esp32:m5stack_core",
    "core2": "esp32:esp32:m5stack_core2",
    "dial": "esp32:esp32:m5stack_dial",
    "coreink": "esp32:esp32:m5stack_coreink",
    "paper": "esp32:esp32:m5stack_paper",
    "module": "esp32:esp32:esp32s3",
}

CASES = (
    [("ch32v003", e) for e in ALL]
    + [("uno", e) for e in ALL]
    # esp32 builds are slow and rarely catch anything the others miss: one only.
    + [("esp32", "HelloWorld")]
    # For bringing hardware up (docs/DEVELOPMENT.md). The only ILI9342 build.
    + BOARD_ONLY
)

pytestmark = [
    pytest.mark.slow,
    pytest.mark.skipif(not tb.have_arduino_cli(), reason="no arduino-cli"),
]


@pytest.mark.parametrize("profile,example", CASES, ids=lambda v: v)
def test_example_builds(profile, example):
    if not tb.can_build(PROFILE_CORE[profile]):
        pytest.skip(f"the {PROFILE_CORE[profile]} platform is not pinned in tinygfx_build.PLATFORMS")
    build = tb.compile_profile(EXAMPLES / example, profile)
    assert build["flash"] is not None, f"{example} @ {profile}: no size was reported"
    print(f"  {profile:<10} {example:<12} flash={build['flash']:>7} ram={build['ram']}")


@pytest.mark.parametrize("name,profile", [("m5stack", "m5stack"), ("builder_m5stack", "m5stack"), ("builder_oled", "esp32"),
                                          # Its power code is compiled for every board; the panels are these two.
                                          ("m5_boards", "core2"), ("m5_boards", "dial"),
                                          ("epd", "coreink"), ("it8951", "paper"), ("co5300", "module")])
def test_manual_sketch_builds(name, profile):
    """The sketches to look at on real hardware (`tests/manual/`) have not rotted.

    They are never run automatically - they only mean anything on real hardware.
    **This only builds them.** See docs/DEVELOPMENT.md.
    """
    if not tb.can_build(PROFILE_CORE[profile]):
        pytest.skip("the esp32 platform is not pinned in tinygfx_build.PLATFORMS")
    build = tb.compile_profile(tb.REPO / "tests" / "manual" / name, profile)
    assert build["flash"] is not None
    print(f"  manual     {name:<12} flash={build['flash']:>7} ram={build['ram']}")


def test_bringup_sketch_builds_both_branches():
    """The panel bring-up sketch (`tests/manual/bringup/`) has not rotted.

    **It has two halves that cannot both be exercised by one build**: a
    page-addressed panel owns a framebuffer and calls `display()`, a
    direct-window one does neither. The sketch is meant to be edited by hand, so
    rather than putting macros in the reader's way, this copies it and swaps the
    two lines a person would swap.

    Never run automatically - it only means anything on real hardware.
    See docs/DEVELOPMENT.md.
    """
    if not tb.can_build(PROFILE_CORE["m5stack"]):
        pytest.skip("the esp32 platform is not pinned in tinygfx_build.PLATFORMS")
    src = tb.REPO / "tests" / "manual" / "bringup"
    variants = [
        ("ST7789 over SPI", {}),
        ("SSD1306 over I2C", {
            "#include <TinyGFX/panels/ST7789_240x240.h>":
                "#include <TinyGFX/panels/SSD1306_128x64.h>",
            "#define USE_SPI": "// #define USE_SPI",
            "// #define USE_I2C": "#define USE_I2C",
        }),
    ]
    for label, edits in variants:
        with tempfile.TemporaryDirectory() as tmp:
            out = Path(tmp) / "bringup"
            shutil.copytree(src, out)
            ino = out / "bringup.ino"
            text = ino.read_text()
            for a, b in edits.items():
                assert a in text, f"{label}: {a!r} is no longer in the sketch"
                text = text.replace(a, b, 1)
            ino.write_text(text)
            # The profile's library path is relative to the sketch, and the
            # copy is not where the original was.
            yaml = out / "sketch.yaml"
            yaml.write_text(yaml.read_text().replace("dir: ../../../",
                                                     f"dir: {tb.REPO}"))
            build = tb.compile_profile(out, "esp32")
            assert build["flash"] is not None
            print(f"  bringup    {label:<17} flash={build['flash']:>7} "
                  f"ram={build['ram']}")


OWN_REGS = """#include <SPI.h>
#include <TinyGFX.h>
#include <TinyGFX/BusSPI.h>
#include <TinyGFX/panels/{panel}.h>
TinyGFXBusSPI bus(SPI, /*dc*/ 8, /*cs*/ 7);
TINYGFX_PANEL panel(bus, /*rst*/ 9);
TinyGFX lcd(panel);
uint16_t px;
void setup() {{
  SPI.begin({pins});
  bus.setReadPins(/*sck*/ 5, /*sda*/ 6, /*miso*/ -1);
  lcd.begin();
  lcd.fillScreen(TFT_RED);
  panel.readPixels(0, 0, 1, 1, &px);
}}
void loop() {{}}
"""


@pytest.mark.parametrize("panel,fqbn,pins", [
    ("GC9A01_240x240", tb.CH32V003, ""),
    ("JD9853_240x240", "arduino:avr:uno", ""),
    ("ILI9342E_320x240", "esp32:esp32:m5stack_core", "5, -1, 6, -1"),
])
def test_own_registers_build(panel, fqbn, pins, tmp_path):
    """The panels sent registers of their own, which no example uses.

    Each on another board, and with the three-argument `setReadPins()`, whose
    other half exists on an ESP32 only.
    """
    if not tb.can_build(fqbn):
        pytest.skip(f"the platform of {fqbn} is not pinned in tinygfx_build.PLATFORMS")
    sketch = tmp_path / "ownregs"
    sketch.mkdir()
    (sketch / "ownregs.ino").write_text(OWN_REGS.format(panel=panel, pins=pins))
    build = tb.compile_sketch(sketch, fqbn)
    assert build["flash"] is not None
    print(f"  {panel:<18} {fqbn.split(':')[-1]:<12} flash={build['flash']:>7} ram={build['ram']}")


# The text drop macros (src/TinyGFX/FontCell.h and src/TinyGFX/Gfx.h).
# All default to on. The off path is never built unless a sketch asks for it,
# so without compiling it here it rots quietly.
FONT_MACROS = ["TINYGFX_FONT_BG", "TINYGFX_FONT_SCALE", "TINYGFX_FONT_CHAIN",
               "TINYGFX_FONT_UTF8"]


@pytest.mark.parametrize("off", [[m] for m in FONT_MACROS] + [FONT_MACROS],
                         ids=lambda v: "+".join(m.split("_")[-1].lower() for m in v))
def test_font_macros_build(off):
    """Build with each drop macro off, then with all of them off.

    Prints what each one saves while it is at it. **Measure on the reference
    board (CH32V003)**: optimisations that help on AVR have turned out to hurt
    on RISC-V.
    """
    if not tb.can_build(tb.CH32V003):
        pytest.skip("the CH32V003 platform is not pinned in tinygfx_build.PLATFORMS")
    base = tb.compile_construct("t")
    got = tb.compile_construct("t", defines={m: 0 for m in off})
    saved = base["flash"] - got["flash"]
    print(f"  {'+'.join(off):<58} -{saved} B")
    # The image is padded, so a few bytes of code can move the total by 16. With
    # TINYGFX_FONT_CHAIN off, findIn() comes out 6 B larger (146 against 140, the
    # same in 1.0.0): its saving is documented as 0 B, and the padding decides
    # whether those 6 show.
    assert saved >= -16, f"turning {off} off grew the build by {-saved} B"


# The two spellings of the colour constants (docs/API.md). The
# sketch is nothing but static_asserts, so **building at all is the check**.
# -D recreates the case where another library defined TFT_RED first.
@pytest.mark.parametrize("foreign", [False, True], ids=["alone", "foreign_tft_red"])
def test_color_macros(foreign):
    if not tb.can_build(tb.CH32V003):
        pytest.skip("the CH32V003 platform is not pinned in tinygfx_build.PLATFORMS")
    defines = {"TFT_RED": "0x1234", "TGFX_FOREIGN_RED": "0x1234"} if foreign else None
    base = tb.compile_construct("base")
    got = tb.compile_construct("color", defines=defines)
    # They are macros, so not one byte may be added
    assert got["flash"] == base["flash"], (
        f"the colour constants alone added {got['flash'] - base['flash']} B")


def test_text_wrap_macro():
    """`TINYGFX_TEXT_WRAP` defaults to 0 and must cost **not one byte** there.

    Setting it to 1 buys a price tag: wrapping has to know how wide a character
    is before drawing it, which is a second entry point into the font decoder
    (`advance`). See docs/API.md. The number is always printed.
    """
    if not tb.can_build(tb.CH32V003):
        pytest.skip("the CH32V003 platform is not pinned in tinygfx_build.PLATFORMS")
    off = tb.compile_construct("p1")
    on = tb.compile_construct("p1", defines={"TINYGFX_TEXT_WRAP": 1})
    cost = on["flash"] - off["flash"]
    print(f"  TINYGFX_TEXT_WRAP=1                                        +{cost} B")
    assert cost > 0, "setting it to 1 added nothing; the wrapping path is not being built"
    assert cost <= 260, f"wrapping costs {cost} B, far from the 160 B in the docs"
