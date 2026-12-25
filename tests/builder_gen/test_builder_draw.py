"""The sketch TinyGFXBuilder writes draws what its page shows, to the pixel.

The drawing part of TinyGFX needs no Arduino, so the screen functions are cut
out of the sketch and built with the machine's own compiler. That the whole
sketch builds for real boards is tested in builder_size/.
"""

import json
import re
import shutil
import subprocess

import pytest
from PIL import Image, ImageChops

import builder_tool as bt
import tinygfx_build as tb

MAIN = """
#include <stdio.h>
#include <TinyGFX/TileCanvas.h>
#include <TinyGFX/MemoryTarget.h>
static uint16_t whole[W * H], banded[W * H], band[W * 7];
static void ppm(const char* name) {
  FILE* f = fopen(name, "wb");
  fprintf(f, "P6\\n%d %d\\n255\\n", W, H);
  for (int i = 0; i < W * H; ++i) {
    const uint8_t p[3] = {(uint8_t)((whole[i] >> 8) & 0xf8), (uint8_t)((whole[i] >> 3) & 0xfc), (uint8_t)(whole[i] << 3)};
    fwrite(p, 1, 3, f);
  }
  fclose(f);
}
static bool same(void (*draw)(TinyGFX&), const char* name) {
  TinyGFXMemoryTarget a(whole, W, H);
  TinyGFX g(a);
  g.begin();
  g.fillScreen(0);
  draw(g);
  ppm(name);
  TinyGFXMemoryTarget b(banded, W, H);
  TinyGFXTileCanvas canvas(b, band, W * 7);
  TinyGFX lcd(b);
  lcd.begin();
  canvas.render(lcd, draw);
  canvas.render(lcd, draw, W / 4, H / 4, W / 2, H / 2);  // a part again changes nothing
  for (int i = 0; i < W * H; ++i) if (whole[i] != banded[i]) return false;
  return true;
}
"""


def values_only(project):
    """Values with digits alone, on a font of one width and one of many: the most that can be left out."""
    for s in project["screens"]:
        s["items"] = [it for it in s["items"] if it["type"] in ("rect", "value")]
        for it in s["items"]:
            if it["type"] == "value":
                it.update(bg=0xFFFF, color=0)  # not what is behind it: its box shows
    for f in project["fonts"]:
        f.update(chars="", sets=[], ranges="")
    return project


TRIM = {"code": {"trim": True, "fill": "small", "print": True}}


def parts(sketch):
    """What it needs of TinyGFX, the drawing, and the data."""
    # print() needs an Arduino core. That it builds is seen in builder_size/.
    sketch = sketch.replace("#include <TinyGFX/Print.h>\n", "").replace("TinyGFXPrint", "TinyGFX")
    head = [x for x in re.findall(r"^#(?:define TINYGFX_|include <TinyGFX).*$", sketch, re.M) if "/Bus" not in x and "/panels/" not in x]
    return "\n".join(head) + "\n", sketch[sketch.index("// The data of these"):sketch.index("void setup()")], sketch[sketch.index("// ---- data"):]


