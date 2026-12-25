"""E-paper: does what the driver sends make the picture on the glass?

epd.ino holds a model of an SSD1681 that keeps both of its pictures and moves
only the pixels in which they differ at a fast refresh, as the panel does. So a
wrong idea of what is on the glass shows as traces of an old picture.
"""

from pathlib import Path

import pytest

import tgfx_check as tc

SKETCH = Path(__file__).parent
FRAME = 200 // 8 * 200


def test_epd(dut):
    dut.expect("TEST start epd|TEST skip epd", timeout=20)
    if not (SKETCH / "output").exists():
        pytest.skip("this host core has no bus probe")
    dut.expect("TEST done", timeout=60)
    r = tc.report(SKETCH)

    def got(name):
        return tuple(r[f"{name}_{k}"] for k in ("ok", "wrong", "full", "fast", "pixels"))

    # begin() sets the size and shows nothing.
    assert got("begin") == (1, 0, 0, 0, 0)
    assert (r["reg01"], r["reg11"], r["reg44"]) == (199, 0x03, 24 << 8)
    assert (r["reg45"], r["reg45end"], r["reg3C"], r["reg18"]) == (0, 199, 0x05, 0x80)

    # The first is a full one and fills both pictures, whatever was asked for.
    assert got("first") == (1, 0, 1, 0, 2 * FRAME)
    for n in range(1, 5):
        assert got(f"fast{n}") == (1, 0, 0, 1, FRAME), n
    assert got("full") == (1, 0, 1, 0, 2 * FRAME)
    assert got("again") == (1, 0, 0, 1, FRAME)

    # Asleep: gives up after a while, having sent nothing. Awake: starts over.
    assert (r["sleep_ok"], r["sleep_reg"], r["asleep_ok"], r["asleep_bytes"]) == (1, 1, 0, 0)
    assert got("awake") == (1, 0, 1, 0, 2 * FRAME)
    assert r["stuck_ok"] == 0

    # Bands: one refresh a frame, the same picture at every rotation.
    for name, frame in (("band8", FRAME), ("band7", FRAME), ("odd", 16 * 250)):
        assert got(name) == (1, 0, 2, 3, 7 * frame), name
        assert (r[f"{name}_display"], r[f"{name}_past_buffer"]) == (0, 0), name

    for k in ("while_busy", "outside_txn", "cs_high", "past_memory", "open"):
        assert r[k] == 0, k

    im = tc.image(SKETCH, "first")
    assert len(im.getcolors()) == 2
