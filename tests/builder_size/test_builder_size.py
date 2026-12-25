"""The sketches TinyGFXBuilder writes build on real boards, whatever the settings, and take the RAM the page says."""

import json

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
    (M5, "several"), (M5, "bands"), (M5, "minimal"), (M5, "setcolor"), (M5, "classbands"), (M5, "esp32spi"), (M5, "esp32i2c"),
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
