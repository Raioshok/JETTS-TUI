"""Blender chat tools: wiring, and what they hand back to the agent."""

import json
from unittest.mock import patch

import pytest

from tools import blender_studio as studio
from tools.blender_tool import blender_render, blender_run_script, blender_status
from tools.registry import discover_builtin_tools, registry
from toolsets import _JETTSTUI_CORE_TOOLS, resolve_toolset

SCENE = {"objects": [{"name": "Cube"}], "triangles": 12, "size": [1, 1, 1]}


def test_tools_are_registered_and_resolvable():
    discover_builtin_tools()
    tools = registry.get_available_toolsets()["blender-3d"]["tools"]
    for name in ("blender_status", "blender_render", "blender_run_script"):
        assert name in tools
        assert name in _JETTSTUI_CORE_TOOLS
        assert name in resolve_toolset("blender-3d")
        assert name in resolve_toolset("blender")


def test_without_blender():
    with patch.object(studio, "find_blender_binary", return_value=None):
        assert json.loads(blender_status())["available"] is False
        assert "not installed" in json.loads(blender_render("a chair"))["error"]


def test_empty_requests():
    assert "error" in json.loads(blender_render(""))
    assert "error" in json.loads(blender_run_script("  "))


@pytest.fixture
def blender(tmp_path, monkeypatch):
    monkeypatch.setenv("JETTSTUI_HOME", str(tmp_path))
    studio._jobs.clear()

    def run(job, spec, base=None, timeout=0):
        if "boom" in open(spec["script"], encoding="utf-8").read():
            return {"ok": False, "error": "line 1: boom", "script_error": True}
        for key in ("blend", "glb", "thumb"):
            open(spec[key], "wb").write(b"x")
        return {"ok": True, "scene": SCENE}

    monkeypatch.setattr(studio, "run_blender", run)
    monkeypatch.setattr(studio, "find_blender_binary", lambda: "blender")


def test_a_second_call_adds_a_version_to_the_same_project(blender):
    first = json.loads(blender_render("a cube", custom_bpy_script="import bpy"))
    second = json.loads(blender_render("taller", custom_bpy_script="import bpy", project_id=first["project_id"]))
    assert first["output_exists"] and studio.find_file(first["filename"])
    assert (second["project_id"], second["version"]) == (first["project_id"], 2)


def test_a_failed_first_build_leaves_no_empty_project(blender):
    assert "boom" in json.loads(blender_render("a cube", custom_bpy_script="boom()"))["error"]
    assert "not allowed" in json.loads(blender_render("a cube", custom_bpy_script="import os"))["error"]
    assert studio.listing() == []


def test_run_script_reports_no_output_when_nothing_was_written():
    with patch("tools.blender_tool._execute_blender_script", return_value={"success": True, "stdout": "ok"}):
        result = json.loads(blender_run_script("import bpy", output_path="/nonexistent/x.glb"))
    assert result["output_exists"] is False and result["output_path"] is None
