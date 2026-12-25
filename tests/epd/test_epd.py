"""E-paper: does what a driver sends make the picture on the glass?

epd.ino holds a model of each controller. A model keeps both of its pictures, and
a pixel that is not driven stays as it is. So a wrong idea of what is on the
glass shows as traces of an old picture.
"""

from pathlib import Path

import pytest

import tgfx_check as tc

SKETCH = Path(__file__).parent
# The bytes of a frame.
CHIPS = {"ssd1681": 200 // 8 * 200, "jd79653a": 200 // 8 * 200, "ssd1677": 800 // 8 * 480}


def test_epd(dut):
    dut.expect("TEST start epd|TEST skip epd", timeout=20)
    if not (SKETCH / "output").exists():
        pytest.skip("this host core has no bus probe")
    dut.expect("TEST done", timeout=60)
    r = tc.report(SKETCH)

    for chip, whole in CHIPS.items():
        def one(name, key):
            return r[f"{chip}_{name}_{key}"]

        def got(name):
            return tuple(one(name, k) for k in ("ok", "wrong", "full", "fast", "pixels"))

        # begin() sets the panel up and shows nothing.
        assert got("begin") == (1, 0, 0, 0, 0), chip

        # The first is a full one and fills both pictures, whatever was asked for.
        assert got("first") == (1, 0, 1, 0, 2 * whole), chip
        for n in range(1, 5):
            assert got(f"fast{n}") == (1, 0, 0, 1, whole), (chip, n)
        assert got("full") == (1, 0, 1, 0, 2 * whole), chip
        assert got("again") == (1, 0, 0, 1, whole), chip

        # Asleep: gives up after a while, having sent nothing. Awake: starts over.
        assert (one("sleep", "ok"), one("sleep", "asleep")) == (1, 1), chip
        assert (one("asleep", "ok"), one("asleep", "bytes")) == (0, 0), chip
        assert got("awake") == (1, 0, 1, 0, 2 * whole), chip
        assert one("stuck", "ok") == 0, chip

        # Bands: one refresh a frame, the same picture at every rotation.
        for name, frame in (("band8", whole), ("band7", whole), ("odd", 16 * 250)):
            assert got(name) == (1, 0, 2, 3, 7 * frame), (chip, name)
            assert (one(name, "display"), one(name, "past_buffer")) == (0, 0), (chip, name)

        for k in ("while_busy", "outside_txn", "cs_high", "past_memory", "refused", "open"):
            assert one("bad", k) == 0, (chip, k)

        im = tc.image(SKETCH, f"{chip}_first")
        assert len(im.getcolors()) == 2, chip

    # The size, the direction and the window, low byte first.
    assert {k: r[f"ssd1681_setup_{k}"] for k in ("01", "11", "18", "3C", "44", "45")} == {
        "01": 199, "11": 3, "18": 0x80, "3C": 0x05, "44": 24 << 8, "45": 199 << 16}
    assert {k: r[f"ssd1677_setup_{k}"] for k in ("01", "11", "18", "3C", "44", "45")} == {
        "01": 0x02 << 16 | 479, "11": 1, "18": 0x80, "3C": 0x01, "44": 799 << 16, "45": 479}