@pytest.mark.parametrize("sample,patch,change", [
    ("ColorDisplay", {}, None), ("EveryDisplay", {}, None), ("MonoDisplay", {}, None), ("EveryMono", {}, None),
    ("ColorDisplay", TRIM, None), ("EveryDisplay", TRIM, None), ("MonoDisplay", TRIM, None),
    ("ColorDisplay", TRIM, values_only), ("ColorDisplay", {"code": {"trim": True, "fill": "fast"}, "panel": {"bandRows": 4}}, values_only),
    ("MonoDisplay", TRIM, values_only),
])
def test_sketch_draws_what_the_page_shows(sample, patch, change, tmp_path):
    if shutil.which("g++") is None:
        pytest.skip("no g++")
    path = bt.SAMPLES / f"{sample}.tinygfx.json"
    if change:
        project = change(json.loads(path.read_text()))
        path = tmp_path / "changed.tinygfx.json"
        path.write_text(json.dumps(project))
    sketch = bt.node("sketch", path, json.dumps(patch))
    w, h = re.match(r"// \w+, (\d+)x(\d+)", sketch).groups()
    screens = [s["id"] for s in json.loads(path.read_text())["screens"]]
    head, drawing, tables = parts(sketch)
    calls = "".join(f'  if (!same(draw{s}, "{s}.ppm")) {{ puts("{s} differs in bands"); return 1; }}\n' for s in screens)
    (tmp_path / "a.cpp").write_text(f"#include <stddef.h>\n#define W {w}\n#define H {h}\n" + head + drawing
                                    + tables + MAIN + "int main() {\n" + calls + "}\n")
    for cmd in (["g++", "-std=c++11", f"-I{tb.REPO / 'src'}", "a.cpp", "-o", "a.out"], ["./a.out"]):
        r = subprocess.run(cmd, cwd=tmp_path, capture_output=True, text=True)
        assert r.returncode == 0, (r.stdout + r.stderr)[-3000:]
    for s in screens:
        real = Image.open(tmp_path / f"{s}.ppm").convert("RGB")
        assert len(real.getcolors(1 << 16)) > 1, "nothing was drawn"
        box = ImageChops.difference(real, bt.preview(path, s, {}, tmp_path)).getbbox()
        assert box is None, f"{s}: the preview differs from TinyGFX at {box}"


CLASS_PANEL = """#pragma once
#include <stdio.h>
#include <TinyGFX/TileCanvas.h>
#include <TinyGFX/MemoryTarget.h>
static uint16_t shot[W * H], band[W * 7];
struct Panel : TinyGFXMemoryTarget {
  Panel() : TinyGFXMemoryTarget(shot, W, H) {}
  void display() {}
} panel;
TinyGFXTileCanvas canvas(panel, band, W * 7);
TinyGFX lcd(panel);
static void ppm(const char* name) {
  FILE* f = fopen(name, "wb");
  fprintf(f, "P6\\n%d %d\\n255\\n", W, H);
  for (int i = 0; i < W * H; ++i) {
    const uint8_t p[3] = {(uint8_t)((shot[i] >> 8) & 0xf8), (uint8_t)((shot[i] >> 3) & 0xfc), (uint8_t)(shot[i] << 3)};
    fwrite(p, 1, 3, f);
  }
  fclose(f);
}
"""


def on_a_picture(project):
    """Values on a picture, on each other and under a line: they cannot just be written over."""
    for it in project["screens"][1]["items"]:
        if it.get("id") == "narrow":
            it["w"] = 60  # the page warns of a box that is too narrow; what lies outside it is not drawn again
    items = project["screens"][0]["items"]
    value = next(it for it in project["screens"][1]["items"] if it["type"] == "value")
    for i, (x, y, o) in enumerate([(60, 104, {}), (90, 108, {}), (150, 60, {"bg": 0x07E0}), (4, 220, {}), (300, 236, {"bg": 0x001F})]):
        items.append({**value, "id": f"v{i}", "x": x, "y": y, "w": 60, "bg": None, **o})
    items.append({"type": "line", "x": 150, "y": 64, "x2": 200, "y2": 70, "color": 0xFFFF})
    return project


OWN = {"id": "custom", "width": 128, "height": 64, "mono": True}


