"""With two commands waiting, each chat app's button answers its own command."""

import json
import sys
import time
import types
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock

import pytest

from gateway.config import Platform, PlatformConfig
from gateway.platforms.base import SendResult
from tools import approval

SESSION = "agent:main:qqbot:c2c:u1"


@pytest.fixture(autouse=True)
def _clean(monkeypatch):
    monkeypatch.setenv("GATEWAY_ALLOW_ALL_USERS", "true")
    approval._gateway_queues.clear()
    yield
    approval._gateway_queues.clear()


# Each driver returns (adapter, press): press(n, choice) clicks on the n-th prompt sent.


def _telegram(monkeypatch):
    from tests.gateway.test_telegram_approval_buttons import _make_adapter

    monkeypatch.setenv("TELEGRAM_ALLOWED_USERS", "*")
    adapter = _make_adapter()
    adapter._bot.send_message = AsyncMock(return_value=SimpleNamespace(message_id=1))
    rows = []
    module = "plugins.platforms.telegram.adapter"
    monkeypatch.setattr(f"{module}.InlineKeyboardButton", lambda text, callback_data: callback_data)
    monkeypatch.setattr(f"{module}.InlineKeyboardMarkup", lambda r: rows.append(sum(r, [])))

    async def press(n, choice):
        query = AsyncMock()
        query.data = next(d for d in rows[n] if d.startswith(f"ea:{choice}:"))
        query.message = MagicMock(chat_id=12345)
        query.from_user = SimpleNamespace(id="1", first_name="A")
        await adapter._handle_callback_query(MagicMock(callback_query=query), MagicMock())

    return adapter, press


def _slack(monkeypatch):
    from tests.gateway.test_slack_approval_buttons import _attach_auth_runner, _make_adapter

    adapter = _make_adapter()
    _attach_auth_runner(adapter)
    adapter._channel_team["1"] = "T1"
    client = adapter._team_clients["T1"]
    client.chat_postMessage = AsyncMock(side_effect=[{"ts": "0.1"}, {"ts": "1.1"}])

    async def press(n, choice):
        blocks = client.chat_postMessage.call_args_list[n].kwargs["blocks"]
        name = "jettstui_deny" if choice == "deny" else f"jettstui_approve_{choice}"
        body = {
            "message": {"ts": f"{n}.1", "blocks": blocks},
            "channel": {"id": "C1"},
            "user": {"name": "a", "id": "U1"},
        }
        action = next(e for e in blocks[1]["elements"] if e["action_id"] == name)
        await adapter._handle_approval_action(AsyncMock(), body, action)

    return adapter, press


def _feishu(monkeypatch):
    from tests.gateway.test_feishu_approval_buttons import _make_adapter

    adapter = _make_adapter()
    adapter.send = AsyncMock()
    monkeypatch.setattr(adapter, "_is_interactive_operator_authorized", lambda _id: True)
    adapter._feishu_send_with_retry = AsyncMock(
        return_value=SimpleNamespace(success=lambda: True, data=SimpleNamespace(message_id="m"))
    )

    async def press(n, choice):
        card = json.loads(adapter._feishu_send_with_retry.call_args_list[n].kwargs["payload"])
        button = card["elements"][1]["actions"][0]["value"]
        await adapter._resolve_approval(button["approval_id"], choice, "A", open_id="o")

    return adapter, press


def _discord(monkeypatch):
    from plugins.platforms.discord.adapter import DiscordAdapter

    monkeypatch.setenv("DISCORD_ALLOW_ALL_USERS", "true")
    adapter = DiscordAdapter(PlatformConfig(enabled=True, token="***"))
    channel = SimpleNamespace(send=AsyncMock(return_value=SimpleNamespace(id=1)))
    adapter._client = SimpleNamespace(get_channel=lambda _id: channel)

    async def press(n, choice):
        view = channel.send.call_args_list[n].kwargs["view"]
        monkeypatch.setattr(view, "_check_auth", lambda _i: True)
        interaction = MagicMock()
        interaction.response.send_message = AsyncMock()
        interaction.response.edit_message = AsyncMock()
        await view._resolve(interaction, choice, MagicMock(), "label")

    return adapter, press


