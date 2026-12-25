"""Contracts behind the backend's memory and latency fixes."""

import subprocess
import sys
from pathlib import Path

import pytest

REPO = Path(__file__).resolve().parents[1]


def test_listing_platforms_does_not_load_the_feishu_sdk():
    code = (
        "import sys; import plugins.platforms.feishu.adapter as a; "
        "assert 'lark_oapi' not in sys.modules; "
        "assert a._load_sdk() == ('lark_oapi' in sys.modules)"
    )
    subprocess.run([sys.executable, "-c", code], cwd=REPO, check=True, timeout=60)


def test_unreachable_endpoint_is_probed_once_then_again_after_a_minute(monkeypatch):
    from agent import model_metadata

    model_metadata._endpoint_probe_path_cache.clear()
    calls = []
    clock = [1000.0]

    class Client:
        def __init__(self, **_):
            pass

        def __enter__(self):
            return self

        def __exit__(self, *_):
            return False

        def get(self, url):
            calls.append(url)
            raise OSError("refused")

    monkeypatch.setattr("httpx.Client", Client)
    monkeypatch.setattr(model_metadata.time, "monotonic", lambda: clock[0])

    assert model_metadata.detect_local_server_type("http://10.0.0.9:1/v1") is None
    first = len(calls)
    assert model_metadata.detect_local_server_type("http://10.0.0.9:1/v1") is None
    assert first and len(calls) == first

    clock[0] += 61
    model_metadata.detect_local_server_type("http://10.0.0.9:1/v1")
    assert len(calls) == 2 * first


def test_session_abandoned_mid_turn_is_freed_once_the_turn_ends(monkeypatch):
    from tui_gateway import server

    timers = []

    class Timer:
        def __init__(self, _delay, fn):
            timers.append(fn)

        def start(self):
            pass

    closed = []
    monkeypatch.setattr(server.threading, "Timer", Timer)
    monkeypatch.setattr(
        server, "_teardown_popped_session", lambda s, end_reason: closed.append(end_reason)
    )
    session = {"transport": server._detached_ws_transport, "running": True}
    monkeypatch.setitem(server._sessions, "perf-sid", session)

    server._schedule_ws_orphan_reap("perf-sid")
    timers.pop()()
    assert not closed and len(timers) == 1

    session["running"] = False
    timers.pop()()
    assert closed == ["ws_orphan_reap"] and not timers


def test_deleting_a_session_over_rest_removes_its_files(monkeypatch):
    pytest.importorskip("fastapi")
    from fastapi.testclient import TestClient

    from jettstui import web_server
    from jettstui_constants import get_jettstui_home
    from jettstui_state import SessionDB

    db = SessionDB()
    db.create_session("perf-del", source="cli")
    db.close()
    dump = get_jettstui_home() / "sessions" / "request_dump_perf-del_1.json"
    dump.parent.mkdir(parents=True, exist_ok=True)
    dump.write_text("{}")

    client = TestClient(web_server.app)
    client.headers[web_server._SESSION_HEADER_NAME] = web_server._SESSION_TOKEN
    assert client.delete("/api/sessions/perf-del").json() == {"ok": True}
    assert not dump.exists()
