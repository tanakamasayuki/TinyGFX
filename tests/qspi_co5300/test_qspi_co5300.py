"""AMOLED over QSPI: does what the CO5300 driver sends make the picture?

qspi_co5300.ino holds a model of the controller on the six pins, which counts
what the real one would answer with a wrong picture or none. The bus for an ESP32
runs on a stand-in for the SPI driver of ESP-IDF, in common_libs/tgfx_idf.
"""

from pathlib import Path

import pytest

import tgfx_check as tc

SKETCH = Path(__file__).parent
W, H = 140, 116
WHOLE = W * H


def test_qspi_co5300(dut):
    dut.expect("TEST start qspi_co5300|TEST skip qspi_co5300", timeout=60)
    if not (SKETCH / "output").exists():
        pytest.skip("this host core has no bus probe")
    dut.expect("TEST done", timeout=120)
    r = tc.report(SKETCH)

    def got(name):
        return tuple(r[f"{name}_{k}"] for k in ("ok", "wrong", "pixels", "windows"))

    assert r["bad_setups"] == 0

    # begin() leaves it on, black, and at half its brightness.
    assert (r["begin"], r["begin_on"], r["begin_resets"], r["begin_madctl"]) == (1, 1, 10, 0)
    assert (r["begin_brightness"], r["begin_control"]) == (128, 0x20)
    assert got("black") == (1, 0, WHOLE, 1)

    # With a buffer for the whole screen, only what has changed is sent.
    assert got("nothing_new") == (1, 0, 0, 0)
    assert got("first") == (1, 0, WHOLE, 1)
    assert got("pixel") == (1, 0, 4, 1)
    for rot in range(4):
        assert got(f"rot{rot}") == (1, 0, WHOLE, 1), rot
    assert got("render") == (1, 0, WHOLE, 1)
    assert got("part") == (1, 0, 52 * 42, 1)
    assert got("after_part") == (1, 0, 10 * 10, 1)
    assert (r["sleep"], r["awake"], r["inverted"], r["brightness"]) == (1, 1, 1, 200)

    # A sketch that shows everything as it is drawn, by an endTransaction() of its own.
    assert got("at_once")[:2] == (1, 0)
    assert got("at_once_part") == (1, 0, 10 * 10, 1)

    # Bands: the same picture at every rotation. An odd row of the buffer stays unused.
    part = {0: 52 * 44, 1: 44 * 52, 2: 52 * 44, 3: 44 * 52}
    # dma16 is the bus for an ESP32, on a stand-in for its SPI driver.
    for name, rows in (("band16", 16), ("band3", 2), ("dma16", 16)):
        for rot in range(4):
            assert got(f"{name}_{rot}") == (1, 0, WHOLE, -(-H // rows)), (name, rot)
            assert got(f"{name}_part{rot}")[:3] == (1, 0, part[rot]), (name, rot)
        assert (r[f"{name}_madctl"], r[f"{name}_display"], r[f"{name}_past_buffer"]) == (8, 0, 0), name
    assert r["band16_part0_windows"] == 2, "a narrow part takes more rows at a time"
    assert got("off_screen") == (1, 0, 0, 0)
    assert got("corner") == (1, 0, 16 * 10, 1)

    for name in ("mixed_a", "mixed_b"):
        assert got(name) == (1, 0, W * 12, 1), "colours and pixels in one transfer"
    assert (r["idf_no_device"], r["idf_ready"], r["idf_taken"]) == (0, 1, 0)
    assert r["idf_transfers"] > 0

    bad = {k: v for k, v in r.items() if k.startswith("bad_") and v}
    assert not bad
