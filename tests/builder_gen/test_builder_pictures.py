"""The pictures of the page in docs/BUILDER*.md (pictures.mjs), taken again on request:

    TINYGFX_UPDATE_PICTURES=1 uv run pytest builder_gen/test_builder_pictures.py

They show the fonts of the machine they are taken on, so nothing is compared.
"""

import os
import shutil
from pathlib import Path

import pytest
from PIL import Image

import builder_tool as bt
import tinygfx_build as tb

OUT = Path(__file__).parent / "output" / "pictures"
PICTURES = tb.REPO / "docs" / "images" / "builder"


@pytest.mark.skipif(not os.environ.get("TINYGFX_UPDATE_PICTURES"), reason="only with TINYGFX_UPDATE_PICTURES=1")
def test_pictures():
    chrome = next(filter(None, map(shutil.which, ("google-chrome", "chromium", "chromium-browser"))), None)
    assert chrome, "no Chrome"
    assert "ok" in bt.node(chrome, OUT, script="pictures.mjs")
    PICTURES.mkdir(parents=True, exist_ok=True)
    for shot in sorted(OUT.glob("*.png")):
        # They are part of the library, so with a palette: the colors of the page exactly, the rest nearly.
        image = Image.open(shot).convert("RGB")
        common = sorted(image.getcolors(1 << 24), reverse=True)[:256]
        palette = Image.new("P", (1, 1))
        palette.putpalette([v for _, color in common for v in color])
        image.quantize(palette=palette, dither=Image.Dither.NONE).save(PICTURES / shot.name, optimize=True)
