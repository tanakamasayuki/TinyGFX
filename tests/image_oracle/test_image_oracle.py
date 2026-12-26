"""**Does a generated image header draw exactly the converter's expected image?**

The oracle specified by GfxImageToolJs spec 15.2. TinyGFX draws the header the
converter produced and it is compared against **the picture the converter
produced**.

**A round trip through your own encoder and decoder proves nothing.** If both
sides share a misunderstanding they agree with each other. So the expected image
comes separately, as "the pixels after conversion", and this side only draws.

Two conversions have no second opinion available at all:

- **dithering** - error diffusion is an implementation, not a formula. Nothing
  here can say which pixels should have come out lit
- **colour reduction** - which 16 colours the quantiser keeps is its choice

Everything else could in principle be recomputed from the source, and used to
be. **These two are why the tool has to emit the expected image at all.**

## How to use it

Drop a `.png` in `images/`, name it in `images/.imagesconfig`, run `regen_images.py`.
**No code needed** - `gen_sketch.py` assembles the sketch at collection time
from whatever `images.h` holds.

`images.h` and `expected/` are committed, so the comparison runs without the
converter installed. `regen_images.py --check` is what notices they have
gone stale.
"""

import sys
from pathlib import Path

import pytest
from PIL import Image

SKETCH = Path(__file__).parent
sys.path.insert(0, str(SKETCH))
import gen_sketch  # noqa: E402

# **Assemble the sketch at collection time**, before the dut compiles it
CASES = gen_sketch.build()

import tgfx_check as tc  # noqa: E402

# Every decoder TinyGFX ships. **A case per decoder, or the suite is measuring
# less than it looks like it is.** They are not interchangeable: rlepal4 reads a
# palette, bitmap1v walks the rows eight at a time, raw565 does neither.
DECODERS = {"Raw565", "Rle565", "Rlepal4", "Bitmap1h", "Bitmap1v"}


def over(im, bg565):
    """Composite the converter's picture onto the colour the sketch drew over.

    **Only where it is fully transparent.** The preview stores an alpha
    channel, so what should show through is not a guess: TinyGFX either left
    those pixels alone or it did not.
    """
    rgb = ((bg565 >> 8) & 0xF8, (bg565 >> 3) & 0xFC, (bg565 << 3) & 0xF8)
    if im.mode != "RGBA":
        return im.convert("RGB")
    flat = Image.new("RGB", im.size, rgb)
    flat.paste(im.convert("RGB"), (0, 0), im.split()[3].point(
        lambda a: 255 if a else 0))
    return flat


def to565(im):
    """PIL RGB as a list of RGB565 values. **The comparison happens in 565**:
    that is as much colour as TinyGFX has, and comparing in RGB888 invents
    differences out of how the converter expanded 5 bits back to 8."""
    w, h = im.size
    px = im.load()
    return w, h, [((px[x, y][0] & 0xF8) << 8) | ((px[x, y][1] & 0xFC) << 3)
                  | (px[x, y][2] >> 3)
                  for y in range(h) for x in range(w)]


@pytest.mark.skipif(not CASES, reason="images.h is empty; run regen_images.py")
def test_every_decoder_is_covered():
    """**Not a property of TinyGFX - a property of this test folder.**

    The converter chooses a format per image, and it chooses globally: a
    decoder is paid for once, so one image needing rle565 can pull every other
    image onto rle565 too. That is correct behaviour and it would quietly leave
    three of the five decoders undrawn. `images/.imagesconfig` pins each format;
    this is what notices if a pin stops working.
    """
    got = {ops for _, _, _, ops, _ in CASES}
    assert DECODERS <= got, f"no case draws {sorted(DECODERS - got)}"


@pytest.mark.skipif(not CASES, reason="images.h is empty; run regen_images.py")
def test_image_oracle(dut):
    dut.expect("TEST start image_oracle", timeout=60)
    dut.expect("TEST done", timeout=90)

    problems = []
    for name, w, h, ops, bg in CASES:
        want_w, want_h, want = to565(over(
            Image.open(SKETCH / "expected" / f"{name}.png"), bg))
        # The canvas is sized to the largest image, so crop the top left
        got = tc.image(SKETCH, name).crop((0, 0, want_w, want_h))
        _, _, cut = to565(got)

        diff = [i for i, (a, b) in enumerate(zip(want, cut)) if a != b]
        # An all-one-colour picture would match an all-one-colour reference and
        # prove nothing. Count the colours rather than the lit pixels: a
        # photograph has no black in it at all, and "every pixel is non-zero"
        # is not the same as "every pixel is the same".
        if len(set(cut)) < 2:
            problems.append(f"{name} ({ops}): the picture is one flat colour")
        if diff:
            i = diff[0]
            problems.append(
                f"{name} ({ops}): {len(diff)}/{len(want)} pixels differ. "
                f"First at ({i % want_w},{i // want_w}): "
                f"expected {want[i]:#06x}, got {cut[i]:#06x}")

    assert not problems, "conversion and drawing disagree:\n  " + "\n  ".join(problems)


# After the one that connects: the sketch is started before the first test of the file
# and does not wait for ever, and this takes ten seconds or more.
def test_committed_images_are_current():
    """**The comparison is only as good as the files it compares.**

    `images.h` is committed so the suite runs without the converter installed -
    and so a change in what the converter emits would otherwise go unnoticed,
    the test still passing against yesterday's answer.

    **Nothing is installed to run it**: `regen_images.py` fetches the pinned
    release through npx, so the version cannot drift and a machine with no npx
    or no network simply skips.
    """
    import subprocess
    import sys
    from pathlib import Path
    tests = Path(__file__).resolve().parent.parent
    sys.path.insert(0, str(tests))
    import regen_images
    r = subprocess.run([sys.executable, str(tests / "regen_images.py"),
                        "image_oracle", "--check"], capture_output=True, text=True)
    if r.returncode == regen_images.UNAVAILABLE:
        pytest.skip(r.stderr.strip().splitlines()[0])
    assert r.returncode == 0, r.stdout + r.stderr
