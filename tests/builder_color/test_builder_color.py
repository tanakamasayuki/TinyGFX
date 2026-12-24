"""Sketches from TinyGFXBuilder for a colour panel, run whole.

No expected image is stored: what arrives at the panel is what the page shows.
"""

from pathlib import Path

import pytest
from PIL import ImageChops

import builder_tool as bt
import tgfx_check as tc

SKETCH = Path(__file__).parent


def test_builder_color(dut):
    dut.expect("TEST start builder_color|TEST skip builder_color", timeout=20)
    if not (SKETCH / "output").exists():
        pytest.skip("this host core has no bus probe")
    dut.expect("TEST done", timeout=120)
    shown = bt.preview(bt.SAMPLES / "ColorDisplay.tinygfx.json", "Main", {}, SKETCH / "output" / "preview.ppm")
    for name in ("straight", "bands"):
        box = ImageChops.difference(tc.image(SKETCH, name), shown).getbbox()
        assert box is None, f"{name}: the panel differs from the preview at {box}"

    # A shorter value written over a longer one leaves nothing of it.
    shown = bt.preview(bt.SAMPLES / "ColorDisplay.tinygfx.json", "Main", {"temp": "7"}, SKETCH / "output" / "preview.ppm")
    box = ImageChops.difference(tc.image(SKETCH, "over"), shown).getbbox()
    assert box is None, f"writing over a value leaves something at {box}"
