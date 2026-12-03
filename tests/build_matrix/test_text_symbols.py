"""TGFX_SYM_* without TINYGFX_TEXT_SYMBOLS stops the build with a message that
says what to add - not with an unexplained "expected ')'".

Tier 2: only compiled, on the Uno.
"""

import pytest

import tinygfx_build as tb

pytestmark = [
    pytest.mark.slow,
    pytest.mark.skipif(not tb.have_arduino_cli(), reason="no arduino-cli"),
]

FQBN = "arduino:avr:uno"
BODY = """#include <TinyGFX.h>
#include <TinyGFX/BusI2C.h>
#include <TinyGFX/panels/SSD1306_128x64.h>
#include <TinyGFX/Text.h>
TinyGFXBusI2C bus(Wire, 0x3C);
TinyGFXText<TINYGFX_PANEL> text(bus);
void setup() { text.print("23" TGFX_SYM_DEG "C"); }
void loop() {}
"""


def _sketch(tmp_path, name, head):
    d = tmp_path / name
    d.mkdir()
    (d / f"{name}.ino").write_text(head + BODY)
    return d


def test_special_symbol_without_the_switch_explains_itself(tmp_path):
    sketch = _sketch(tmp_path, "symoff", "")
    with pytest.raises(tb.BuildError) as e:
        tb.compile_sketch(sketch, FQBN)
    assert "add #define TINYGFX_TEXT_SYMBOLS 1" in str(e.value), (
        f"the error does not say what to add:\n  {e.value}")


def test_special_symbol_with_the_switch_builds(tmp_path):
    sketch = _sketch(tmp_path, "symon", "#define TINYGFX_TEXT_SYMBOLS 1\n")
    tb.compile_sketch(sketch, FQBN)
