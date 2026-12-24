"""TinyGFXText: text only, no buffer, on a monochrome OLED.

The bytes the real TinyGFXBusI2C sends are put back into a model of the
controller's memory and compared with what the font table says should be
there. See textonly.ino.
"""

from pathlib import Path

import tgfx_check as tc

SKETCH = Path(__file__).parent


def test_textonly(dut):
    dut.expect("TEST start textonly", timeout=20)
    dut.expect("TEST done", timeout=60)
    r = tc.report(SKETCH)

    # begin() clears the whole glass: 128 columns x 8 pages
    assert r["begin_not_cleared"] == 0, f"{r['begin_not_cleared']} bytes left after begin()"
    assert r["begin_bytes"] == 128 * 8

    # A run of text lands where it should, five bytes a character, and the
    # position is sent once - the controller's column moves on by itself
    assert r["sh_hello_diff"] == 0, f"SH1106: {r['sh_hello_diff']} bytes differ"
    assert r["sh_hello_lit"] > 0, "nothing was drawn"
    assert r["sh_hello_bytes"] == 5 * 5
    assert r["sh_hello_positions"] == 1, f"position sent {r['sh_hello_positions']} times"
    chunk = r["i2c_chunk"]
    assert r["sh_hello_data_tx"] == -(-25 // chunk), (
        f"25 bytes took {r['sh_hello_data_tx']} transmissions with a chunk of {chunk}; "
        "the characters of one print() are not being batched")
    assert r["ssd_hello_diff"] == 0, f"SSD1306: {r['ssd_hello_diff']} bytes differ"
    assert r["ssd_hello_positions"] == 1

    assert r["cursor_diff"] == 0, "setCursor / newline put characters in the wrong place"
    assert r["wrap_diff"] == 0, "the character that did not fit was not moved to the next row"
    assert r["offscreen_bytes"] == 0, "drew below the last row"
    assert r["invert_diff"] == 0, "inverted text is wrong"
    assert r["symbol_diff"] == 0, "the symbol block is indexed wrongly"
    assert r["unknown_bytes"] == 0, "a code the font does not have drew something"

    assert r["eol_diff"] == 0, "clearToEndOfLine() left the old digits, or moved the cursor"
    assert r["eol_invert_diff"] == 0, "inverted, clearToEndOfLine() did not light the rest of the row"
    assert r["to_bytes"] == 10, f"clearTo() sent {r['to_bytes']} bytes for two characters"
    assert r["to_nothing_bytes"] == r["to_bytes"], "clearTo() a column already passed cleared something"
    assert r["to_diff"] == 0, "clearTo() left the old digits, cleared too far, or moved the cursor"
    assert r["to_edge_bytes"] == 128 - 24 * 5, "clearTo() went past the edge of the glass"
    assert r["clearline_left"] == 0, "clearLine() left something on the row"
    assert r["clearline_others_touched"] == 0, "clearLine() touched other rows"

    assert r["flip_remap"] == 0xA0 and r["flip_scan"] == 0xC0, "setFlip(true) did not turn the panel"
    assert r["flip_diff"] == 0, "flipped, the glass is not at the other end of the memory"
    assert r["unflip_remap"] == 0xA1, "setFlip(false) did not turn it back"


def test_font_is_current():
    """TextFont5x8.h is what tools/gen_text_font.py writes today.

    The generator reads the misc-fixed BDF from tools/cache/, fetching it on
    first use; without it (and offline) there is nothing to compare against.
    """
    import subprocess

    import pytest

    root = SKETCH.parent.parent
    if not (root / "tools" / "cache" / "5x8.bdf").exists():
        pytest.skip("tools/cache/5x8.bdf is not there; run tools/gen_text_font.py once")
    r = subprocess.run(["python3", str(root / "tools" / "gen_text_font.py"), "--check"],
                       capture_output=True, text=True)
    assert r.returncode == 0, r.stdout + r.stderr
