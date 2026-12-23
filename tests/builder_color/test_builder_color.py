"""The colour reference header: what TinyGFXBuilder has to produce, drawn.

docs/builder/CONCEPT.ja.md, §11. No expected image is stored; the
invariants below hold whatever the layout is.
"""

from pathlib import Path

import pytest
from PIL import ImageChops

import builder_tool as bt
import tgfx_check as tc

SKETCH = Path(__file__).parent

# x, y, w, h of what the header declares
BOXES = {"battery": (180, 6, 52, 16), "temp": (68, 50, 132, 40), "humidity": (68, 108, 132, 16)}
GRAPH = (8, 140, 224, 92)


def differs(a, b):
    """The pixels where two images differ."""
    return tc.lit(ImageChops.difference(a, b))


def inside(p, box):
    x, y, w, h = box
    return x <= p[0] < x + w and y <= p[1] < y + h


def test_builder_color(dut):
    dut.expect("TEST start builder_color|TEST skip builder_color", timeout=20)
    if not (SKETCH / "output").exists():
        pytest.skip("this host core has no bus probe")
    dut.expect("TEST done", timeout=120)
    r = tc.report(SKETCH)
    im = {n: tc.image(SKETCH, n)
          for n in ("begin", "fixed", "long", "short", "fresh", "empty", "tile1", "tile7", "tile16")}

    assert r["begin"] == 1
    assert tc.colors(im["begin"]) == {tc.BLACK: 240 * 240}, "begin() did not leave a black screen"

    # A value touches its own box and nothing else, and every box is written to.
    changed = differs(im["fixed"], im["long"])
    stray = [p for p in changed if not any(inside(p, b) for b in BOXES.values())]
    assert not stray, f"a value drew outside its box: {sorted(stray)[:5]}"
    for name, box in BOXES.items():
        assert any(inside(p, box) for p in changed), f"{name} drew nothing"

    # Nothing of a longer value stays behind a shorter one, or behind nothing.
    assert not differs(im["short"], im["fresh"]), "a shorter value left some of the longer one"
    assert not differs(im["empty"], im["fixed"]), "an empty value left something in its box"

    # The reserved area belongs to the sketch.
    x, y, w, h = GRAPH
    assert tc.colors(im["fresh"].crop((x, y, x + w, y + h))) == {tc.BLACK: w * h}

    # Drawn directly or through TileCanvas, the picture is the same.
    for name in ("tile1", "tile7", "tile16"):
        assert r[name] == 1
        assert not differs(im[name], im["fresh"]), f"{name} differs from drawing directly"

    # And it is the picture the page showed.
    values = {"battery": "5%", "temp": "7", "humidity": "8%"}
    shown = bt.preview("ColorDisplay", "Main", values, SKETCH / "output" / "preview.ppm")
    assert not differs(shown, im["fresh"]), "the preview differs from what TinyGFX draws"