def _matrix(monkeypatch):
    from plugins.platforms.matrix.adapter import MatrixAdapter

    monkeypatch.setenv("MATRIX_ALLOWED_USERS", "@a:x")
    adapter = MatrixAdapter(
        PlatformConfig(enabled=True, token="t", extra={"homeserver": "https://matrix.example.org"})
    )
    adapter._client = SimpleNamespace()
    adapter._user_id = "@bot:x"
    adapter.send = AsyncMock(
        side_effect=[SendResult(success=True, message_id=f"$m{n}") for n in range(9)]
    )
    adapter._send_reaction = AsyncMock(return_value="$r")
    adapter._redact_bot_approval_reactions = AsyncMock()
    presses = iter(range(100))

    async def press(n, choice):
        key = {"once": "✅", "deny": "❌"}[choice]
        await adapter._on_reaction(SimpleNamespace(
            sender="@a:x", event_id=f"$p{next(presses)}", room_id="1",
            content={"m.relates_to": {"event_id": f"$m{n}", "key": key}},
        ))

    return adapter, press


def _qq(monkeypatch):
    from gateway.platforms.qqbot import QQAdapter
    from gateway.platforms.qqbot.keyboards import parse_interaction_event

    adapter = QQAdapter(PlatformConfig(enabled=True, extra={"app_id": "a", "client_secret": "b"}))
    adapter.send_with_keyboard = AsyncMock(return_value=SendResult(success=True))

    async def press(n, choice):
        keyboard = adapter.send_with_keyboard.call_args_list[n].args[2]
        data = [b.action.data for b in keyboard.content.rows[0].buttons]
        await adapter._default_interaction_dispatch(parse_interaction_event({
            "id": "i", "chat_type": 2, "user_openid": "u1",
            "data": {"resolved": {"button_data": data[-1 if choice == "deny" else 0]}},
        }))

    return adapter, press


def _whatsapp(monkeypatch):
    from tests.gateway.test_whatsapp_cloud import _make_adapter

    monkeypatch.setenv("WHATSAPP_ALLOW_ALL_USERS", "true")
    adapter = _make_adapter()
    adapter._http_client = MagicMock()
    adapter._post_interactive = AsyncMock(return_value=SendResult(success=True))
    adapter.send = AsyncMock()

    async def press(n, choice):
        buttons = adapter._post_interactive.call_args_list[n].args[1]["action"]["buttons"]
        await adapter._dispatch_interactive_reply(
            {"from": "1", "interactive": {"button_reply": buttons[choice == "deny"]["reply"]}}, {}
        )

    return adapter, press


def _relay(monkeypatch):
    from tests.gateway.relay.test_relay_interactive import _adapter, _event

    adapter, stub = _adapter()

    async def press(n, choice):
        prompts = [s for s in stub.sent if s["op"] == "prompt"]
        event = _event({"prompt_id": prompts[n]["prompt_id"], "option_id": choice}, text=f"/{choice}")
        assert await adapter._consume_prompt_response(event) or choice != "deny"

    return adapter, press


def _teams(monkeypatch):
    from tests.gateway.test_teams import TeamsAdapter, _make_config

    monkeypatch.setenv("TEAMS_ALLOW_ALL_USERS", "true")
    adapter = TeamsAdapter(_make_config(client_id="b", client_secret="s", tenant_id="t"))
    adapter._app = MagicMock()
    adapter._send_card = AsyncMock(return_value=MagicMock(id="m"))
    buttons = []
    module = sys.modules[TeamsAdapter.__module__]
    monkeypatch.setattr(module, "ExecuteAction", lambda **kw: buttons.append(kw["data"]))

    async def press(n, choice):
        name = "deny" if choice == "deny" else f"approve_{choice}"
        data = [b for b in buttons if b["jettstui_action"] == name][n]
        ctx = MagicMock()
        ctx.activity.value.action.data = data
        await adapter._on_card_action(ctx)

    return adapter, press


