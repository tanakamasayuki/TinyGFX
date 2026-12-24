"""TinyGFXText16: big text only, no buffer, on a monochrome OLED.

The bytes the real TinyGFXBusI2C sends are put back into a model of the
controller's memory and compared with what the 7x14 table says should be
there. See textonly16.ino.
"""

from pathlib import Path

import tgfx_check as tc

SKETCH = Path(__file__).parent


def test_textonly16(dut):
    dut.expect("TEST start textonly16", timeout=20)
    dut.expect("TEST done", timeout=60)
    r = tc.report(SKETCH)

    assert r["columns"] == 18
    assert r["begin_not_cleared"] == 0, f"{r['begin_not_cleared']} bytes left after begin()"

    # Two pages of seven columns a character; each page of each character is
    # positioned on its own
    assert r["sh_hello_diff"] == 0, f"SH1106: {r['sh_hello_diff']} bytes differ"
    assert r["sh_hello_lit"] > 0, "nothing was drawn"
    assert r["sh_hello_bytes"] == 5 * 14
    assert r["sh_hello_positions"] == 5 * 2
    assert r["ssd_hello_diff"] == 0, f"SSD1306: {r['ssd_hello_diff']} bytes differ"

    assert r["cursor_diff"] == 0, "setCursor / newline put characters in the wrong place"
    assert r["oddrow_diff"] == 0, "a line starting on an odd row is wrong"
    assert r["wrap_diff"] == 0, "the character that did not fit was not moved down a line"
    assert r["offscreen_bytes"] == 0, "drew a line whose bottom half is off the glass"
    assert r["lastline_diff"] == 0, "the last line was not drawn"
    assert r["invert_diff"] == 0, "inverted text is wrong"
    assert r["symbol_diff"] == 0, "the symbol block is indexed wrongly"
    assert r["unknown_bytes"] == 0, "a code the font does not have drew something"

    assert r["eol_diff"] == 0, "clearToEndOfLine() left the old digits, or moved the cursor"
    assert r["to_diff"] == 0, "clearTo() left the old digits, cleared too far, or moved the cursor"
    assert r["clearline_left"] == 0, "clearLine() left something on the line's two rows"
    assert r["clearline_others_touched"] == 0, "clearLine() touched other rows"

    assert r["mix_diff"] == 0, "TinyGFXText and TinyGFXText16 disagree on where things are"
    assert r["mix_cursor_x"] == 28

    assert r["flip_diff"] == 0, "flipped, the glass is not at the other end of the memory"
