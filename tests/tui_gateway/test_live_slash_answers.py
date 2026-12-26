"""Slash commands must answer for the live chat, not merely return something."""

import threading
import types

import pytest

from tui_gateway import server


@pytest.fixture
def chat(monkeypatch):
    monkeypatch.setattr(server, "_emit", lambda *a, **k: None)
    monkeypatch.setattr(server, "_session_info", lambda *a: {})
    steered = []
    agent = types.SimpleNamespace(
        steer=lambda text: steered.append(text) or True,
        ephemeral_system_prompt=None,
        provider="mock",
    )
    session = {
        "agent": agent,
        "session_key": "key",
        "history": [
            {"role": role, "content": f"m{i}"}
            for i in range(4)
            for role in ("user", "assistant")
        ],
        "history_lock": threading.Lock(),
        "history_version": 0,
        "running": False,
    }
    monkeypatch.setitem(server._sessions, "sid", session)
    return types.SimpleNamespace(session=session, agent=agent, steered=steered)


def _call(method, **params):
    response = server._methods[method]("1", {"session_id": "sid", **params})
    assert "error" not in response, response
    return response["result"]


@pytest.mark.parametrize("flags", ["--preview", "here 1 --dry-run", "--aggressive"])
def test_compress_report_flags_never_compress(chat, monkeypatch, flags):
    monkeypatch.setattr(
        server, "_compress_session_history", lambda *a, **k: pytest.fail("compressed the chat")
    )
    rpc = _call("session.compress", focus_topic=flags)
    typed = _call("command.dispatch", name="compress", arg=flags)
    mirrored = server._mirror_slash_side_effects("sid", chat.session, f"/compress {flags}")

    assert rpc["summary"]["noop"] and rpc["removed"] == 0 and "messages" not in rpc
    assert typed["output"] == mirrored
    assert mirrored.startswith(rpc["summary"]["headline"])
    assert len(chat.session["history"]) == 8


def test_steer_on_an_idle_chat_is_sent_instead_of_parked(chat):
    assert _call("command.dispatch", name="steer", arg="hi") == {"type": "send", "message": "hi"}
    assert chat.steered == []

    chat.session["running"] = True
    assert _call("command.dispatch", name="steer", arg="hi")["type"] == "exec"
    assert chat.steered == ["hi"]


def test_listed_personality_reaches_the_live_chat(chat, monkeypatch):
    monkeypatch.setattr("jettstui.config.load_config", lambda: {"agent": {}})
    assert server._mirror_slash_side_effects("sid", chat.session, "/personality pirate") == ""
    assert "pirate" in chat.agent.ephemeral_system_prompt


def test_own_personalities_replace_the_built_in_ones(monkeypatch):
    monkeypatch.setattr(
        "jettstui.config.load_config", lambda: {"agent": {"personalities": {"mine": "x"}}}
    )
    assert server._available_personalities() == {"mine": "x"}


@pytest.mark.parametrize("arg", ["update", "--update", "--refresh"])
def test_model_maintenance_does_not_switch_the_chat(chat, monkeypatch, arg):
    monkeypatch.setattr(server, "_apply_model_switch", lambda *a, **k: pytest.fail("switched"))
    assert server._mirror_slash_side_effects("sid", chat.session, f"/model {arg}") == ""


def test_checkpoint_number_without_checkpoints():
    manager = types.SimpleNamespace(list_checkpoints=lambda cwd: [])
    with pytest.raises(ValueError, match="no checkpoints"):
        server._resolve_checkpoint_hash(manager, ".", "1")


def test_session_diff_reads_the_live_chats_checkpoints(chat, monkeypatch):
    monkeypatch.setattr(server, "_session_cwd", lambda _s: ".")
    manager = types.SimpleNamespace(
        enabled=True, session_diff=lambda cwd: {"success": True, "stat": "a | 1", "diff": "+x"}
    )
    chat.agent._checkpoint_mgr = manager
    show = lambda arg: server._live_slash_command_output("sid", chat.session, "diff", arg)
    assert show("session") == "a | 1\n\n+x"
    assert show("session --stat") == "a | 1"
    manager.enabled = False
    assert "checkpoints are off" in show("session")
    assert show("staged") is None


def test_moa_waits_for_a_new_chats_agent_and_switches_for_one_turn_only(chat, monkeypatch):
    agent = chat.agent
    chat.session.update(agent=None, agent_ready=threading.Event())

    def build(_sid, session):
        session["agent"] = agent
        session["agent_ready"].set()

    switches = []
    monkeypatch.setattr(server, "_start_agent_build", build)
    monkeypatch.setattr(
        server, "_apply_model_switch", lambda sid, session, raw, **kw: switches.append(raw)
    )
    assert _call("command.dispatch", name="moa", arg="hi")["type"] == "send"
    assert len(switches) == 1 and "--provider moa" in switches[0] and "--once" in switches[0]
    assert "model_override" not in chat.session


def test_review_outside_a_repository_is_one_readable_line(tmp_path, monkeypatch):
    monkeypatch.setenv("GIT_CEILING_DIRECTORIES", str(tmp_path.parent))
    from jettstui.session_checks import REVIEW_USAGE, review_output

    assert review_output("", str(tmp_path)) == "Not a git repository."
    # git would treat this as an option and overwrite the file
    victim = tmp_path / "keep.txt"
    victim.write_text("keep", encoding="utf-8")
    assert review_output(f"commit --output={victim}", str(tmp_path)) == REVIEW_USAGE
    assert victim.read_text(encoding="utf-8") == "keep"
