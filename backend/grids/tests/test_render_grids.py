"""Tests for the render_grids asset pipeline (Requirements 5.7, 16.2)."""

import json

from django.core.management import call_command


def _render(path):
    call_command("render_grids", output_dir=str(path))
    return path


def _snapshot(path):
    return {p.name: p.read_bytes() for p in path.iterdir()}


def test_render_grids_is_deterministic(tmp_path):
    first = _snapshot(_render(tmp_path / "a"))
    second = _snapshot(_render(tmp_path / "b"))
    assert first == second
    assert "manifest.json" in first


def test_manifest_references_existing_files(tmp_path):
    out = _render(tmp_path)
    manifest = json.loads((out / "manifest.json").read_text(encoding="utf-8"))
    assert manifest["terrains"]
    assert manifest["areas"]
    referenced = {f for group in manifest.values() for f in group.values()}
    for filename in referenced:
        path = out / filename
        assert path.is_file()
        assert path.read_text(encoding="utf-8").lstrip().startswith(("<svg", "<?xml"))
    # no stray SVGs outside the manifest
    assert {p.name for p in out.glob("*.svg")} == referenced


def test_rerender_removes_stale_svgs(tmp_path):
    (tmp_path / "stale.abc.svg").write_text("<svg/>")
    out = _render(tmp_path)
    assert not (out / "stale.abc.svg").exists()
