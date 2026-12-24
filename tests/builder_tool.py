"""Runs TinyGFXBuilder's own modules in Node, for the tests (builder_gen/)."""

import json
import shutil
import subprocess
from pathlib import Path

import pytest

import tinygfx_build as tb

GEN = tb.REPO / "tests" / "builder_gen"
SAMPLES = tb.REPO / "web" / "samples"


def ready():
    """Skip without Node or npm; fetch the pinned packages once."""
    if shutil.which("node") is None or shutil.which("npm") is None:
        pytest.skip("no node / npm")
    want = json.loads((GEN / "package-lock.json").read_text())["packages"]
    for path, info in want.items():
        have = GEN / path / "package.json"
        if path and not info.get("optional") and (not have.exists() or json.loads(have.read_text())["version"] != info["version"]):
            break
    else:
        return
    r = subprocess.run(["npm", "ci", "--no-audit", "--no-fund"], cwd=GEN, capture_output=True, text=True)
    if r.returncode != 0:
        pytest.skip(f"npm ci failed: {r.stderr[-300:]}")


def node(*args, script="builder.mjs"):
    ready()
    r = subprocess.run(["node", script, *map(str, args)], cwd=GEN, capture_output=True, text=True)
    assert r.returncode == 0, r.stdout + r.stderr
    return r.stdout


def previews(project: Path, jobs, folder: Path):
    """What the page shows, as images. A job is a screen and its values; 'Main+Dialog' is the one over the other."""
    from PIL import Image
    outs = [folder / f"shown{i}.ppm" for i in range(len(jobs))]
    (folder / "jobs.json").write_text(json.dumps([[s, v, str(o)] for (s, v), o in zip(jobs, outs)]))
    node("preview", project, folder / "jobs.json")
    return [Image.open(o).convert("RGB") for o in outs]


def preview(project: Path, screen, values, folder: Path):
    return previews(project, [(screen, values)], folder)[0]
