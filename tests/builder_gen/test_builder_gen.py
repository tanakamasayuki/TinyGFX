"""TinyGFXBuilder's modules, run in Node: the header it writes and its rules."""

import builder_tool as bt


def test_rules():
    assert "ok" in bt.node("unit")


def test_reference_headers_are_current():
    """The committed headers are what the committed projects give, byte for byte."""
    bt.node("samples", "--check")
