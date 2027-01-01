"""A working key on a custom endpoint must not be reported, or used, wrongly."""

import asyncio

import httpx
import pytest

import jettstui.runtime_provider as rp
from jettstui import web_server as ws
from jettstui.config import load_config

URL = "https://llm.example.com/v1"


@pytest.fixture
def server(monkeypatch):
    """Stand-in endpoint: ``server.reply(request)`` decides, ``server.seen`` records."""

    class Server:
        seen: list = []

        @staticmethod
        def reply(request):
            ok = request.headers.get("authorization") == "Bearer right-key"
            return httpx.Response(200 if ok else 401, json={"data": [{"id": "m1"}]} if ok else {})

    state = Server()
    state.seen = []

    def handle(request):
        state.seen.append(request)
        return state.reply(request)

    real = httpx.Client
    monkeypatch.setattr(
        httpx, "Client", lambda **kw: real(transport=httpx.MockTransport(handle), **kw)
    )
    return state


def _body(**kw):
    return ws.CustomEndpointUpdate(**{"name": "Proxy", "base_url": URL, "model": "m1", **kw})


def _check(**kw):
    return asyncio.run(ws.validate_custom_endpoint(_body(**kw)))


def _save(**kw):
    return ws.upsert_custom_endpoint(_body(**kw))


def test_blank_key_field_tests_the_saved_key(server):
    _save(id="proxy", api_key="right-key")
    result = _check(id="proxy")
    assert result["ok"], result["message"]
    assert result["models"] == ["m1"]


def test_saved_key_is_not_sent_to_another_host(server):
    _save(id="proxy", api_key="right-key")
    result = _check(id="proxy", base_url="https://elsewhere.example.net/v1")
    assert not result["ok"]
    assert all("authorization" not in r.headers for r in server.seen)
    assert "rejected" not in result["message"]


def test_missing_key_is_not_called_rejected(server):
    message = _check()["message"]
    assert "needs an API key" in message
    assert "rejected" not in message


def test_wrong_key_is_rejected_without_echoing_it(server):
    server.reply = lambda r: httpx.Response(401, json={"error": {"message": "bad key wrong-key"}})
    message = _check(api_key="wrong-key")["message"]
    assert "rejected the API key" in message
    assert "bad key" in message
    assert "wrong-key" not in message


def test_forbidden_does_not_blame_the_key(server):
    server.reply = lambda r: httpx.Response(403)
    message = _check(api_key="right-key")["message"]
    assert "403" in message
    assert "rejected the API key" not in message


def test_identifies_as_jettstui_not_a_bare_script(server):
    _check(api_key="right-key")
    assert "jettstui" in server.seen[0].headers["user-agent"]


def test_saved_extra_headers_are_sent(server):
    _save(id="proxy", api_key="right-key")
    cfg = load_config()
    cfg["providers"]["proxy"]["extra_headers"] = {"X-Team": "t1"}
    ws.save_config(cfg)
    _check(id="proxy")
    assert server.seen[0].headers["x-team"] == "t1"


def test_address_without_v1_is_named_as_the_problem(server):
    good = server.reply
    server.reply = lambda r: good(r) if r.url.path.startswith("/v1/") else httpx.Response(401)
    result = _check(base_url="https://llm.example.com", api_key="right-key")
    assert not result["ok"]
    assert URL in result["message"]
    assert "rejected" not in result["message"]


def test_anthropic_style_endpoint_gets_its_own_key_header(server):
    def reply(r):
        ok = r.headers.get("x-api-key") == "right-key" and r.url.path == "/anthropic/v1/models"
        return httpx.Response(200 if ok else 401, json={"data": [{"id": "m1"}]} if ok else {})

    server.reply = reply
    assert _check(base_url="https://llm.example.com/anthropic", api_key="right-key")["ok"]


@pytest.mark.parametrize("name", ["deepseek", "nvidia", "openrouter", "my-proxy"])
def test_default_custom_endpoint_uses_its_own_key(name):
    response = _save(id=name, name=name, api_key="own-key", make_default=True)
    saved = next(e for e in response["endpoints"] if e["id"] == response["id"])
    assert saved["is_current"]
    runtime = rp.resolve_runtime_provider(requested=load_config()["model"]["provider"])
    assert (runtime["base_url"], runtime["api_key"]) == (URL, "own-key")


def test_already_saved_builtin_name_works_after_use():
    cfg = load_config()
    cfg["providers"] = {
        "deepseek": {"name": "DeepSeek", "base_url": URL, "model": "m1", "api_key": "own-key"}
    }
    ws.save_config(cfg)
    assert ws.activate_custom_endpoint("deepseek")["ok"]
    assert ws.list_custom_endpoints()["endpoints"][0]["is_current"]
    runtime = rp.resolve_runtime_provider(requested=load_config()["model"]["provider"])
    assert (runtime["base_url"], runtime["api_key"]) == (URL, "own-key")

    ws.delete_custom_endpoint("deepseek")
    assert not load_config()["model"].get("provider")


def test_shared_url_recovers_the_endpoint_that_serves_the_model(monkeypatch):
    entries = {
        "first": {"base_url": URL, "model": "m1"},
        "second": {"base_url": URL, "model": "m2"},
        "third": {"base_url": URL, "model": "m1"},
    }
    monkeypatch.setattr(rp, "load_config", lambda: {"providers": entries})
    assert rp.canonical_custom_identity(base_url=URL, model="m2") == "custom:second"
    assert rp.canonical_custom_identity(base_url=URL, model="m1") == "custom:first"
    assert (
        rp.canonical_custom_identity(base_url=URL, model="m1", config_provider="third")
        == "custom:third"
    )
    assert rp.canonical_custom_identity(base_url=URL, model="unknown") == "custom:first"
