"""The 3D studio: script guard, repair loop, versions, jobs, and real Blender when installed."""

import json
import threading
from types import SimpleNamespace

import pytest

from tools import blender_studio as studio

CUBE = "# Name: Test cube\nimport bpy\nbpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0, 0.5))\nbpy.context.object.name = 'Cube'\n"
SCENE = {"objects": [{"name": "Cube", "location": [0, 0, 0.5], "size": [1, 1, 1], "material": None}], "triangles": 12, "size": [1, 1, 1]}


@pytest.fixture
def home(tmp_path, monkeypatch):
    monkeypatch.setenv("JETTSTUI_HOME", str(tmp_path))
    studio._jobs.clear()
    return tmp_path


@pytest.fixture
def fake(home, monkeypatch):
    """Scripted model answers and Blender results; records what was asked."""
    seen = SimpleNamespace(asked=[], specs=[], answers=[], results=[])

    def call_llm(**kwargs):
        seen.asked.append(kwargs)
        return SimpleNamespace(choices=[SimpleNamespace(finish_reason="stop", message=SimpleNamespace(content=seen.answers.pop(0)))])

    def run_blender(job, spec, base=None, timeout=0):
        seen.specs.append((spec, base))
        result = seen.results.pop(0) if seen.results else {"ok": True, "scene": SCENE}
        if result["ok"]:
            for key in ("blend", "glb", "thumb", "output"):
                if key in spec:
                    open(spec[key], "wb").write(b"x")
        return result

    monkeypatch.setattr("agent.auxiliary_client.call_llm", call_llm)
    monkeypatch.setattr(studio, "run_blender", run_blender)
    monkeypatch.setattr(studio, "find_blender_binary", lambda: "blender")
    monkeypatch.setattr(studio, "blender_version", lambda _: "Blender 5.0")
    return seen


def answer(script, said="Here it is."):
    return f"{said}\n```python\n{script}```"


def write(project_id, text, **kwargs):
    return studio.perform(studio.begin(project_id, "prompt"), lambda job: studio.write_model(job, text, **kwargs))


@pytest.mark.parametrize("line", [
    "import os", "import subprocess as s", "from urllib import request", "open('x')", "eval('1')", "().__class__",
    "bpy.ops.wm.save_as_mainfile(filepath='x')", "bpy.ops.export_scene.gltf(filepath='x')", "bpy.app.handlers.save_post.append(f)",
    "o = bpy.ops", "from bpy import ops", "import bpy.ops as o", "getattr(bpy, 'app')", "bpy.data.images['a'].save()",
    "bpy.data.libraries.load('x')", "bpy.context.object.driver_add('location')",
])
def test_scripts_may_only_build(line):
    assert studio.check_script(f"import bpy\n{line}\n")


def test_ordinary_scripts_pass():
    assert studio.check_script(CUBE + "import math, random\nfrom mathutils import Vector\nif __name__ == '__main__':\n    print(math.pi)\n") is None


def test_a_failing_script_is_repaired_and_only_the_working_one_is_kept(fake):
    fake.answers = [answer("import os\n"), answer("import bpy\nboom()\n"), answer(CUBE)]
    fake.results = [{"ok": False, "error": "line 2: boom", "script_error": True}, {"ok": True, "scene": SCENE}]
    project_id = studio.create("a cube")
    version = write(project_id, "a cube")

    assert version["n"] == 1 and studio.script_of(project_id, 1) == CUBE
    assert "line 2: boom" in fake.asked[2]["messages"][-1]["content"]
    assert studio.load(project_id)["name"] == "Test cube"
    assert not list(studio.project_dir(project_id).glob("*build-*"))


def test_follow_up_sends_the_script_and_hand_edits(fake):
    fake.answers = [answer(CUBE), answer(CUBE)]
    project_id = studio.create("a cube")
    write(project_id, "a cube")
    change = {"object": "Cube", "scale": [2, 1, 1]}
    studio.perform(studio.begin(project_id, "edit"), lambda job: studio.edit(job, [change]))
    write(project_id, "make it taller")

    request = fake.asked[1]["messages"][1]["content"]
    assert CUBE in request and json.dumps(change) in request and "make it taller" in request
    assert [v["n"] for v in studio.load(project_id)["versions"]] == [1, 2, 3]


