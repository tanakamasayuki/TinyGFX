"""A sketch from TinyGFXBuilder for a monochrome panel, run whole."""

from pathlib import Path

from PIL import ImageChops

import builder_tool as bt
import tgfx_check as tc

SKETCH = Path(__file__).parent


def test_builder_mono(dut):
    dut.expect("TEST start builder_mono", timeout=20)
    dut.expect("TEST done", timeout=60)
    for name, values in (("setup", {}), ("class", {}), ("changed", {"temp": "7"})):
        real = tc.image(SKETCH, name)
        assert tc.colors(real).keys() == {tc.BLACK, tc.WHITE}
        shown = bt.preview(bt.SAMPLES / "MonoDisplay.tinygfx.json", "Main", values, SKETCH / "output")
        box = ImageChops.difference(real, shown).getbbox()
        assert box is None, f"{name}: the panel differs from the preview at {box}"