@pytest.mark.parametrize("sample,panel,change", [
    ("ColorDisplay", {}, None), ("ColorDisplay", {"bandRows": 7}, None), ("EveryDisplay", {}, on_a_picture), ("EveryDisplay", {"bandRows": 7}, on_a_picture),
    ("MonoDisplay", {"bandRows": 0}, None), ("MonoDisplay", OWN, None),
])
def test_classes_show_every_change(sample, panel, change, tmp_path):
    """The other form of the sketch: show(), and values changed on the display and off it."""
    if shutil.which("g++") is None:
        pytest.skip("no g++")
    project = json.loads((bt.SAMPLES / f"{sample}.tinygfx.json").read_text())
    if change:
        project = change(project)
    path = tmp_path / "project.tinygfx.json"
    path.write_text(json.dumps(project))
    files = {f["name"]: f["text"] for f in json.loads(bt.node("files", path, json.dumps({"code": {"form": "class"}, "panel": panel})))}
    ino = files.pop(next(iter(files)))
    w, h = re.match(r"// \w+, (\d+)x(\d+)", ino).groups()
    # The panel in memory in place of the real one. All the rest is as it was written.
    display = re.sub(r"#include <TinyGFX/(Bus|panels/).*\n|#include \"OwnDisplay.h\"\n", "", files["Display.h"])
    start = [m.end() for m in re.finditer(r"^#.*\n", display, re.M)][-1]
    files["Display.h"] = display[:start] + '#include "OwnDisplay.h"\n\n' + display[display.index("// The screen that is on"):]
    files["OwnDisplay.h"] = CLASS_PANEL
    for name, text in files.items():
        (tmp_path / name).write_text(text)
    # What the user draws may leave any colour behind.
    own = re.findall(r"^void (draw\w+)\(TinyGFX& g\) {", ino, re.M)
    assert len(own) == sum(it["type"] == "area" for s in project["screens"] for it in s["items"])
    screens = project["screens"]
    obj = lambda s: s["id"][0].lower() + s["id"][1:] + "Screen"
    values = {s["id"]: {it["id"]: it["sample"] for it in s["items"] if it["type"] == "value"} for s in screens}
    calls, wanted, now = [], [], {s: dict(v) for s, v in values.items()}

    def look(s):
        first = screens[0]["id"]
        wanted.append((s["id"] if s["background"] is not None else f"{first}+{s['id']}", {**now[first], **now[s["id"]]}))
        calls.append(f'ppm("{len(wanted)}.ppm");')

    def change_all(s, of):
        for k, v in values[s["id"]].items():
            now[s["id"]][k] = of(v)
            calls.append(f"{obj(s)}.{k}({json.dumps(of(v), ensure_ascii=False)});")
            if s is shown:
                look(s)

    shown = None
    for s in screens:
        for other in screens:
            if other is not s:
                change_all(other, lambda v: v[-1])  # not on the display: only kept for later
        if s["background"] is None:
            calls.append(f"{obj(screens[0])}.show();")
        shown = s
        calls.append(f"{obj(s)}.show();")
        look(s)
        for of in (lambda v: v[1:], lambda v: v[:1], lambda v: v):  # shorter, and as long as it was
            change_all(s, of)
        shown = None
    (tmp_path / "a.cpp").write_text(f"#include <stddef.h>\n#define W {w}\n#define H {h}\n" + "".join(re.findall(r"^#include.*\n", ino, re.M)) + "int drawn = 0;\n"
                                    + "".join(f"void {name}(TinyGFX& g) {{ ++drawn; g.setTextColor(0x1234, 0x4321); }}\n" for name in own)
                                    + "int main() {\n  lcd.begin();\n  " + "\n  ".join(calls) + f"\n  return {'drawn == 0' if own else 'drawn'};\n}}\n")
    for cmd in (["g++", "-std=c++11", "-Wall", "-Wextra", "-Werror", f"-I{tb.REPO / 'src'}", "a.cpp", "-o", "a.out"], ["./a.out"]):
        r = subprocess.run(cmd, cwd=tmp_path, capture_output=True, text=True)
        assert r.returncode == 0, (r.stdout + r.stderr)[-3000:]
    assert len(wanted) > 3
    for i, ((screen, v), shown) in enumerate(zip(wanted, bt.previews(path, wanted, tmp_path)), 1):
        real = Image.open(tmp_path / f"{i}.ppm").convert("RGB")
        assert len(real.getcolors(1 << 16)) > 1, "nothing was drawn"
        box = ImageChops.difference(real, shown).getbbox()
        assert box is None, f"{i}. {screen} {v}: differs from the preview at {box}"
