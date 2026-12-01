"""Shared helper for driving arduino-cli to get build sizes and symbols.

Tier 0 (footprint / linkprune) never **runs** a sketch. It builds one and reads
the size and the symbol table, so there is no pytest-embedded dut here.
"""

from __future__ import annotations

import hashlib
import json
import os
import shutil
import subprocess
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
CONSTRUCTS = REPO / "tests" / "constructs"
FONTS = [REPO / "tests" / "common_libs" / "tgfx_font" / "src",
         REPO / "tests" / "u8g2"]

# The reference board. docs/FOOTPRINT.ja.md 2
#
# TINYGFX_FQBN points this at another core, which is how the in-development one
# gets measured:
#   TINYGFX_FQBN=ch32-riscv-ug:ch32v:CH32V003:pnum=CH32V003F4P6 uv run pytest footprint -s
# CI stays on the default (the new core is not in Boards Manager everywhere).
DEFAULT_FQBN = "ch32-riscv-arduino:ch32riscv:CH32V003_EVT"
CH32V003 = os.environ.get("TINYGFX_FQBN", DEFAULT_FQBN)

# The constructs. docs/FOOTPRINT.ja.md 4
CONSTRUCT_ORDER = ["base", "a", "b", "c", "d", "e", "t", "p1", "p2"]


class BuildError(RuntimeError):
    pass


def have_arduino_cli() -> bool:
    return shutil.which("arduino-cli") is not None


# Every build goes through a sketch.yaml profile, so no core is ever installed
# globally: arduino-cli fetches the pinned platform for the profile by itself.
# A sketch built by FQBN gets a profile generated from this table.
#
# package:arch -> (version, platform_index_url or None for Arduino's own index)
PLATFORMS = {
    "ch32-riscv-arduino:ch32riscv": (
        "1.4.0",
        "https://raw.githubusercontent.com/ch32-riscv-ug/arduino_core_ch32_riscv_arduino/main/package_ch32-riscv-arduino.json"),
    "ch32-riscv-ug:ch32rv": (
        "0.28.0",
        "https://ch32-riscv-ug.github.io/ArduinoCore-CH32RV/package_ch32-riscv-ug_index.json"),
    "arduino:avr": ("1.8.8", None),
    "esp32:esp32": (
        "3.3.11",
        "https://espressif.github.io/arduino-esp32/package_esp32_index.json"),
}

# Where FQBN builds are staged with their generated sketch.yaml (git-ignored).
STAGE = REPO / "tests" / "output" / "profiled"


def _platform(fqbn: str) -> str:
    return ":".join(fqbn.split(":")[:2])


def can_build(fqbn: str) -> bool:
    """Whether this FQBN's platform is pinned in PLATFORMS."""
    return _platform(fqbn) in PLATFORMS


def compile_construct(name: str, fqbn: str = CH32V003, defines=None) -> dict:
    """Build one construct, returning {flash, ram, max_flash, max_ram, elf, properties}."""
    sketch = CONSTRUCTS / name
    if not sketch.is_dir():
        raise BuildError(f"no such construct: {sketch}")
    return compile_sketch(sketch, fqbn, extra_include=FONTS, defines=defines)


def compile_profile(sketch, profile: str) -> dict:
    """Build through a sketch.yaml profile (this is how examples are built).

    A sketch that has profiles rejects --fqbn with "the platform is not
    declared in the profile", so it has to go through this instead.
    """
    sketch = Path(sketch)
    return _run(["arduino-cli", "compile", "--profile", profile, "--json", str(sketch)],
                sketch.name)


