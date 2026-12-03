#!/usr/bin/env python3
"""Generate src/TinyGFX/TextFont5x8.h, the font built into TinyGFXText.

    python3 tools/gen_text_font.py           # write the header
    python3 tools/gen_text_font.py --check   # exit 1 if the header is stale

The source is the X11 misc-fixed 5x8 font ("Public domain font. Share and
enjoy."), fetched into tools/cache/ on first use. A handful of special symbols
it does not have are drawn here. The generated data is dedicated to the public domain
under CC0-1.0.

The output is ready to send: one byte per column, bit 0 the top row - the
layout of an SSD1306 / SH1106 page - so the renderer only copies bytes.
Every glyph sits on its own line inside #if, so TINYGFX_TEXT_FIRST /
TINYGFX_TEXT_LAST / TINYGFX_TEXT_SYMBOLS cut the table at compile time.
"""

import sys
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "src" / "TinyGFX" / "TextFont5x8.h"
CACHE = ROOT / "tools" / "cache" / "5x8.bdf"
URL = "https://gitlab.freedesktop.org/xorg/font/misc-misc/-/raw/master/5x8.bdf"

W, H, ASCENT = 5, 8, 7

# The special-symbol block, 0x80-0x9F. (name for the macro, description, source)
# A source is a Unicode code point in the BDF, or a drawing: 8 rows of 5,
# top to bottom, '#' lit.
SYMBOLS = [
    ("DEG", "degree sign", 0x00B0),
    ("PLUSMINUS", "plus-minus", 0x00B1),
    ("MICRO", "micro", 0x00B5),
    ("OHM", "ohm", 0x2126),
    ("SQUARED", "superscript two", 0x00B2),
    ("CUBED", "superscript three", 0x00B3),
    ("TIMES", "multiplication sign", 0x00D7),
    ("DIVIDE", "division sign", 0x00F7),
    ("LE", "less-than or equal", 0x2264),
    ("GE", "greater-than or equal", 0x2265),
    ("NE", "not equal", 0x2260),
    ("SQRT", "square root", 0x221A),
    ("INFINITY", "infinity", 0x221E),
    ("MIDDOT", "middle dot", 0x00B7),
    ("LEFT", "left arrow", 0x2190),
    ("UP", "up arrow", 0x2191),
    ("RIGHT", "right arrow", 0x2192),
    ("DOWN", "down arrow", 0x2193),
    ("TRI_UP", "up triangle", 0x25B2),
    ("TRI_DOWN", "down triangle", 0x25BC),
    ("TRI_LEFT", "left triangle", 0x25C0),
    ("TRI_RIGHT", "right triangle", 0x25B6),
    ("BULLET", "black circle", 0x25CF),
    ("CHECK", "check mark", [
        ".....",
        "....#",
        "...#.",
        "#.#..",
        ".#...",
        ".....",
        ".....",
        ".....",
    ]),
    ("BLOCK", "full block", 0x2588),
    ("SHADE", "medium shade", 0x2592),
    ("NOTE", "eighth note", 0x266A),
    ("BATTERY_EMPTY", "battery, empty", [
        ".###.",
        "#####",
        "#...#",
        "#...#",
        "#...#",
        "#...#",
        "#####",
        ".....",
    ]),
    ("BATTERY_HALF", "battery, half", [
        ".###.",
        "#####",
        "#...#",
        "#...#",
        "#####",
        "#####",
        "#####",
        ".....",
    ]),
    ("BATTERY_FULL", "battery, full", [
        ".###.",
        "#####",
        "#####",
        "#####",
        "#####",
        "#####",
        "#####",
        ".....",
    ]),
    ("SIGNAL_LOW", "signal, one bar", [
        ".....",
        ".....",
        ".....",
        ".....",
        ".....",
        "#....",
        "#....",
        ".....",
    ]),
    ("SIGNAL_FULL", "signal, three bars", [
        ".....",
        "....#",
        "....#",
        "..#.#",
        "..#.#",
        "#.#.#",
        "#.#.#",
        ".....",
    ]),
]
assert len(SYMBOLS) == 32


def load_bdf():
    if not CACHE.exists():
        CACHE.parent.mkdir(parents=True, exist_ok=True)
        with urllib.request.urlopen(URL) as r:
            CACHE.write_bytes(r.read())
    glyphs = {}
    lines = CACHE.read_text(encoding="latin-1").splitlines()
    i = 0
    while i < len(lines):
        if lines[i].startswith("STARTCHAR"):
            enc = bbx = None
            rows = []
            i += 1
            while not lines[i].startswith("ENDCHAR"):
                ln = lines[i]
                if ln.startswith("ENCODING"):
                    enc = int(ln.split()[1])
                elif ln.startswith("BBX"):
                    bbx = tuple(int(v) for v in ln.split()[1:])
                elif ln == "BITMAP":
                    i += 1
                    while not lines[i].startswith("ENDCHAR"):
                        rows.append(int(lines[i], 16))
                        i += 1
                    break
                i += 1
            glyphs[enc] = (bbx, rows)
        i += 1
    return glyphs


def cell_from_bdf(glyph):
    """The glyph as 8 rows of 5 booleans, placed in the 5x8 cell."""
    (bw, bh, bx, by), rows = glyph
    cell = [[False] * W for _ in range(H)]
    top = ASCENT - (by + bh)
    nbytes = (bw + 7) // 8
    for r, bits in enumerate(rows):
        y = top + r
        for c in range(bw):
            if bits & (1 << (nbytes * 8 - 1 - c)):
                x = bx + c
                if not (0 <= x < W and 0 <= y < H):
                    raise ValueError("glyph outside the 5x8 cell")
                cell[y][x] = True
    return cell


