"""Slash commands that must act on the live chat, not on the slash worker process."""

import threading
from types import SimpleNamespace

import pytest

from tui_gateway import server


@pytest.fixture()
def chat():
    session = {
        "session_key": "mine",
        "history": [],
        "history_lock": threading.Lock(),
        "history_version": 0,
        "running": False,
        "cols": 80,
        "agent": SimpleNamespace(model="m"),
    }
    server._sessions["sid"] = session
    yield session
    server._sessions.pop("sid", None)


@pytest.fixture()
def goal(monkeypatch):
    import jettstui.goals as goals

    class Manager:
        def __init__(self, **_):
            self.calls = calls

        def status_line(self):
            return "status"

        def has_goal(self):
            return True

        def render_contract(self):
            return "contract"

        def wait_on(self, pid, reason=""):
            calls.append(("wait", pid, reason))

        def stop_waiting(self):
            calls.append(("unwait",))
            return True

        def set(self, text, contract=None):
            calls.append(("set", text, contract))
            return SimpleNamespace(
                goal=text, max_turns=20, contract=contract, has_contract=lambda: contract is not None
            )

    calls = []
    monkeypatch.setattr(goals, "GoalManager", Manager)
    monkeypatch.setattr(goals, "draft_contract", lambda text: None)
    return calls


def dispatch(name, arg=""):
    return server._methods["command.dispatch"]("r", {"session_id": "sid", "name": name, "arg": arg})


def test_goal_subcommands_never_replace_the_goal(chat, goal):
    assert "contract" in dispatch("goal", "show")["result"]["output"]
    dispatch("goal", "wait 42 the build")
    dispatch("goal", "unwait")
    assert dispatch("goal", "wait")["error"]
    assert dispatch("goal", "draft")["error"]
    assert goal == [("wait", 42, "the build"), ("unwait",)]


def test_goal_text_that_starts_like_a_subcommand_is_still_a_goal(chat, goal):
    dispatch("goal", "wait for the build then deploy")
    dispatch("goal", "draft tidy the docs")
    assert [call[1] for call in goal] == ["wait for the build then deploy", "tidy the docs"]


def test_goal_reads_inline_contract_lines(chat, goal):
    dispatch("goal", "Move auth to JWT\nverify: the auth tests pass")
    _, text, contract = goal[0]
    assert text == "Move auth to JWT"
    assert "auth tests pass" in contract.render_block()


def test_stop_leaves_other_chats_alone(chat, monkeypatch):
    from tools import async_delegation
    from tools.process_registry import process_registry

    owners = {"p1": "mine", "p2": "other"}
    killed = []
    monkeypatch.setattr(
        process_registry,
        "list_sessions",
        lambda *a, **k: [{"session_id": p, "status": "running", "command": "x"} for p in owners],
    )
    monkeypatch.setattr(
        process_registry,
        "get",
        lambda pid: SimpleNamespace(session_key=owners[pid], output_buffer=""),
    )
    monkeypatch.setattr(process_registry, "kill_process", lambda pid, **k: killed.append(pid))
    monkeypatch.setattr(async_delegation, "interrupt_for_session", lambda **k: 0)

    assert "Stopped 1" in server._live_slash_command_output("sid", chat, "stop", "")
    assert killed == ["p1"]


@pytest.mark.parametrize("setting", [{"enabled": True, "max_snapshots": 5}, True])
def test_checkpoint_setting_reaches_the_agent(monkeypatch, setting):
    monkeypatch.delenv("JETTSTUI_TUI_CHECKPOINTS", raising=False)
    monkeypatch.setattr(server, "_load_cfg", lambda: {"checkpoints": setting})
    kwargs = server._checkpoint_agent_kwargs()
    assert kwargs["checkpoints_enabled"] is True
    assert kwargs["checkpoint_max_snapshots"] == (5 if isinstance(setting, dict) else 20)


def test_checkpoints_stay_off_by_default(monkeypatch):
    monkeypatch.delenv("JETTSTUI_TUI_CHECKPOINTS", raising=False)
    monkeypatch.setattr(server, "_load_cfg", dict)
    assert server._checkpoint_agent_kwargs()["checkpoints_enabled"] is False
