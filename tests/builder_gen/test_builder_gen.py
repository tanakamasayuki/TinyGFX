"""TinyGFXBuilder's modules, run in Node: the sketch it writes and its rules."""

import builder_tool as bt


def test_rules():
    assert "ok" in bt.node("unit")


def test_committed_sketches_are_current():
    """What builder_color/ and builder_mono/ run is what the committed projects give, byte for byte."""
    bt.node("samples", "--check")
