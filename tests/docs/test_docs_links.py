"""Links between the documents, checked without a network.

A heading that is reworded takes its anchor with it, and nothing shows it: the
link still opens the page, only at the top. So every link inside the repository
is followed here - file, anchor and picture - and also the ones the builder's
pages hold. The English and the Japanese of a document have to keep the same
sections, or a reader of one is sent to something that is not there.
"""
import re
import subprocess
from pathlib import Path
from urllib.parse import unquote

import pytest

ROOT = Path(__file__).resolve().parents[2]
SITE = "https://github.com/tanakamasayuki/TinyGFX/blob/main/"


def listed(*patterns):
    """Files of the repository, those not committed yet included."""
    out = subprocess.run(["git", "ls-files", "-z", "-c", "-o", "--exclude-standard", *patterns],
                         cwd=ROOT, capture_output=True, text=True, check=True).stdout
    return sorted({ROOT / p for p in out.split("\0") if p and (ROOT / p).exists()})


DOCS = listed("*.md")


def without_code(text):
    return re.sub(r"^( *)(```|~~~).*?^\1\2 *$", "", text, flags=re.M | re.S)


def headings(path):
    return re.findall(r"^(#{1,6}) +(.+?) *#* *$", without_code(path.read_text(encoding="utf-8")), re.M)


def anchors(path):
    """The names GitHub gives the headings, and the ones written by hand."""
    found, seen = set(), {}
    for _, title in headings(path):
        title = re.sub(r"!?\[([^\]]*)\]\([^)]*\)", r"\1", title)
        title = re.sub(r"<[^>]+>", "", title)
        name = re.sub(r"[^\w\- ]", "", title.strip().lower()).replace(" ", "-")
        n = seen.get(name, 0)
        seen[name] = n + 1
        found.add(f"{name}-{n}" if n else name)
    return found | set(re.findall(r"<a (?:id|name)=\"([^\"]+)\"", path.read_text(encoding="utf-8")))


def links(path):
    text = re.sub(r"`[^`\n]*`", "", without_code(path.read_text(encoding="utf-8")))
    return (re.findall(r"\]\(\s*<?([^)\s>]+)>?(?:\s+\"[^\"]*\")?\s*\)", text)
            + re.findall(r"(?:src|href)=\"([^\"]+)\"", text)
            + re.findall(r"^\[[^\]]+\]: +(\S+)", text, re.M))


def broken(target, base):
    """What is wrong with a link, or nothing."""
    if target.startswith(SITE):
        target, base = target[len(SITE):], ROOT
    elif re.match(r"[a-z][a-z0-9+.-]*:", target, re.I):
        return None  # somebody else's site
    file, _, anchor = target.partition("#")
    to = (base / unquote(file)).resolve() if file else None
    if to and not to.exists():
        return f"{target}: no such file"
    if anchor and (to is None or to.suffix == ".md"):
        if unquote(anchor).lower() not in anchors(to or base):
            return f"{target}: no such heading"
    return None


def problems(path):
    out = []
    for t in links(path):
        bad = broken(t, path.parent) if not t.startswith("#") else (
            None if unquote(t[1:]).lower() in anchors(path) else f"{t}: no such heading")
        if bad:
            out.append(bad)
    return out


def test_there_is_something_to_check():
    assert len(DOCS) > 30
    assert sum(len(links(p)) for p in DOCS) > 200


@pytest.mark.parametrize("path", DOCS, ids=lambda p: str(p.relative_to(ROOT)))
def test_links(path):
    assert problems(path) == []


def test_links_of_the_builder():
    """docLink('NAME', ...) in web/src opens docs/NAME.md, or its .ja.md."""
    names = {n for p in listed("web/src/*.js") for n in re.findall(r"docLink\('([^']+)'", p.read_text(encoding="utf-8"))}
    assert names
    assert [f"{n}{lang}.md" for n in sorted(names) for lang in ("", ".ja")
            if not (ROOT / "docs" / f"{n}{lang}.md").exists()] == []


@pytest.mark.parametrize("path", [p for p in DOCS if p.name.endswith(".ja.md")
                                  and p.with_name(p.name[:-6] + ".md").exists()],
                         ids=lambda p: str(p.relative_to(ROOT)))
def test_both_languages_have_the_same_sections(path):
    english = path.with_name(path.name[:-6] + ".md")
    assert [len(h) for h, _ in headings(path)] == [len(h) for h, _ in headings(english)]


def test_every_picture_is_shown():
    shown = {(p.parent / unquote(t.partition("#")[0])).resolve() for p in DOCS for t in links(p) if "//" not in t}
    assert [str(p.relative_to(ROOT)) for p in listed("docs/images/*") if p not in shown] == []
