#!/usr/bin/env python3
"""Generate the fonts built into TinyGFXText and TinyGFXText16.

    python3 tools/gen_text_font.py           # write the headers
    python3 tools/gen_text_font.py --check   # exit 1 if a header is stale

Writes src/TinyGFX/TextFont5x8.h (TinyGFXText), TextFont7x14.h
(TinyGFXText16) and TextSymbols.h (the TGFX_SYM_* names both share).

The sources are the X11 misc-fixed 5x8 and 7x14 fonts ("Public domain font.
Share and enjoy."), fetched into tools/cache/ on first use. A handful of
special symbols they do not have are drawn here. The generated data is
dedicated to the public domain under CC0-1.0.

The output is ready to send: one byte per column, bit 0 the top row - the
layout of an SSD1306 / SH1106 page - so the renderer only copies bytes. A
glyph taller than a page is its pages one after the other, top first. Every
glyph sits on its own line inside #if, so the FIRST / LAST / SYMBOLS macros
cut the table at compile time.
"""

import sys
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "src" / "TinyGFX"
CACHE = ROOT / "tools" / "cache"
URL = "https://gitlab.freedesktop.org/xorg/font/misc-misc/-/raw/master/{}.bdf"


class Font:
    """One built-in font: a misc-fixed BDF placed in a cell a whole number of
    pages tall."""

    def __init__(self, bdf, w, h, ascent, top, cell_h, array, macro, header, user,
                 drawings):
        self.bdf = bdf          # misc-fixed file name, without .bdf
        self.w = w              # cell width = bytes per page of a glyph
        self.h = h              # BDF cell height
        self.ascent = ascent    # BDF FONT_ASCENT
        self.top = top          # blank rows above the BDF cell
        self.cell_h = cell_h    # rows sent: a multiple of 8
        self.array = array
        self.macro = macro      # prefix of FIRST / LAST
        self.header = header
        self.user = user        # the class that uses it, for the comments
        self.drawings = drawings  # name -> rows, for symbols the BDF lacks

    @property
    def pages(self):
        return self.cell_h // 8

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
    ("CHECK", "check mark", None),
    ("BLOCK", "full block", 0x2588),
    ("SHADE", "medium shade", 0x2592),
    ("NOTE", "eighth note", 0x266A),
    ("BATTERY_EMPTY", "battery, empty", None),
    ("BATTERY_HALF", "battery, half", None),
    ("BATTERY_FULL", "battery, full", None),
    ("SIGNAL_LOW", "signal, one bar", None),
    ("SIGNAL_FULL", "signal, three bars", None),
]
assert len(SYMBOLS) == 32

# Symbols the BDFs do not have, drawn: rows top to bottom, '#' lit, the
# size of the BDF cell.
DRAW_5X8 = {
    "CHECK": [
        ".....",
        "....#",
        "...#.",
        "#.#..",
        ".#...",
        ".....",
        ".....",
        ".....",
    ],
    "BATTERY_EMPTY": [
        ".###.",
        "#####",
        "#...#",
        "#...#",
        "#...#",
        "#...#",
        "#####",
        ".....",
    ],
    "BATTERY_HALF": [
        ".###.",
        "#####",
        "#...#",
        "#...#",
        "#####",
        "#####",
        "#####",
        ".....",
    ],
    "BATTERY_FULL": [
        ".###.",
        "#####",
        "#####",
        "#####",
        "#####",
        "#####",
        "#####",
        ".....",
    ],
    "SIGNAL_LOW": [
        ".....",
        ".....",
        ".....",
        ".....",
        ".....",
        "#....",
        "#....",
        ".....",
    ],
    "SIGNAL_FULL": [
        ".....",
        "....#",
        "....#",
        "..#.#",
        "..#.#",
        "#.#.#",
        "#.#.#",
        ".....",
    ],
}

