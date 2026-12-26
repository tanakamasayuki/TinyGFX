"""The sketches TinyGFXBuilder writes build on real boards, whatever the settings, and take the RAM the page says."""

import json
import re

import pytest

import builder_tool as bt
import tinygfx_build as tb

V003, UNO, M5 = "ch32-riscv-ug:ch32rv:CH32V003", "arduino:avr:uno", "esp32:esp32:m5stack_core"

pytestmark = [
    pytest.mark.slow,
    pytest.mark.skipif(not tb.have_arduino_cli(), reason="no arduino-cli"),
]


@pytest.mark.parametrize("fqbn,name", [
    (V003, "base"), (V003, "every"), (V003, "tuned"), (V003, "oled"), (V003, "several"), (V003, "pages"), (V003, "files"), (V003, "bands"), (V003, "color"), (V003, "mono"), (V003, "setcolor"), (V003, "setbands"), (V003, "setmono"), (V003, "classcolor"), (V003, "classbands"), (V003, "classmono"), (V003, "classpages"),
    (UNO, "every"), (UNO, "spioled"), (UNO, "tuned"), (UNO, "several"), (UNO, "pages"), (UNO, "files"), (UNO, "bands"), (UNO, "color"), (UNO, "setcolor"), (UNO, "setmono"), (UNO, "classcolor"), (UNO, "classbands"), (UNO, "classpages"),
    (M5, "several"), (M5, "bands"), ("esp32:esp32:esp32s3", "whole"), (M5, "minimal"), (M5, "setcolor"), (M5, "classbands"), (M5, "esp32spi"), (M5, "esp32i2c"),
])
def test_generated_sketch_builds(fqbn, name, tmp_path):
    sketch = tmp_path / name
    sketch.mkdir()
    made = json.loads(bt.node("all", name))  # the lines it holds as comments are built too
    for f in made["files"]:
        (sketch / (f"{name}.ino" if f["name"].endswith(".ino") else f["name"])).write_text(f["text"])
    r = tb.compile_sketch(sketch, fqbn)
    told = made["ram"].get({V003: "ch32v003", UNO: "uno"}.get(fqbn))
    print(f"  {fqbn:<32} {name:<8} flash={r['flash']:>7} ram={r['ram']} told={told}")
    assert told is None or abs(told - r["ram"]) <= 30, f"the page tells {told} B of RAM: see web/src/ram.js"


def guide_example(lang, header):
    """What the guide says to write into OwnDisplay.h for the panel of this header."""
    text = (tb.REPO / "docs" / f"BUILDER{lang}.md").read_text()
    return next(b for b in re.findall(r"^```cpp\n(.*?)^```$", text, re.M | re.S) if header in b and "void startDisplay()" in b)


@pytest.mark.parametrize("fqbn,header,code,panel", [
    ("esp32:esp32:esp32s3", "TinyGFX/DriverCO5300.h", {"form": "class", "files": "each"}, {"width": 468, "height": 468, "mono": False, "send": "render"}),
    ("esp32:esp32:esp32", "TinyGFX/DriverSSD1681.h", {"form": "plain", "files": "two", "example": "all"}, {"width": 200, "height": 200, "mono": True, "send": "epaper"}),
])
def test_panel_of_the_guide_builds(fqbn, header, code, panel, tmp_path):
    """A panel that the page does not list, set up as the guide shows, with the lines that change a value in use."""
    own = guide_example("", header)
    bare = [re.sub(r"//.*|\s", "", x) for x in (own, guide_example(".ja", header))]
    assert bare[0] == bare[1], "the two guides differ"
    sketch = tmp_path / "own"
    sketch.mkdir()
    made = json.loads(bt.node("files", bt.SAMPLES / "ColorDisplay.tinygfx.json", json.dumps({"code": code, "panel": {"id": "custom", **panel}})))
    for f in made:
        text = f["text"]
        if f["name"] == "OwnDisplay.h":
            text = "#pragma once\n" + own
        elif f["own"]:
            text = re.sub(r"^  // (?=(snprintf|draw\w+|panel|lcd|mainScreen)\b)", "  ", text, flags=re.M)
            assert "panel." in text or "mainScreen.battery(" in text
        (sketch / ("own.ino" if f["name"].endswith(".ino") else f["name"])).write_text(text)
    r = tb.compile_sketch(sketch, fqbn)
    print(f"  {fqbn:<32} {header} flash={r['flash']:>7} ram={r['ram']}")