def test_imported_models_are_changed_in_place(fake, tmp_path):
    fake.answers = [answer(CUBE)]
    project_id = studio.create("chair")
    studio.perform(studio.begin(project_id, "import"), lambda job: studio.import_file(job, tmp_path / "chair.glb"))
    write(project_id, "paint it red")

    spec, base = fake.specs[-1]
    assert spec["on_base"] and base.name == f"{project_id}~v1.blend"


def test_a_bad_self_check_keeps_the_working_model(fake):
    fake.answers = [answer(CUBE), answer("import os\n")]
    project_id = studio.create("a cube")
    assert write(project_id, "a cube", improve=True)["n"] == 1
    assert studio.script_of(project_id, 1) == CUBE


def test_failure_leaves_the_project_as_it_was(fake):
    fake.answers = [answer(CUBE)] + [answer("x = (\n")] * 4
    project_id = studio.create("a cube")
    write(project_id, "a cube")
    with pytest.raises(studio.StudioError):
        write(project_id, "break it")
    assert studio.load(project_id)["current"] == 1
    assert studio.job_of(project_id).state == "error"


def test_one_job_per_project_and_cancel(home):
    project_id = studio.create("a cube")
    waiting = threading.Event()

    def work(job):
        waiting.set()
        job.stop.wait(10)
        job.at("building")

    job = studio.start(project_id, "prompt", work)
    assert waiting.wait(5)
    with pytest.raises(studio.StudioError):
        studio.begin(project_id, "render")
    with pytest.raises(studio.StudioError):
        studio.delete(project_id)
    job.cancel()
    for _ in range(100):
        if job.state != "running":
            break
        threading.Event().wait(0.05)
    assert job.state == "cancelled"


@pytest.mark.parametrize("name", ["../project.json", "..\\x.glb", "C:x.glb", "a/b.glb", "..~x.glb", ""])
def test_files_stay_inside_the_models_folder(home, name):
    assert studio.find_file(name) is None


@pytest.mark.parametrize("project_id", ["..", "../x", "A", ""])
def test_project_ids_cannot_name_other_folders(home, project_id):
    with pytest.raises(studio.StudioError):
        studio.delete(project_id)


# The wrapper clears PATH and HOME, so the real run is found by install folder.
@pytest.mark.skipif(not studio.find_blender_binary(), reason="Blender is not installed")
def test_real_blender_builds_edits_renders_and_exports(home):
    project_id = studio.create("cube")

    def do(kind, work):
        return studio.perform(studio.begin(project_id, kind), work)

    first = do("script", lambda job: studio.run_script(job, CUBE))
    assert first["scene"]["size"] == [1, 1, 1] and first["scene"]["watertight"]

    with pytest.raises(studio.StudioError, match="line 2"):
        do("script", lambda job: studio.run_script(job, "import bpy\nboom()\n"))

    # Curves report a placeholder size until drawn; the real one must win.
    curve = ("import bpy\nc = bpy.data.curves.new('Wire', 'CURVE')\nc.dimensions = '3D'\nc.bevel_depth = 0.01\n"
             "s = c.splines.new('POLY')\ns.points.add(1)\ns.points[1].co = (0, 0, 0.5, 1)\n"
             "bpy.context.collection.objects.link(bpy.data.objects.new('Wire', c))\n")
    wire = do("script", lambda job: studio.run_script(job, curve))
    assert wire["scene"]["size"][2] == pytest.approx(0.5, abs=0.02) and wire["scene"]["size"][0] < 0.05
    studio.restore(project_id, 1)

    paint = {"object": "Cube", "scale": [2, 1, 1], "material": {"color": [1, 0, 0]}}
    second = do("edit", lambda job: studio.edit(job, [paint]))
    assert second["scene"]["size"] == [2, 1, 1]
    assert second["scene"]["objects"][0]["material"]["color"] == [1, 0, 0]

    picture = do("render", lambda job: studio.render(job, {"width": 64, "height": 64, "samples": 4}))
    assert studio.find_file(picture["file"]).stat().st_size > 0
    assert do("export", lambda job: studio.export(job, "stl")).stat().st_size > 0
    assert not list(studio.project_dir(project_id).glob("*.json.tmp")) and not list(studio.project_dir(project_id).glob("*.job.json"))
