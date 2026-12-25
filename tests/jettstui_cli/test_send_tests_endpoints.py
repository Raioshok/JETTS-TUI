"""Test event / test message endpoints, run against a real route and a real child."""

import asyncio
import threading

import pytest

pytest.importorskip("aiohttp")
pytest.importorskip("starlette.testclient")


@pytest.fixture
def client(monkeypatch, _isolate_jettstui_home):
    from starlette.testclient import TestClient

    import jettstui_state
    from jettstui.web_server import _SESSION_HEADER_NAME, _SESSION_TOKEN, app
    from jettstui_constants import get_jettstui_home

    monkeypatch.setattr(jettstui_state, "DEFAULT_DB_PATH", get_jettstui_home() / "state.db")
    c = TestClient(app)
    c.headers[_SESSION_HEADER_NAME] = _SESSION_TOKEN
    return c


@pytest.fixture
def receiver(monkeypatch):
    """The gateway's real webhook handler on a free local port."""
    from aiohttp import web

    import jettstui.webhook as wh
    from gateway.config import PlatformConfig
    from gateway.platforms.webhook import WebhookAdapter

    adapter = WebhookAdapter(PlatformConfig(enabled=True, extra={}))
    seen = []

    async def handle_message(event):
        seen.append(event)

    adapter.handle_message = handle_message
    loop = asyncio.new_event_loop()
    ready = threading.Event()
    port = []

    async def start():
        app = web.Application()
        app.router.add_post("/webhooks/{route_name}", adapter._handle_webhook)
        runner = web.AppRunner(app)
        await runner.setup()
        site = web.TCPSite(runner, "127.0.0.1", 0)
        await site.start()
        port.append(site._server.sockets[0].getsockname()[1])
        ready.set()

    def run():
        loop.create_task(start())
        loop.run_forever()

    thread = threading.Thread(target=run, daemon=True)
    thread.start()
    assert ready.wait(10)
    monkeypatch.setattr(wh, "_get_webhook_base_url", lambda: f"http://127.0.0.1:{port[0]}")
    yield seen
    loop.call_soon_threadsafe(loop.stop)
    thread.join(10)


def _save(**route):
    import jettstui.webhook as wh

    wh._save_subscriptions({"gh": {"secret": "s3cret", "prompt": "{message}", **route}})


def test_event_reaches_a_route_that_filters_events(client, receiver, monkeypatch):
    monkeypatch.setenv("HTTP_PROXY", "http://127.0.0.1:9")
    _save(events=["pull_request"])

    assert client.post("/api/webhooks/gh/test").json()["status"] == "accepted"
    assert [e.source.user_name for e in receiver] == ["gh"]


def test_event_on_a_disabled_route(client, receiver):
    _save(enabled=False)

    assert client.post("/api/webhooks/gh/test").json()["status"] == "disabled"
    assert receiver == []


def test_event_without_a_gateway_or_route(client, monkeypatch):
    import jettstui.webhook as wh

    monkeypatch.setattr(wh, "_get_webhook_base_url", lambda: "http://127.0.0.1:1")
    _save()

    assert client.post("/api/webhooks/gh/test").json()["status"] == "unreachable"
    assert client.post("/api/webhooks/nope/test").status_code == 404


def test_message_without_a_home_channel(client):
    from jettstui_constants import get_jettstui_home

    (get_jettstui_home() / ".env").write_text(
        "TELEGRAM_BOT_TOKEN=123456789:ABCDEFGHIJKLMNOPQRSTUVWXYZ_1234\n", encoding="utf-8"
    )

    r = client.post("/api/messaging/platforms/telegram/test-message")

    assert r.json()["status"] == "no_home", r.json()
    assert client.post("/api/messaging/platforms/nope/test-message").status_code == 404


def test_message_for_another_profile_does_not_use_this_ones_keys(client, monkeypatch):
    import subprocess

    import jettstui.web_server as ws

    calls = []

    def fake_run(cmd, **kwargs):
        calls.append((cmd, kwargs["env"]))
        return subprocess.CompletedProcess(cmd, 0, stdout='note\n{"success": true}', stderr="")

    monkeypatch.setattr(ws, "_profile_cli_args", lambda p: ["-p", p] if p else [])
    monkeypatch.setattr(ws.subprocess, "run", fake_run)
    monkeypatch.setenv("TELEGRAM_BOT_TOKEN", "mine")

    url = "/api/messaging/platforms/telegram/test-message"
    assert client.post(url, params={"profile": "worker"}).json()["status"] == "sent"
    assert client.post(url).json()["status"] == "sent"

    (cmd, env), (_, own_env) = calls
    assert cmd[cmd.index("send") - 1] == "worker"
    assert "TELEGRAM_BOT_TOKEN" not in env
    assert own_env["TELEGRAM_BOT_TOKEN"] == "mine"
