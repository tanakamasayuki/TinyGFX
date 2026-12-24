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
#include <TinyGFX/Bands.h>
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
struct None : TinyGFXBus {};
struct Glass : TinyGFXMemoryTarget { explicit Glass(TinyGFXBus&) : TinyGFXMemoryTarget(banded, W, H) {} };
static bool same(void (*draw)(TinyGFX&), const char* name) {
  TinyGFXMemoryTarget a(whole, W, H);
  TinyGFX g(a);
  g.begin();
  g.fillScreen(0);
  draw(g);
  ppm(name);
  None none;
  TinyGFXBands<Glass> b(band, none);
  TinyGFX lcd(b);
  lcd.begin();
  b.render(lcd, draw);
  b.render(lcd, draw, W / 4, H / 4, W / 2, H / 2);  // a part again changes nothing
  for (int i = 0; i < W * H; ++i) if (whole[i] != banded[i]) return false;
  return true;
}
"""


@pytest.mark.parametrize("sample", ["ColorDisplay", "EveryDisplay", "MonoDisplay", "EveryMono"])
def test_sketch_draws_what_the_page_shows(sample, tmp_path):
    if shutil.which("g++") is None:
        pytest.skip("no g++")
    path = bt.SAMPLES / f"{sample}.tinygfx.json"
    sketch = bt.node("sketch", path)
    w, h = re.match(r"// \w+, (\d+)x(\d+)", sketch).groups()
    screens = [s["id"] for s in json.loads(path.read_text())["screens"]]
    includes = [x for x in re.findall(r"^#include <TinyGFX.*>$", sketch, re.M) if "/Bus" not in x and "/panels/" not in x]
    data = re.search(r"^// The data of these.*\n((?:(?:extern )?const .*\n)+)", sketch, re.M)[1]
    drawing = sketch[re.search(r"^void draw", sketch, re.M).start():sketch.index("void setup()")]
    tables = sketch[sketch.index("// ---- data"):]
    calls = "".join(f'  if (!same(draw{s}, "{s}.ppm")) {{ puts("{s} differs in bands"); return 1; }}\n' for s in screens)
    (tmp_path / "a.cpp").write_text(f"#include <stddef.h>\n#define W {w}\n#define H {h}\n" + "\n".join(includes) + "\n" + data + drawing
                                    + tables + MAIN + "int main() {\n" + calls + "}\n")
    for cmd in (["g++", "-std=c++11", f"-I{tb.REPO / 'src'}", "a.cpp", "-o", "a.out"], ["./a.out"]):
        r = subprocess.run(cmd, cwd=tmp_path, capture_output=True, text=True)
        assert r.returncode == 0, (r.stdout + r.stderr)[-3000:]
    for s in screens:
        real = Image.open(tmp_path / f"{s}.ppm").convert("RGB")
        assert len(real.getcolors(1 << 16)) > 1, "nothing was drawn"
        box = ImageChops.difference(real, bt.preview(sample, s, {}, tmp_path / "shown.ppm")).getbbox()
        assert box is None, f"{s}: the preview differs from TinyGFX at {box}"
