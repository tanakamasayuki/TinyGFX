"""A monochrome OLED on I2C (SSD1306), end to end.

The host's Wire probe picks up the bytes the real `TinyGFXBusI2C` actually
sent, and a model of an SSD1306 puts them back together. The core knows about
neither SSD1306 nor I2C.

The point is what differs from a colour panel on SPI:
  - it owns a framebuffer (RGB565 reduced to 1bpp as "lit unless zero")
  - nothing is transferred until `display()` is called
  - only the pages that changed go out
"""

from pathlib import Path

import tgfx_check as tc

SKETCH = Path(__file__).parent
W, H = 128, 64
PAGE_BYTES = W  # one page = 128 bytes across, 8 pixels tall
WHITE, BLACK = tc.WHITE, tc.BLACK


def test_i2c(dut):
    dut.expect("TEST start i2c", timeout=20)
    dut.expect("TEST done", timeout=60)

    r = tc.report(SKETCH)

    # --- initialisation: the whole sequence, batched ----------------------
    # Commands between beginTransaction / endTransaction share one I2C
    # transmission (control byte 0x00, then the commands back to back), so
    # ~27 commands take a transmission or two - not one each.
    assert r["init_commands"] >= 20, (
        f"init sequence too short: {r['init_commands']} command bytes")
    assert r["init_transactions"] <= 3, (
        f"init took {r['init_transactions']} transmissions; the commands are not being batched")

    # --- not one byte moves until display() ---------------------------------
    assert r["bytes_before_display"] == 0, (
        f"{r['bytes_before_display']} bytes went out before display()")
    assert r["bytes_full"] == PAGE_BYTES * 8, (
        f"a full transfer was {r['bytes_full']} bytes (should be {PAGE_BYTES * 8})")

    # --- only the pages that changed go out ---------------------------------
    assert r["bytes_one_page"] == PAGE_BYTES, (
        f"a one-page change sent {r['bytes_one_page']} bytes "
        f"(should be {PAGE_BYTES}); dirty tracking is not working")

    # --- rotation -----------------------------------------------------------
    assert (r["rot1_w"], r["rot1_h"]) == (H, W), (
        f"rotation 1 gave {r['rot1_w']}x{r['rot1_h']} (should be {H}x{W})")

    # --- the picture --------------------------------------------------------
    full = tc.image(SKETCH, "full")
    assert tc.colors(full) == {WHITE: W * H}, (
        f"the screen fill is not one colour: {tc.colors(full)}")

    one = tc.image(SKETCH, "onepage").load()
    assert one[8, 8] == WHITE and one[39, 15] == WHITE, "the rectangle is missing"
    assert one[7, 8] == BLACK and one[40, 8] == BLACK, "the rectangle spilled sideways"
    assert one[8, 7] == BLACK and one[8, 16] == BLACK, "the rectangle spilled vertically"

    scene = tc.image(SKETCH, "scene").load()
    assert scene[0, 0] == WHITE and scene[W - 1, H - 1] == WHITE, "a corner of the frame is missing"
    assert scene[96, 32] == WHITE, "the centre of the circle is not painted"
    assert scene[96, 32 - 13] == BLACK, "the circle is bigger than its radius"
    assert scene[64, 40] == BLACK, "somewhere that should be empty was painted"

    # The rectangle (0,0)-(7,23), as it lies on the glass. Each rotation turns the
    # picture a quarter **clockwise**, as on a colour panel (MADCTL MV|MX for 1)
    # and in Adafruit_SSD1306 and LovyanGFX: its top left corner goes to the top
    # right of the glass, then the bottom right, then the bottom left.
    for name, box in (("rot1", (W - 24, 0, W, 8)), ("rot2", (W - 8, H - 24, W, H)), ("rot3", (0, H - 8, 24, H))):
        im = tc.image(SKETCH, name)
        lit = im.convert("L").point(lambda v: 255 if v > 127 else 0).getbbox()
        assert lit == box, f"{name}: the rectangle is at {lit}, not {box}"
        assert {c for _, c in im.crop(box).getcolors()} == {WHITE}, f"{name}: the rectangle has holes"

    # The fast path (byte-wise filling) must match drawing pixel by pixel:
    # six rectangles across four rotations. **Faster, and not one bit different.**
    assert r["fillrect_fastpath_diff"] == 0, (
        f"the fillRect fast path differs by {r['fillrect_fastpath_diff']} bytes")

    # --- render over a page range leaves the other pages alone ---------------
    #
    # Text from TinyGFXText is on the panel, not in the buffer: the pages
    # outside the range must not be sent. It needs a one-page buffer; with a
    # whole-screen buffer or a 2-page band it must send nothing and return false.
    for case, pages in [("band1", 5), ("whole", 0), ("band2", 0), ("clamped", 2),
                        ("negative", 2)]:
        assert r[f"range_{case}_wrong"] == 0, (
            f"render over a page range ({case}): {r[f'range_{case}_wrong']} bytes "
            "wrong - a page outside the range was sent, one inside was not, or the "
            "return value was wrong (100000 or more: true without a one-page buffer, "
            "or false with one)")
        assert r[f"range_{case}_bytes"] == PAGE_BYTES * pages, (
            f"render over a page range ({case}) sent {r[f'range_{case}_bytes']} bytes "
            f"(should be {PAGE_BYTES * pages})")

    # --- the multiplex ratio must follow the height (P1 of the 2026-08-29
    # review) -----------------------------------------------------------------
    #
    # The init sequence was hard-coded for 128x64 while the constructor took any
    # w / h. Sending a 64-row multiplex ratio (0x3F) to a 128x32 squashes the
    # picture into half the glass. It is now **derived** - height minus one on
    # every module ever measured - so a bare driver is right at any size.
    assert r["mux64"] == 0x3F, f"the 128x64 multiplex ratio is {r['mux64']:#04x}"
    assert r["mux32"] == 0x1F, (
        f"the 128x32 multiplex ratio is {r['mux32']:#04x} (still the 64-row value?)")

    # The COM pin layout is **not** derivable: 128x32 and 96x16 want sequential
    # (0x02) while 64x32 and 64x48 want alternative (0x12), all with heights the
    # rule would get wrong. So a bare driver sends the datasheet reset value and
    # the panel header overrides it - checked in tests/panels/.
    assert r["com64"] == 0x12, (
        f"a bare driver sent COM pins {r['com64']:#04x}; the datasheet reset is 0x12")
    assert r["com32"] == 0x12, (
        f"a bare driver sent COM pins {r['com32']:#04x}; it must not guess from the height")

    # --- every geometry on the bring-up list ---------------------------------
    #
    # **Panels on order, checked before they arrive.**
    # 88 rows is 11 pages and 128 is 16, so an unfamiliar height is where a page
    # walk goes wrong. The controllers are all SSD1306-family (SSD1315, CH1115,
    # SSD1312); which one is on the other end does not change the geometry.
    #
    # The COM pin layout and the column offset are the half that cannot be
    # settled here - they are facts about the glass and wait for it.
    # Three zeroes below would also be what an empty loop reports.
    assert r["geom_count"] == 6, (
        f"only {r['geom_count']} geometries ran; the three checks below would "
        "pass on an empty loop")
    assert r["geom_begin_failures"] == 0, (
        f"{r['geom_begin_failures']} of the ordered geometries were rejected "
        "by begin()")
    assert r["geom_mux_wrong"] == 0, (
        f"{r['geom_mux_wrong']} geometries sent a multiplex ratio that is not "
        "height - 1")
    assert r["geom_bytes_wrong"] == 0, (
        f"{r['geom_bytes_wrong']} geometries transferred something other than "
        "w * h / 8 bytes, so the page walk is wrong for that size")


    # --- the begin() contract -----------------------------------------------
    #
    # **The return value means "is this configuration usable"**, not "is there
    # really a panel on the other end" - which a write-only panel cannot tell.
    # A null buffer, a height that is not a multiple of 8, a zero width: none of
    # those are visible to the compiler, so they are caught here.
    assert r["begin_ok"] == 1, "begin() returned false for a sound configuration"
    assert r["begin_null_buffer"] == 0, "begin() returned true with a null buffer"
    assert r["begin_odd_height"] == 0, "begin() returned true for a height not a multiple of 8"
    assert r["begin_zero_width"] == 0, "begin() returned true for a width of 0"