def compile_sketch(sketch, fqbn: str, extra_include=None, defines=None) -> dict:
    """Build any sketch by FQBN, with this repository as the library.

    The sketch is copied to STAGE next to a generated sketch.yaml that pins the
    platform from PLATFORMS, and built with --profile. `defines` takes the form
    {"TINYGFX_FONT_BG": 0}. It shares one extra_flags with `extra_include`, so
    passing both does not drop either.
    """
    sketch = Path(sketch)
    name = sketch.name
    pkg = _platform(fqbn)
    if pkg not in PLATFORMS:
        raise BuildError(f"{name}: no pinned platform for {fqbn}; add {pkg} to PLATFORMS")
    version, index = PLATFORMS[pkg]

    # One staging folder per (sketch, FQBN): arduino-cli keys its build cache on
    # the sketch path, so a stable path keeps rebuilds incremental.
    tag = hashlib.sha1(f"{sketch.resolve()}|{fqbn}".encode()).hexdigest()[:10]
    staged = STAGE / tag / name
    if staged.exists():
        shutil.rmtree(staged)
    shutil.copytree(sketch, staged, ignore=shutil.ignore_patterns("sketch.yaml"))
    platform = f"      - platform: {pkg} ({version})\n"
    if index:
        platform += f"        platform_index_url: {index}\n"
    (staged / "sketch.yaml").write_text(
        "profiles:\n"
        "  build:\n"
        f"    fqbn: {fqbn}\n"
        "    platforms:\n"
        f"{platform}"
        "    libraries:\n"
        f"      - dir: {REPO}\n"
        "default_profile: build\n")

    cmd = ["arduino-cli", "compile", "--profile", "build"]
    flags = []
    if extra_include is not None:
        dirs = extra_include if isinstance(extra_include, list) else [extra_include]
        flags += [f"-I{d}" for d in dirs]
    if defines:
        flags += [f"-D{k}={v}" for k, v in defines.items()]
    if flags:
        cmd += ["--build-property", f"compiler.cpp.extra_flags={' '.join(flags)}"]
    cmd += ["--json", str(staged)]
    return _run(cmd, name)


def _run(cmd, name: str) -> dict:
    proc = subprocess.run(cmd, capture_output=True, text=True, check=False)
    try:
        data = json.loads(proc.stdout)
    except json.JSONDecodeError:
        data = {}
    if proc.returncode != 0:
        # With --json the compiler output lands in compiler_err, buried under
        # the list of build_properties. Dig just that part back out.
        detail = data.get("compiler_err") or proc.stderr or proc.stdout
        lines = [ln for ln in detail.splitlines()
                 if any(k in ln for k in ("error", "Error", "will not fit", "overflowed"))]
        raise BuildError(f"{name}: build failed: " + " / ".join(lines[:3])[:400])
    result = data.get("builder_result", data)
    sizes = {s["name"]: s for s in result.get("executable_sections_size", [])}
    build_path = Path(result["build_path"])
    elf = build_path / f"{name}.ino.elf"
    return {
        "name": name,
        "flash": sizes.get("text", {}).get("size"),
        "max_flash": sizes.get("text", {}).get("max_size"),
        "ram": sizes.get("data", {}).get("size"),
        "max_ram": sizes.get("data", {}).get("max_size"),
        "elf": elf,
        "properties": result.get("build_properties", []),
    }


def _nm_path(properties: list[str]) -> Path | None:
    """Work out where nm lives from build_properties."""
    props = {}
    for line in properties:
        if "=" in line:
            k, v = line.split("=", 1)
            props[k] = v
    compiler_path = props.get("compiler.path")
    size_cmd = props.get("compiler.size.cmd", "")
    if not compiler_path or not size_cmd:
        return None
    nm = Path(compiler_path) / size_cmd.replace("size", "nm")
    return nm if nm.exists() else None


def symbols(build: dict) -> set[str]:
    """The symbol names in the ELF; an empty set if they cannot be read."""
    nm = _nm_path(build["properties"])
    if nm is None or not build["elf"].exists():
        return set()
    out = subprocess.run(
        [str(nm), "--defined-only", str(build["elf"])],
        capture_output=True, text=True, check=False,
    ).stdout
    names = set()
    for line in out.splitlines():
        parts = line.split()
        if len(parts) >= 3:
            names.add(parts[-1])
    return names


def contains(names: set[str], needle: str) -> bool:
    """Substring match against mangled names: `drawCircle` finds
    `_ZN7TinyGFX10drawCircleEssst`."""
    return any(needle in n for n in names)
