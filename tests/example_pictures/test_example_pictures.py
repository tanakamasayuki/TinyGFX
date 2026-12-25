"""The pictures in the documentation are what the examples draw.

Each example is run whole on the host, through its real bus, into a model of
its panel (example_pictures.ino). What comes out has to be, pixel for pixel, the
picture docs/images/examples/ holds - so a change to an example or to the
drawing cannot leave an old picture behind.

After a change that is meant:

    TINYGFX_UPDATE_PICTURES=1 uv run pytest example_pictures
"""

import os
from pathlib import Path

from PIL import Image, ImageChops

import tinygfx_build as tb

#: What the sketch fills a color panel with before the example starts.
UNTOUCHED = (0xA8, 0, 0xA8)
OUT = Path(__file__).parent / "output"
PICTURES = tb.REPO / "docs" / "images" / "examples"
#: A 128x64 is small on a page: twice the size, pixel for pixel.
SCALE = {128: 3}


def test_example_pictures(dut):
    dut.expect("TEST start example_pictures", timeout=20)
    dut.expect("TEST done", timeout=120)

    drawn = {p.stem: Image.open(p).convert("RGB") for p in OUT.glob("*.ppm")}
    examples = {p.name for p in (tb.REPO / "examples").iterdir() if p.is_dir()}
    assert {n.split("-")[0] for n in drawn} == examples, "an example has no picture"

    differ = []
    for name, image in sorted(drawn.items()):
        assert len(image.getcolors(1 << 16)) > 1, f"{name}: nothing was drawn"
        assert UNTOUCHED not in {c for _, c in image.getcolors(1 << 16)}, f"{name}: part of the panel was never drawn on"
        k = SCALE.get(image.width, 1)
        image = image.resize((image.width * k, image.height * k), Image.NEAREST)
        file = PICTURES / f"{name}.png"
        if os.environ.get("TINYGFX_UPDATE_PICTURES"):
            file.parent.mkdir(parents=True, exist_ok=True)
            image.quantize(256).save(file, optimize=True)
        same = file.exists() and Image.open(file).size == image.size
        if not same or ImageChops.difference(Image.open(file).convert("RGB"), image).getbbox():
            differ.append(name)
    assert not differ, f"docs/images/examples is out of date: {', '.join(differ)}"

    left = {p.stem for p in PICTURES.glob("*.png")} - set(drawn)
    assert not left, f"pictures of nothing: {left}"
