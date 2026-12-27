"""The app interface at /app/ and its shell at /api/terminal."""

import time

import pytest
from fastapi import FastAPI

pytest.importorskip("starlette.testclient")
from starlette.testclient import TestClient
from starlette.websockets import WebSocketDisconnect

from jettstui import web_server


@pytest.fixture
def dists(tmp_path, monkeypatch):
    for name in ("web", "app"):
        (tmp_path / name / "assets").mkdir(parents=True)
        (tmp_path / name / "index.html").write_text(f"<head></head>{name}")
    (tmp_path / "app" / "assets" / "main-abc.js").write_text("app code")
    (tmp_path / "secret.txt").write_text("secret")
    monkeypatch.delenv("JETTSTUI_SERVE_HEADLESS", raising=False)
    monkeypatch.setattr(web_server, "WEB_DIST", tmp_path / "web")
    monkeypatch.setattr(web_server, "APP_DIST", tmp_path / "app")
    return tmp_path


def _client():
    app = FastAPI()
    web_server.mount_spa(app)
    return TestClient(app)


def test_root_opens_the_app_and_keeps_the_query(dists):
    client = _client()
    response = client.get("/?profile=work", follow_redirects=False, headers={"x-forwarded-prefix": "/jt"})
    assert response.headers["location"] == "/jt/app/?profile=work"

    page = client.get("/app/")
    assert page.text.endswith("app")
    assert web_server._SESSION_TOKEN in page.text
    assert client.get("/?classic").text.endswith("web")
    assert client.get("/sessions").text.endswith("web")


def test_root_stays_classic_until_the_app_is_built(dists):
    (dists / "app" / "index.html").unlink()
    client = _client()
    assert client.get("/").text.endswith("web")
    assert client.get("/app/").status_code == 404


def test_app_serves_only_its_own_files(dists):
    client = _client()
    assert client.get("/app/assets/main-abc.js").text == "app code"
    for path in ("/app/%2e%2e/secret.txt", "/app/assets/missing.js"):
        response = client.get(path)
        assert response.status_code == 404
        assert "secret" not in response.text


class _Shell:
    """Echoes what is typed, like a terminal would."""

    spawned: list = []

    def __init__(self, cwd):
        self.cwd, self.out, self.closed = cwd, [], False
        _Shell.spawned.append(self)

    def read(self, timeout):
        if self.closed:
            return None
        if self.out:
            return self.out.pop(0)
        time.sleep(0.01)
        return b""

    def write(self, raw):
        self.out.append(raw)

    def resize(self, *, cols, rows):
        self.size = (cols, rows)

    def close(self):
        self.closed = True


@pytest.fixture
def shells(monkeypatch):
    _Shell.spawned = []
    monkeypatch.setattr(web_server, "_PTY_BRIDGE_AVAILABLE", True)
    monkeypatch.setattr(web_server.PtyBridge, "spawn", lambda argv, cwd=None, env=None: _Shell(cwd))
    monkeypatch.setattr(web_server.app.state, "auth_required", False, raising=False)
    with TestClient(web_server.app) as client:
        yield client


def _terminal(**params):
    query = "&".join(f"{key}={value}" for key, value in params.items())
    return f"/api/terminal?token={web_server._SESSION_TOKEN}&{query}"


def test_shell_survives_a_dropped_connection_until_it_is_closed(shells, tmp_path):
    with shells.websocket_connect(_terminal(attach="tab1", cwd=tmp_path)) as ws:
        ws.send_bytes(b"\x1b[RESIZE:100;40]")
        ws.send_text("hello")
        assert ws.receive_bytes() == b"hello"
    with shells.websocket_connect(_terminal(attach="tab1")) as ws:
        assert ws.receive_bytes() == b"hello"
        assert len(_Shell.spawned) == 1
        ws.send_bytes(web_server._PTY_CLOSE)
        with pytest.raises(WebSocketDisconnect):
            while True:
                ws.receive_bytes()
    shell = _Shell.spawned[0]
    assert (shell.cwd, shell.size, shell.closed) == (str(tmp_path), (100, 40), True)


def test_shell_needs_the_session_token(shells):
    with pytest.raises(WebSocketDisconnect):
        with shells.websocket_connect("/api/terminal?token=wrong&attach=tab1"):
            pass
    assert _Shell.spawned == []
