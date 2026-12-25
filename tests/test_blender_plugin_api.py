"""REST for the Blender page: validation, status codes and uploads."""

import time

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from plugins.blender.dashboard import plugin_api
from tools import blender_studio as studio


@pytest.fixture
def client(tmp_path, monkeypatch):
    monkeypatch.setenv("JETTSTUI_HOME", str(tmp_path))
    monkeypatch.setattr(studio, "find_blender_binary", lambda: "blender")
    monkeypatch.setattr(studio, "blender_version", lambda _: "Blender 5.0")
    studio._jobs.clear()

    def run(job, spec, base=None, timeout=0):
        for key in ("blend", "glb", "thumb", "output"):
            if key in spec:
                open(spec[key], "wb").write(b"x")
        return {"ok": True, "scene": {"objects": [], "triangles": 0, "size": [0, 0, 0]}}

    monkeypatch.setattr(studio, "run_blender", run)
    app = FastAPI()
    app.include_router(plugin_api.router)
    return TestClient(app)


def settle(client, project_id):
    for _ in range(100):
        project = client.get(f"/projects/{project_id}").json()
        if project["job"]["state"] != "running":
            return project
        time.sleep(0.05)
    raise AssertionError("the job never finished")


def test_without_blender_nothing_is_created(client, monkeypatch):
    monkeypatch.setattr(studio, "find_blender_binary", lambda: None)
    assert client.get("/status").json()["available"] is False
    assert client.post("/projects", json={"text": "a chair"}).status_code == 503
    assert client.get("/projects").json()["projects"] == []


def test_upload_becomes_a_project_and_round_trips(client):
    made = client.post("/upload", files={"file": ("my weird/../chair#1!.obj", b"v 0 0 0\n")})
    assert made.status_code == 200
    project = settle(client, made.json()["id"])
    assert project["job"]["state"] == "done" and project["current"] == 1
    name = f"{project['id']}~v1.glb"
    assert client.get(f"/files/{name}").content == b"x"
    assert client.get(f"/data/{name}").json()["url"].startswith("data:model/gltf-binary;base64,")
    assert client.delete(f"/projects/{project['id']}").status_code == 200
    assert client.get(f"/projects/{project['id']}").status_code == 404


def test_upload_limits(client, monkeypatch, tmp_path):
    monkeypatch.setattr(plugin_api, "MAX_UPLOAD_BYTES", 16)
    assert client.post("/upload", files={"file": ("big.glb", b"x" * 32)}).status_code == 413
    assert client.post("/upload", files={"file": ("run.exe", b"x")}).status_code == 400
    assert not [p for p in (tmp_path / "blender_models").iterdir() if p.is_file()]


def test_bad_requests_are_refused(client):
    project_id = studio.create("x")
    assert client.post("/import", json={"path": __file__}).status_code == 400
    assert client.post(f"/projects/{project_id}/render", json={"width": 99999}).status_code == 422
    assert client.post(f"/projects/{project_id}/edit", json={"changes": [{"object": "a", "action": "explode"}]}).status_code == 422
    assert client.post(f"/projects/{project_id}/script", json={"script": "import bpy"}).status_code == 409
    assert client.get("/files/..%5Cproject.json").status_code == 404
