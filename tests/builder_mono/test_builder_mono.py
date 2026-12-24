"""The monochrome reference header: what TinyGFXBuilder has to produce, drawn.

docs/builder/CONCEPT.ja.md, §11.
"""

from pathlib import Path

from PIL import ImageChops

import builder_tool as bt
import tgfx_check as tc

SKETCH = Path(__file__).parent


def test_builder_mono(dut):
    dut.expect("TEST start builder_mono", timeout=20)
    dut.expect("TEST done", timeout=60)
    assert tc.report(SKETCH)["begin"] == 1
    assert tc.colors(tc.image(SKETCH, "begin")) == {tc.BLACK: 128 * 64}, (
        "begin() did not leave a black screen")

    # A page at a time over I2C, or in memory with the value replaced in place.
    banded, memory = tc.image(SKETCH, "banded"), tc.image(SKETCH, "memory")
    box = ImageChops.difference(banded, memory).getbbox()
    assert box is None, f"render() and drawing in memory differ: bbox={box}"

    # The heading, the value and the line are there; the reserved area is not touched.
    for name, area in (("heading", (0, 0, 24, 13)), ("value", (64, 0, 112, 13)), ("line", (0, 16, 128, 17))):
        assert tc.WHITE in tc.colors(banded.crop(area)), f"the {name} is missing"
    assert tc.colors(banded.crop((0, 20, 128, 64))) == {tc.BLACK: 128 * 44}

    # And it is the picture the page showed.
    shown = bt.preview("MonoDisplay", "Main", {"temp": "7"}, SKETCH / "output" / "preview.ppm")
    box = ImageChops.difference(banded, shown).getbbox()
    assert box is None, f"the preview differs from what TinyGFX draws: bbox={box}"

    pictures = tc.image(SKETCH, "pictures")
    assert tc.colors(pictures.crop((32, 0, 64, 31))).keys() == {tc.BLACK, tc.WHITE}, "a dithered picture has no two colours"
    shown = bt.preview("EveryMono", "Main", {}, SKETCH / "output" / "pictures_preview.ppm")
    box = ImageChops.difference(pictures, shown).getbbox()
    assert box is None, f"the preview of the pictures differs from what TinyGFX draws: bbox={box}"