DRAW_7X14 = {
    "CHECK": [
        ".......",
        ".......",
        ".......",
        "......#",
        ".....#.",
        ".....#.",
        "....#..",
        "#...#..",
        ".#.#...",
        ".#.#...",
        "..#....",
        ".......",
        ".......",
        ".......",
    ],
    "BATTERY_EMPTY": [
        ".......",
        "..##...",
        ".####..",
        "#....#.",
        "#....#.",
        "#....#.",
        "#....#.",
        "#....#.",
        "#....#.",
        "#....#.",
        "#....#.",
        ".####..",
        ".......",
        ".......",
    ],
    "BATTERY_HALF": [
        ".......",
        "..##...",
        ".####..",
        "#....#.",
        "#....#.",
        "#....#.",
        "#....#.",
        "######.",
        "######.",
        "######.",
        "######.",
        ".####..",
        ".......",
        ".......",
    ],
    "BATTERY_FULL": [
        ".......",
        "..##...",
        ".####..",
        "######.",
        "######.",
        "######.",
        "######.",
        "######.",
        "######.",
        "######.",
        "######.",
        ".####..",
        ".......",
        ".......",
    ],
    "SIGNAL_LOW": [
        ".......",
        ".......",
        ".......",
        ".......",
        ".......",
        ".......",
        ".......",
        ".......",
        ".......",
        "##.....",
        "##.....",
        "##.....",
        ".......",
        ".......",
    ],
    "SIGNAL_FULL": [
        ".......",
        ".......",
        ".....##",
        ".....##",
        ".....##",
        ".....##",
        "..##.##",
        "..##.##",
        "..##.##",
        "##.#.##",
        "##.#.##",
        "##.#.##",
        ".......",
        ".......",
    ],
}

FONTS = [
    Font("5x8", 5, 8, 7, 0, 8, "tinygfxTextFont5x8", "TINYGFX_TEXT", "TextFont5x8.h",
         "TinyGFXText", DRAW_5X8),
    Font("7x14", 7, 14, 12, 1, 16, "tinygfxTextFont7x14", "TINYGFX_TEXT16", "TextFont7x14.h",
         "TinyGFXText16", DRAW_7X14),
]


def load_bdf(name):
    path = CACHE / f"{name}.bdf"
    if not path.exists():
        path.parent.mkdir(parents=True, exist_ok=True)
        with urllib.request.urlopen(URL.format(name)) as r:
            path.write_bytes(r.read())
    glyphs = {}
    lines = path.read_text(encoding="latin-1").splitlines()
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


def cell_from_bdf(font, glyph):
    """The glyph as rows of booleans, placed in the font's cell."""
    (bw, bh, bx, by), rows = glyph
    cell = [[False] * font.w for _ in range(font.cell_h)]
    top = font.top + font.ascent - (by + bh)
    nbytes = (bw + 7) // 8
    for r, bits in enumerate(rows):
        y = top + r
        for c in range(bw):
            if bits & (1 << (nbytes * 8 - 1 - c)):
                x = bx + c
                if not (0 <= x < font.w and font.top <= y < font.top + font.h):
                    raise ValueError("glyph outside the cell")
                cell[y][x] = True
    return cell


def cell_from_drawing(font, rows):
    assert len(rows) == font.h and all(len(r) == font.w for r in rows)
    cell = [[False] * font.w for _ in range(font.cell_h)]
    for y, r in enumerate(rows):
        for x, ch in enumerate(r):
            cell[font.top + y][x] = ch == "#"
    return cell


def page_bytes(font, cell):
    """One byte per column, bit 0 the top row; the pages top first."""
    return [sum(1 << b for b in range(8) if cell[p * 8 + b][x])
            for p in range(font.pages) for x in range(font.w)]


LICENCE = [
    "// This data is dedicated to the public domain: CC0-1.0",
    "// (https://creativecommons.org/publicdomain/zero/1.0/).",
]


