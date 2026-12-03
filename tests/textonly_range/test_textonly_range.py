"""TinyGFXText with TINYGFX_TEXT_FIRST / TINYGFX_TEXT_LAST, and TinyGFXText16
with TINYGFX_TEXT16_FIRST / LAST: only that range is compiled into each font
table, indexed from its first code."""

from pathlib import Path

import tgfx_check as tc

SKETCH = Path(__file__).parent


def test_textonly_range(dut):
    dut.expect("TEST start textonly_range", timeout=20)
    dut.expect("TEST done", timeout=60)
    r = tc.report(SKETCH)
    assert r["table_bytes"] == 11 * 5, f"table is {r['table_bytes']} bytes, not 55"
    assert r["zero_sent"] == 5 and r["zero_bad"] == 0, "'0' is not the zero glyph"
    assert r["colon_sent"] == 5, "':' (the last code) is not there"
    assert r["outside_sent"] == 0, "a code outside the range drew something"
    assert r["space_sent"] == 5 and r["space_not_blank"] == 0, (
        "with the range cut above 0x20, a space must still draw five blank columns")

    # TinyGFXText16, '-'..':' - its own range, not the small font's
    assert r["big_table_bytes"] == 14 * 14, f"big table is {r['big_table_bytes']} bytes, not 196"
    assert r["big_inside_sent"] == 4 * 14, "a code inside the big range did not draw"
    assert r["big_outside_sent"] == 0, "a code outside the big range drew something"
    assert r["big_space_sent"] == 14 and r["big_space_not_blank"] == 0, (
        "with the big range cut above 0x20, a space must still draw 14 blank bytes")
