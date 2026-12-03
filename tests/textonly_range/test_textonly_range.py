"""TinyGFXText with TINYGFX_TEXT_FIRST / TINYGFX_TEXT_LAST: only that range is
compiled into the font table, indexed from its first code."""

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
