"""The preview in TinyGFXBuilder's page is what TinyGFX draws, to the pixel."""

from pathlib import Path

import pytest
from PIL import ImageChops

import builder_tool as bt
import tgfx_check as tc

SKETCH = Path(__file__).parent


def test_builder_every(dut):
    dut.expect("TEST start builder_every", timeout=20)
    dut.expect("TEST done", timeout=60)
    r = tc.report(SKETCH)
    assert (r["begin"], r["width"], r["height"]) == (1, 320, 240), "the rotation was not applied"
    assert (r["alarm"], r["touch"]) == (238025, 3), "the place of an item is wrong"
    for screen in ("Shapes", "Texts", "Dialog"):
        real = tc.image(SKETCH, screen)
        assert len(tc.colors(real)) > 2, "hardly anything was drawn"
        shown = bt.preview("EveryDisplay", screen, {}, SKETCH / "output" / f"{screen}_preview.ppm")
        box = ImageChops.difference(real, shown).getbbox()
        assert box is None, f"{screen}: the preview differs from TinyGFX at {box}"