DRIVERS = [_telegram, _slack, _feishu, _discord, _matrix, _qq, _whatsapp, _relay, _teams]


def _wait_for(request_id):
    entry = approval._ApprovalEntry({"command": request_id, "request_id": request_id})
    approval._gateway_queues.setdefault(SESSION, []).append(entry)
    return entry


@pytest.mark.asyncio
@pytest.mark.parametrize("driver", DRIVERS, ids=lambda d: d.__name__.strip("_"))
async def test_button_answers_the_command_in_its_own_message(driver, monkeypatch):
    adapter, press = driver(monkeypatch)
    first, second = _wait_for("aaaaaaaaaaaa"), _wait_for("bbbbbbbbbbbb")
    for entry in (first, second):
        sent = await adapter.send_exec_approval(
            chat_id="1",
            command=entry.data["command"],
            session_key=approval.approval_target(SESSION, entry.data["request_id"]),
        )
        assert sent.success, sent.error

    await press(1, "deny")
    assert second.result == "deny"
    assert first.result is None

    # Pressing the answered one again must not reach the command still waiting.
    await press(1, "deny")
    await press(1, "once")
    assert first.result is None

    await press(0, "once")
    assert first.result in {"once", "approve"}
    assert not approval.has_blocking_approval(SESSION)


def test_target_names_one_request_and_plain_key_means_the_session():
    target = approval.approval_target(SESSION, "aaaaaaaaaaaa")
    assert approval.split_approval_target(target) == (SESSION, "aaaaaaaaaaaa")
    assert approval.split_approval_target(SESSION) == (SESSION, None)

    _wait_for("bbbbbbbbbbbb")
    assert not approval.has_blocking_approval(target)
    assert approval.has_blocking_approval(SESSION)
    assert approval.resolve_gateway_approval(target, "once") == 0
    assert approval.resolve_gateway_approval(SESSION, "once") == 1


@pytest.mark.asyncio
async def test_gateway_gives_every_prompt_its_own_target(monkeypatch, tmp_path):
    """Real gateway turn: two commands wait together, answered newest first."""
    import threading

    from gateway.session import SessionSource
    from tests.gateway.test_run_progress_topics import ProgressCaptureAdapter, _make_runner

    prompts, decisions = {}, {}

    class ButtonAdapter(ProgressCaptureAdapter):
        async def send_exec_approval(self, chat_id, command, session_key, **_kw):
            prompts[command] = session_key
            return SendResult(success=True)

    class TwoCommandAgent:
        def __init__(self, **_kw):
            self.tools = []

        def run_conversation(self, *_a, **_kw):
            key = approval.get_current_session_key()
            notify = approval._gateway_notify_cbs[key]

            def ask(command):
                decisions[command] = approval._await_gateway_decision(
                    key, notify, {"command": command, "description": "d"}
                )["choice"]

            threads = [threading.Thread(target=ask, args=(c,), daemon=True) for c in ("one", "two")]
            for thread in threads:
                thread.start()
            deadline = time.monotonic() + 20
            while len(prompts) < 2 and time.monotonic() < deadline:
                time.sleep(0.01)
            assert approval.resolve_gateway_approval(prompts["two"], "once") == 1
            assert approval.resolve_gateway_approval(prompts["one"], "deny") == 1
            for thread in threads:
                thread.join(20)
            return {"final_response": "done", "messages": [], "api_calls": 1}

    fake = types.ModuleType("run_agent")
    fake.AIAgent = TwoCommandAgent
    monkeypatch.setitem(sys.modules, "run_agent", fake)
    import gateway.run as gateway_run

    monkeypatch.setattr(gateway_run, "_jettstui_home", tmp_path)
    monkeypatch.setattr(gateway_run, "_resolve_runtime_agent_kwargs", lambda: {"api_key": "fake"})

    await _make_runner(ButtonAdapter())._run_agent(
        message="hi", context_prompt="", history=[], session_id="s1", session_key=SESSION,
        source=SessionSource(platform=Platform.TELEGRAM, chat_id="1", chat_type="dm"),
    )
    assert decisions == {"one": "deny", "two": "once"}