def render_font(font):
    bdf = load_bdf(font.bdf)
    first, last = f"{font.macro}_FIRST", f"{font.macro}_LAST"
    n = font.w * font.pages
    out = []
    o = out.append
    o(f"// TinyGFX - the font built into {font.user} ({font.w}x{font.cell_h}, ready to send)")
    o("//")
    o("// Generated by tools/gen_text_font.py - edit the generator, not this file.")
    o("//")
    o(f"// Glyphs: X11 misc-fixed {font.bdf} (\"Public domain font. Share and enjoy.\"),")
    o("// plus check / battery / signal special symbols drawn for TinyGFX.")
    out.extend(LICENCE)
    o("//")
    if font.pages == 1:
        o(f"// {n} bytes a glyph, one per column, bit 0 the top row - an SSD1306 /")
        o(f"// SH1106 page byte - so drawing a character is copying {n} bytes.")
    else:
        o(f"// {n} bytes a glyph: {font.pages} pages of {font.w} columns, top page first;")
        o("// each byte one column of a page, bit 0 the top row - an SSD1306 / SH1106")
        o("// page byte - so drawing a character is copying bytes.")
    o("// Every glyph is on its own line inside #if, so the range a sketch asks")
    o("// for is all that is compiled in:")
    o("//")
    o(f"//   {first}   first ASCII code kept (default ' ', 0x20)")
    o(f"//   {last}    last ASCII code kept  (default '~', 0x7E)")
    o("//   TINYGFX_TEXT_SYMBOLS 1 keeps the 32 special symbols at 0x80-0x9F (default 0)")
    o("#pragma once")
    o("#include <stdint.h>")
    o("")
    o('#include "Progmem.h"')
    o('#include "TextSymbols.h"')
    o("")
    o(f"#ifndef {first}")
    o(f"#define {first} 0x20")
    o("#endif")
    o(f"#ifndef {last}")
    o(f"#define {last} 0x7E")
    o("#endif")
    o("")
    o(f"#if {first} < 0x20 || {last} > 0x7E || {first} > {last}")
    o(f'#error "TinyGFX: {first}..{last} must lie within 0x20..0x7E"')
    o("#endif")
    o("")
    o(f"static const uint8_t {font.array}[] TINYGFX_FONT_PROGMEM = {{")
    for code in range(0x20, 0x7F):
        data = page_bytes(font, cell_from_bdf(font, bdf[code]))
        ch = chr(code)
        label = {"\\": "backslash", "'": "quote"}.get(ch, ch)
        o(f"#if 0x{code:02X} >= {first} && 0x{code:02X} <= {last}")
        o("    " + ", ".join(f"0x{b:02X}" for b in data) + f",  // 0x{code:02X} {label}")
        o("#endif")
    o("#if TINYGFX_TEXT_SYMBOLS")
    for i, (name, desc, src) in enumerate(SYMBOLS):
        cell = (cell_from_bdf(font, bdf[src]) if src is not None
                else cell_from_drawing(font, font.drawings[name]))
        data = page_bytes(font, cell)
        o("    " + ", ".join(f"0x{b:02X}" for b in data) + f",  // 0x{0x80 + i:02X} {desc}")
    o("#endif")
    o("};")
    return "\n".join(out) + "\n"


def render_symbols():
    out = []
    o = out.append
    o("// TinyGFX - the special symbols of TinyGFXText and TinyGFXText16")
    o("//")
    o("// Generated by tools/gen_text_font.py - edit the generator, not this file.")
    o("//")
    o("// 32 codes at 0x80-0x9F, the same in every built-in font, so a string")
    o("// written for one size prints in the other. TINYGFX_TEXT_SYMBOLS 1 (before")
    o("// the include) puts their glyphs in the fonts and defines the names.")
    o("#pragma once")
    o("")
    o("#ifndef TINYGFX_TEXT_SYMBOLS")
    o("#define TINYGFX_TEXT_SYMBOLS 0")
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
          f'add #define TINYGFX_TEXT_SYMBOLS 1 before including TinyGFX/Text.h or Text16.h\\"") ""')
    o("#endif")
    return "\n".join(out) + "\n"


def main():
    outputs = {SRC / f.header: render_font(f) for f in FONTS}
    outputs[SRC / "TextSymbols.h"] = render_symbols()
    if "--check" in sys.argv:
        stale = [p for p, t in outputs.items() if not p.exists() or p.read_text() != t]
        for p in stale:
            print(f"{p.relative_to(ROOT)} is stale; run tools/gen_text_font.py")
        if not stale:
            print("text fonts up to date")
        return 1 if stale else 0
    for p, t in outputs.items():
        p.write_text(t)
        print(f"wrote {p.relative_to(ROOT)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
