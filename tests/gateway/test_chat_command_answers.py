"""Slash commands typed in a chat must be answered, and must obey their argument."""

import threading
from types import SimpleNamespace
from unittest.mock import MagicMock, patch

import pytest
import yaml

import gateway.run as gateway_run
from gateway.config import GatewayConfig, Platform
from gateway.platforms.base import MessageEvent
from gateway.session import SessionSource


def _event(text):
    source = SessionSource(platform=Platform.TELEGRAM, user_id="1", chat_id="2", chat_type="dm", user_name="t")
    return MessageEvent(text=text, source=source)


@pytest.fixture
def runner(tmp_path, monkeypatch):
    monkeypatch.setattr(gateway_run, "_jettstui_home", tmp_path)
    monkeypatch.setenv("TERMINAL_CWD", str(tmp_path))
    r = object.__new__(gateway_run.GatewayRunner)
    r.config = GatewayConfig()
    r.adapters = {}
    r._session_model_overrides = {}
    r._voice_mode = {}
    return r


def _display(tmp_path):
    return (yaml.safe_load((tmp_path / "config.yaml").read_text(encoding="utf-8")) or {}).get("display", {})


@pytest.mark.asyncio
async def test_footer_status_does_not_change_the_setting(runner, tmp_path):
    await runner._handle_footer_command(_event("/footer on"))
    assert _display(tmp_path)["runtime_footer"]["enabled"] is True
    await runner._handle_footer_command(_event("/footer status"))
    await runner._handle_footer_command(_event("/footer on"))
    assert _display(tmp_path)["runtime_footer"]["enabled"] is True


@pytest.mark.asyncio
async def test_debug_local_never_uploads(runner):
    from jettstui_constants import get_jettstui_home

    with patch("jettstui.debug._capture_dump", return_value="dump"), \
         patch("jettstui.debug.collect_debug_report", return_value="the report"), \
         patch("jettstui.debug.upload_to_pastebin") as upload:
        await runner._handle_debug_command(_event("/debug local"))
        await runner._handle_debug_command(_event("/debug locl"))
    upload.assert_not_called()
    (saved,) = (get_jettstui_home() / "logs").glob("debug-report-*.txt")
    assert saved.read_text(encoding="utf-8") == "the report"


@pytest.mark.asyncio
async def test_unknown_voice_word_does_not_toggle(runner):
    assert "Usage" in await runner._handle_voice_command(_event("/voice bogus"))
    assert runner._voice_mode == {}


@pytest.mark.asyncio
async def test_busy_saves_and_applies_at_once(runner, tmp_path):
    adapter = SimpleNamespace(_busy_text_mode="interrupt")
    runner.adapters = {Platform.TELEGRAM: adapter}
    await runner._handle_busy_command(_event("/busy queue"))
    assert _display(tmp_path)["busy_input_mode"] == "queue"
    assert (runner._busy_input_mode, adapter._busy_text_mode) == ("queue", "queue")
    assert "queue" in await runner._handle_busy_command(_event("/busy"))
    assert "Usage" in await runner._handle_busy_command(_event("/busy nope"))
    assert runner._busy_input_mode == "queue"


@pytest.mark.asyncio
async def test_curator_answers_and_refuses_verbs_that_prompt(runner):
    assert "curator" in (await runner._handle_curator_command(_event("/curator"))).lower()
    with patch("jettstui.curator.cli_main") as cli_main:
        assert "Usage" in await runner._handle_curator_command(_event("/curator prune"))
    cli_main.assert_not_called()


@pytest.mark.asyncio
async def test_review_doctor_and_permissions_answer(runner):
    assert "Not a git repository" in await runner._handle_review_command(_event("/review"))
    assert "Python" in await runner._handle_doctor_command(_event("/doctor"))
    assert "Approvals" in await runner._handle_permissions_command(_event("/permissions"))


@pytest.mark.asyncio
async def test_model_switch_warning_reads_the_stored_chat(tmp_path):
    from jettstui.context_switch_guard import enrich_model_switch_warnings_for_gateway
    from jettstui_state import AsyncSessionDB, SessionDB

    db = SessionDB(tmp_path / "state.db")
    db.create_session("s1", source="telegram")
    db.append_message("s1", role="user", content="hello")
    fake = SimpleNamespace(
        _agent_cache_lock=threading.Lock(),
        _agent_cache={"k": (MagicMock(),)},
        _session_db=AsyncSessionDB(db),
        session_store=SimpleNamespace(get_or_create_session=lambda _s: SimpleNamespace(session_id="s1")),
    )
    with patch("jettstui.context_switch_guard.merge_preflight_compression_warning") as merge:
        enrich_model_switch_warnings_for_gateway(MagicMock(), fake, session_key="k", source=None)
    db.close()
    assert merge.call_args.kwargs["messages"][0]["content"] == "hello"
