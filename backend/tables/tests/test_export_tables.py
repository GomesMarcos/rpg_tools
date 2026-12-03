"""Tests for the export_tables asset pipeline (Requirements 5.7, 16.2)."""

import json

from django.core.management import call_command
from django.core.management.base import CommandError
import pytest

from tables import source_data as sd
from tables.management.commands import export_tables as et

EXPECTED_FILES = {
    "events",
    "random_words",
    "npc",
    "story_hooks",
    "weather",
    "classic_roll",
    "names",
}


def _full(dice):
    return [{"min": v, "max": v, "text": str(v)} for v in et.DICE_RANGES[dice]]


@pytest.mark.parametrize("dice", ["d6", "2d6", "d66"])
def test_validate_accepts_full_coverage(dice):
    et.validate_table("t", dice, _full(dice))


@pytest.mark.parametrize("dice", ["d6", "2d6", "d66"])
def test_validate_rejects_gap(dice):
    entries = _full(dice)[:-1]
    with pytest.raises(et.TableValidationError, match="gap"):
        et.validate_table("t", dice, entries)


@pytest.mark.parametrize("dice", ["d6", "2d6", "d66"])
def test_validate_rejects_overlap(dice):
    entries = [
        *_full(dice),
        {"min": et.DICE_RANGES[dice][0], "max": et.DICE_RANGES[dice][0], "text": "x"},
    ]
    with pytest.raises(et.TableValidationError, match="overlap"):
        et.validate_table("t", dice, entries)


def test_validate_rejects_invalid_d66_value():
    entries = _full("d66")
    entries[0] = {"min": 17, "max": 17, "text": "x"}
    with pytest.raises(et.TableValidationError):
        et.validate_table("t", "d66", entries)


def test_command_fails_on_gap_and_writes_nothing(tmp_path, monkeypatch):
    monkeypatch.setattr(sd, "ARMOR", sd.ARMOR[:-1])
    out = tmp_path / "out"
    with pytest.raises(CommandError, match="validation failed"):
        call_command("export_tables", output_dir=str(out))
    assert not out.exists() or not list(out.iterdir())


def test_command_exports_files_with_source_and_page(tmp_path):
    call_command("export_tables", output_dir=str(tmp_path))
    files = {p.stem for p in tmp_path.glob("*.json")}
    assert files == EXPECTED_FILES
    assert not list(tmp_path.glob("*.tmp"))
    for name in files:
        doc = json.loads((tmp_path / f"{name}.json").read_text(encoding="utf-8"))
        assert doc["formatVersion"] == et.FORMAT_VERSION
        assert doc["meta"]["source"]
        assert "page" in doc["meta"]
        if name != "names":
            assert doc["meta"]["page"] not in (None, "")
