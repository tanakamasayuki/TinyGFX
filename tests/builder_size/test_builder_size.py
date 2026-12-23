"""The builder's reference headers build everywhere, and what they weigh.

`tests/common_libs/tgfx_builder/` holds what TinyGFXBuilder has to produce
(docs/builder/CONCEPT.ja.md). The minimal one is fixed to an M5Stack's pins.
"""

from pathlib import Path

import pytest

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
