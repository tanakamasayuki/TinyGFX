"""The controllers that are sent registers of their own: GC9A01, JD9853, ILI9342E.

Three things are held here:

1. **all of the table arrives, unchanged, and before SLPOUT** - a wrong count in
   it shifts every command after it, which only real glass would show
2. what the two halves of `TinyGFXDriverDcs::init()` send around it is what every
   other colour panel is sent
3. the window: where the picture sits in the memory, and the rows sent first in
   the two rotations that swap the axes (GC9A01, JD9853)

**Whether the values are right cannot be known here.** They are LovyanGFX's, and
docs/DEVELOPMENT.md lists what has been seen on hardware.
"""

import re

import pytest
import tgfx_check as tc
import tinygfx_build as tb

SWRESET, SLPOUT, COLMOD, INVOFF, INVON, NORON, MADCTL, DISPON = (
    0x01, 0x11, 0x3A, 0x20, 0x21, 0x13, 0x36, 0x29)
CASET, RASET, RAMWR = 0x2A, 0x2B, 0x2C

# What finishInit() and the driver are in charge of, and a table must leave alone.
COMMON = {SWRESET, SLPOUT, COLMOD, INVOFF, INVON, NORON, MADCTL, DISPON, CASET, RASET, RAMWR}

# driver: (inversion, MADCTL at rotation 0, what follows DISPON,
#          extra RASET in rotations 1 and 3, first row / column added per rotation)
WANT = {
    "GC9A01": (INVON, 0x08, [], True, {}),
    "JD9853": (INVOFF, 0x00, [(COLMOD, [0x05])], True, {2: (0, 80), 3: (80, 0)}),
    "ILI9342E": (INVON, 0x08, [], False, {}),
}
WIDTH = {"GC9A01": (240, 240), "JD9853": (240, 240), "ILI9342E": (320, 240)}


def split(values):
    """The recorded bytes as [(command, [arguments])]."""
    out = []
    for v in values:
        if v & 0x100:
            out.append((v & 0xFF, []))
        else:
            out[-1][1].append(v)
    return out


def sent(r, name):
    return split([r[f"{name}_{i}"] for i in range(r[f"{name}_n"])])


def table(driver):
    """kInit of the driver's header as [(command, [arguments])]."""
    text = (tb.REPO / "src" / "TinyGFX" / f"Driver{driver}.h").read_text()
    body = re.search(r"kInit\[\][^{]*\{(.*?)\};", text, re.S).group(1)
    v = [int(x, 0) for x in re.findall(r"0x[0-9A-Fa-f]+|\d+", re.sub(r"//.*", "", body))]
    out, i = [], 0
    while i < len(v):
        assert i + 1 < len(v) and i + 2 + v[i + 1] <= len(v), f"{driver}: a count runs past the table"
        out.append((v[i], v[i + 2:i + 2 + v[i + 1]]))
        i += 2 + v[i + 1]
    return out


def test_ownregs(dut):
    dut.expect("TEST start ownregs", timeout=20)
    dut.expect("TEST done", timeout=60)
    r = tc.report(tb.REPO / "tests" / "ownregs")

    for d, (inv, madctl, after, far, off) in WANT.items():
        regs = table(d)
        assert not COMMON & {c for c, _ in regs}, f"{d}: the table sends what init() sends itself"
        want = ([(SWRESET, [])] + regs
                + [(SLPOUT, []), (COLMOD, [0x55]), (inv, []), (NORON, []), (MADCTL, [madctl]), (DISPON, [])]
                + after)
        assert sent(r, f"{d}_init") == want, f"{d}: init() sent something else"
        assert r[f"{d}_open"] == 0, f"{d}: a transaction is left open"

        for rot in range(4):
            assert r[f"{d}_w{rot}"] == WIDTH[d][rot & 1], f"{d}: width in rotation {rot}"
            ox, oy = off.get(rot, (0, 0))
            win = [(CASET, [0, 1 + ox, 0, 3 + ox]), (RASET, [0, 2 + oy, 0, 4 + oy]), (RAMWR, [])]
            if far and rot & 1:
                win.insert(0, (RASET, [0xFF] * 4))
            assert sent(r, f"{d}_win{rot}") == win, f"{d}: window in rotation {rot}"

    # Which of the two an ILI9342 is: an E is asked, and sent the table; anything else gets what a C gets.
    inv, madctl, *_ = WANT["ILI9342E"]
    ask = [(0xD9, [0x00]), (0xDD, [0x01]), (0xCB, [0x1C]), (0xD9, [0x00])]
    for name, regs, is_e, reads in (("autoE", table("ILI9342E"), 1, 2), ("autoC", [], 0, 1), ("autoMute", [], 0, 0)):
        want = ([(SWRESET, [])] + ask + regs
                + [(SLPOUT, []), (COLMOD, [0x55]), (inv, []), (NORON, []), (MADCTL, [madctl]), (DISPON, [])])
        assert sent(r, f"{name}_init") == want, f"{name}: init() sent something else"
        assert (r[f"{name}_isE"], r[f"{name}_reads"], r[f"{name}_open"]) == (is_e, reads, 0), name


@pytest.mark.parametrize("driver", [*WANT, "JD79653A"])
def test_the_licence_goes_with_the_table(driver):
    """The values are under LovyanGFX's licence, which has to name the file."""
    text = (tb.REPO / "LICENSE-LovyanGFX.txt").read_text()
    assert f"src/TinyGFX/Driver{driver}.h" in text
    assert "lovyan03" in text and "Redistributions in binary form" in text
