"""E-paper with greys: does what the IT8951 driver sends make the picture?

epd_it8951.ino holds a model of the controller, which counts what the real one
would answer with a hang or a wrong picture.
"""

from pathlib import Path

import pytest

import tgfx_check as tc

SKETCH = Path(__file__).parent
WHOLE = 960 // 2 * 540  # the bytes of a frame

# The refreshes, one digit each after the 9: 0 clears, 1 is fast, 2 has greys.
NONE, CLEAR_GREY, CLEAR_FAST, GREY, FAST = 9, 902, 901, 92, 91


def test_epd_it8951(dut):
    dut.expect("TEST start epd_it8951|TEST skip epd_it8951", timeout=20)
    if not (SKETCH / "output").exists():
        pytest.skip("this host core has no bus probe")
    dut.expect("TEST done", timeout=120)
    r = tc.report(SKETCH)

    def got(name):
        return tuple(r[f"{name}_{k}"] for k in ("ok", "wrong", "modes", "bytes"))

    assert r["bad_setups"] == 0

    # begin() sets it up and shows nothing.
    assert (r["begin"], r["begin_refreshes"], r["begin_resets"]) == (1, 0, 1)
    assert (r["reg_packed"], r["reg_address"]) == (1, 0x123400)

    # The first picture clears the glass before it, whatever was asked for.
    assert got("first") == (1, 0, CLEAR_GREY, 2 * WHOLE)
    assert len(tc.image(SKETCH, "first").getcolors()) == 16
    assert (r["clock_read"], r["clock_pixels"]) == (2_000_000, 20_000_000)
    assert (r["busy"], r["idle"]) == (1, 1)

    # Only what has changed is sent, in columns of eight.
    assert got("nothing_new") == (1, 0, NONE, 0)
    assert got("small") == (1, 0, FAST, 40 // 2 * 20)
    assert tuple(r[f"small_{k}"] for k in "xywh") == (96, 300, 40, 20)
    for rot in range(4):
        assert got(f"rot{rot}") == (1, 0, GREY, WHOLE), rot
        assert got(f"fast{rot}") == (1, 0, FAST, WHOLE), rot

    # A part out of the same buffer.
    assert got("before_part") == (1, 0, GREY, WHOLE)
    assert got("part") == (1, 0, GREY, 200 // 2 * 150)
    assert got("after_part") == (1, 0, FAST, 16 // 2 * 16)
    assert got("failed") == (0, 0, NONE, 0)
    assert got("after_failed") == (1, 0, FAST, 200 // 2 * 150)
    assert got("render") == (1, 0, GREY, WHOLE)
    assert got("render_all") == (1, 0, NONE, 0)

    # Asleep: gives up after a while, having sent nothing. Awake: starts over.
    assert r["sleep"] == 1
    assert got("asleep") == (0, 0, NONE, 0)
    assert got("awake") == (1, 0, CLEAR_FAST, 2 * WHOLE)
    assert (r["hung"], r["stuck"]) == (0, 0)
    assert r["stuck_ms"] < 2 * 1500, "one timeout, not one for every word"

    # Bands: one refresh a frame, the same picture at every rotation.
    part = {0: 256 * 203, 1: 208 * 251, 2: 256 * 203, 3: 208 * 251}
    for name in ("band48", "band7"):
        for rot in range(4):
            first = rot == 0
            assert got(f"{name}_{rot}") == (
                1, 0, CLEAR_GREY if first else GREY, WHOLE * (2 if first else 1)), (name, rot)
            assert got(f"{name}_part{rot}") == (1, 0, FAST, part[rot] // 2), (name, rot)
        assert (r[f"{name}_display"], r[f"{name}_past_buffer"]) == (0, 0), name
    assert got("off_screen") == (1, 0, NONE, 0)
    assert got("corner") == (1, 0, GREY, 16 // 2 * 10)
    assert (r["bands_whole"], r["bands_narrow"]) == (12, 2)

    assert r["silent"] == 0, "begin() with MISO not connected"

    bad = {k: v for k, v in r.items() if k.startswith("bad_") and v}
    assert not bad
