"""The builder's reference headers build everywhere, and what they weigh.

`tests/common_libs/tgfx_builder/` holds what TinyGFXBuilder has to produce
(docs/builder/CONCEPT.ja.md). The minimal one is fixed to an M5Stack's pins.
"""

from pathlib import Path

import pytest

import builder_tool as bt
import tinygfx_build as tb

HERE = Path(__file__).parent
HEADERS = tb.REPO / "tests" / "common_libs" / "tgfx_builder" / "src"
V003, UNO, M5 = "ch32-riscv-ug:ch32rv:CH32V003", "arduino:avr:uno", "esp32:esp32:m5stack_core"

pytestmark = [
    pytest.mark.slow,
    pytest.mark.skipif(not tb.have_arduino_cli(), reason="no arduino-cli"),
]


@pytest.mark.parametrize("fqbn,sketch", [
    (V003, "color"), (V003, "mono"),
    (UNO, "color"), (UNO, "mono"),
    (M5, "minimal"), (M5, "color"), (M5, "mono"),
])
def test_reference_header_builds(fqbn, sketch):
    r = tb.compile_sketch(HERE / sketch, fqbn, extra_include=[HEADERS])
    print(f"  {fqbn:<32} {sketch:<8} flash={r['flash']:>7} ram={r['ram']}")
    assert r["flash"] <= r["max_flash"]


@pytest.mark.parametrize("fqbn,name", [
    (V003, "base"), (V003, "every"), (V003, "tuned"), (V003, "oled"), (V003, "several"), (V003, "pages"), (V003, "files"),
    (UNO, "every"), (UNO, "spioled"), (UNO, "tuned"), (UNO, "several"), (UNO, "pages"), (UNO, "files"),
    (M5, "several"), (M5, "esp32spi"), (M5, "esp32i2c"),
])
def test_generated_sketch_builds(fqbn, name, tmp_path):
    """The example sketch on the page compiles as it stands, whatever the settings."""
    sketch = tmp_path / name
    sketch.mkdir()
    (sketch / f"{name}.ino").write_text(bt.node("variant", name, sketch))
    r = tb.compile_sketch(sketch, fqbn)
    print(f"  {fqbn:<32} {name:<8} flash={r['flash']:>7} ram={r['ram']}")