def cell_from_drawing(rows):
    assert len(rows) == H and all(len(r) == W for r in rows)
    return [[ch == "#" for ch in r] for r in rows]


def columns(cell):
    """One byte per column, bit 0 the top row."""
    return [sum(1 << y for y in range(H) if cell[y][x]) for x in range(W)]


def render():
    bdf = load_bdf()
    out = []
    o = out.append
    o("// TinyGFX - the font built into TinyGFXText (5x8, ready to send)")
    o("//")
    o("// Generated by tools/gen_text_font.py - edit the generator, not this file.")
    o("//")
    o("// Glyphs: X11 misc-fixed 5x8 (\"Public domain font. Share and enjoy.\"),")
    o("// plus check / battery / signal special symbols drawn for TinyGFX.")
    o("// This data is dedicated to the public domain: CC0-1.0")
    o("// (https://creativecommons.org/publicdomain/zero/1.0/).")
    o("//")
    o("// Five bytes a glyph, one per column, bit 0 the top row - an SSD1306 /")
    o("// SH1106 page byte - so drawing a character is copying five bytes.")
    o("// Every glyph is on its own line inside #if, so the range a sketch asks")
    o("// for is all that is compiled in:")
    o("//")
    o("//   TINYGFX_TEXT_FIRST   first ASCII code kept (default ' ', 0x20)")
    o("//   TINYGFX_TEXT_LAST    last ASCII code kept  (default '~', 0x7E)")
    o("//   TINYGFX_TEXT_SYMBOLS 1 keeps the 32 special symbols at 0x80-0x9F (default 0)")
    o("#pragma once")
    o("#include <stdint.h>")
    o("")
    o('#include "Progmem.h"')
    o("")
    o("#ifndef TINYGFX_TEXT_FIRST")
    o("#define TINYGFX_TEXT_FIRST 0x20")
    o("#endif")
    o("#ifndef TINYGFX_TEXT_LAST")
    o("#define TINYGFX_TEXT_LAST 0x7E")
    o("#endif")
    o("#ifndef TINYGFX_TEXT_SYMBOLS")
    o("#define TINYGFX_TEXT_SYMBOLS 0")
    o("#endif")
    o("")
    o("#if TINYGFX_TEXT_FIRST < 0x20 || TINYGFX_TEXT_LAST > 0x7E || TINYGFX_TEXT_FIRST > TINYGFX_TEXT_LAST")
    o('#error "TinyGFX: TINYGFX_TEXT_FIRST..TINYGFX_TEXT_LAST must lie within 0x20..0x7E"')
    o("#endif")
    o("")
    o("// The special symbols, as string literals. Keep each one a literal of its own:")
    o('// "23" TGFX_SYM_DEG "C" works; "\\x80C" would read as the code 0x80C.')
    o("// Without TINYGFX_TEXT_SYMBOLS each name stops the build with a message")
    o("// saying what to add (#pragma GCC error - GCC and clang both honour it),")
    o("// rather than drawing nothing, or failing as an unexplained syntax error.")
    o("#if TINYGFX_TEXT_SYMBOLS")
    for i, (name, desc, _) in enumerate(SYMBOLS):
        o(f'#define TGFX_SYM_{name} "\\x{0x80 + i:02X}"   // {desc}')
    o("#else")
    for name, _, _ in SYMBOLS:
        o(f'#define TGFX_SYM_{name} _Pragma("GCC error \\"TGFX_SYM_{name} is a special symbol: '
          f'add #define TINYGFX_TEXT_SYMBOLS 1 before #include <TinyGFX/Text.h>\\"") ""')
    o("#endif")
    o("")
    o("static const uint8_t tinygfxTextFont5x8[] TINYGFX_FONT_PROGMEM = {")
    for code in range(0x20, 0x7F):
        cols = columns(cell_from_bdf(bdf[code]))
        ch = chr(code)
        label = {"\\": "backslash", "'": "quote"}.get(ch, ch)
        o(f"#if 0x{code:02X} >= TINYGFX_TEXT_FIRST && 0x{code:02X} <= TINYGFX_TEXT_LAST")
        o("    " + ", ".join(f"0x{b:02X}" for b in cols) + f",  // 0x{code:02X} {label}")
        o("#endif")
    o("#if TINYGFX_TEXT_SYMBOLS")
    for i, (name, desc, src) in enumerate(SYMBOLS):
        cell = cell_from_bdf(bdf[src]) if isinstance(src, int) else cell_from_drawing(src)
        o("    " + ", ".join(f"0x{b:02X}" for b in columns(cell)) + f",  // 0x{0x80 + i:02X} {desc}")
    o("#endif")
    o("};")
    return "\n".join(out) + "\n"


def main():
    text = render()
    if "--check" in sys.argv:
        if not OUT.exists() or OUT.read_text() != text:
            print(f"{OUT.relative_to(ROOT)} is stale; run tools/gen_text_font.py")
            return 1
        print(f"{OUT.relative_to(ROOT)} up to date")
        return 0
    OUT.write_text(text)
    print(f"wrote {OUT.relative_to(ROOT)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
