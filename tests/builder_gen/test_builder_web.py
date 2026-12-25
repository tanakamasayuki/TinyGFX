"""The TinyGFXBuilder page in a real browser, start to finish (web.mjs)."""

import shutil
import zipfile
from pathlib import Path

import pytest

import builder_tool as bt

OUT = Path(__file__).parent / "output"


def test_page():
    chrome = next(filter(None, map(shutil.which, ("google-chrome", "chromium", "chromium-browser"))), None)
    if chrome is None:
        pytest.skip("no Chrome")
    assert "ok" in bt.node(chrome, OUT, script="web.mjs")
    with zipfile.ZipFile(OUT / "RoomScreens.zip") as z:
        assert z.testzip() is None
        assert "RoomScreens/AlertScreen.h" in z.namelist()
