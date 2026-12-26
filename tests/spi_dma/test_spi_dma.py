"""The DMA bus and the canvas with two buffers: the right picture, and no buffer touched on its way."""

from pathlib import Path

import pytest

import tgfx_check as tc

SKETCH = Path(__file__).parent
W, H = 140, 116


def test_spi_dma(dut):
    dut.expect("TEST start spi_dma|TEST skip spi_dma", timeout=60)
    if not (SKETCH / "output").exists():
        pytest.skip("this host core has no bus probe")
    dut.expect("TEST done", timeout=120)
    r = tc.report(SKETCH)
    assert (r["begin"], r["none"], r["past_buffer"]) == (1, 0, 0)
    assert {k: v for k, v in r.items() if k.startswith("bad_") and v} == {}
    assert (r["direct_ok"], r["direct_wrong"]) == (1, 0)

    def bands(rows, w, h):
        return -(-h // min(h, rows * W // w))

    for name, rows, two in (("one", 16, False), ("two", 16, True), ("rows1", 1, True), ("large", H, True), ("nine", 9, True), ("psram", 16, True)):
        for what, w, h in ((name, W, H), (f"{name}_part", 51, 43)):
            assert (r[f"{what}_ok"], r[f"{what}_wrong"], r[f"{what}_pixels"]) == (1, 0, w * h), what
            if name != "psram" and two:  # all but the first are drawn while the one before is sent
                assert r[f"{what}_together"] == bands(rows, w, h) - 1, what
