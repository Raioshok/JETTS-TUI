"""Jetts Bots: named teammates inside one profile (agent/bots.py + its callers)."""

from __future__ import annotations

import argparse
from types import SimpleNamespace
from unittest.mock import patch

import pytest

from agent import bots
from jettstui_constants import get_jettstui_home


def test_create_list_update_and_remove_archives_memory():
    bot = bots.create_bot("Sales Outbound", "Draft outreach; never send without OK.")
    assert bot["id"] == "sales-outbound"
    (bots.bots_dir() / "sales-outbound" / "MEMORY.md").write_text("Acme signs annual\n", encoding="utf-8")

    assert [b["id"] for b in bots.list_bots()] == ["sales-outbound"]
    assert bots.update_bot("sales-outbound", session_id="s1")["session_id"] == "s1"

    archived = bots.remove_bot("sales-outbound")
    assert bots.list_bots() == []
    assert (archived / "MEMORY.md").read_text(encoding="utf-8") == "Acme signs annual\n"


@pytest.mark.parametrize("name,role", [("", "x"), ("!!!", "x"), ("ok", ""), ("ok", "x" * 2001)])
def test_invalid_bots_are_rejected(name, role):
    with pytest.raises(ValueError):
        bots.create_bot(name, role)


def test_duplicate_and_path_traversal_ids_are_rejected():
    bots.create_bot("Scout", "Find talent")
    with pytest.raises(ValueError):
        bots.create_bot("scout", "again")
    for bad in ("../x", "a/b", "..", ""):
        with pytest.raises(ValueError):
            bots.get_bot(bad)


def test_apply_bot_sets_role_and_splits_memory_but_shares_the_user():
    from tools.memory_tool import MemoryStore

    bots.create_bot("Scout", "Find talent")
    shared = MemoryStore()
    shared.load_from_disk()
    shared.add("user", "Prefers short emails")
    shared.add("memory", "Profile-wide note")
    agent = SimpleNamespace(ephemeral_system_prompt="Base persona", _memory_store=shared)

    bots.apply_bot(agent, "scout")

    assert agent.ephemeral_system_prompt.startswith("Base persona\n\n")
    assert "Your job: Find talent" in agent.ephemeral_system_prompt
    store = agent._memory_store
    assert store.user_entries == ["Prefers short emails"]
    assert store.memory_entries == []
    store.add("memory", "Dana approves offers")
    assert (bots.bots_dir() / "scout" / "MEMORY.md").exists()
    assert "Dana approves offers" not in (get_jettstui_home() / "memories" / "MEMORY.md").read_text(encoding="utf-8")


def test_bot_for_session_follows_compression_and_branch_parents():
    bots.create_bot("Scout", "Find talent")
    bots.update_bot("scout", session_id="root")
    parents = {"tip": {"parent_session_id": "mid"}, "mid": {"parent_session_id": "root"}}
    db = SimpleNamespace(get_session=lambda sid: parents.get(sid))

    assert bots.bot_for_session("tip", db) == "scout"
    assert bots.bot_for_session("unrelated", db) is None


class TestGatewayBinding:
    def _apply(self, sid_bot, session_id, db):
        from tui_gateway import server

        agent = SimpleNamespace(ephemeral_system_prompt=None, _memory_store=None)
        with patch.dict(server._sessions, {"sid": {"bot": sid_bot}}, clear=False):
            server._apply_session_bot(agent, "sid", session_id, db)
        return agent

    def test_new_chat_with_a_bot_becomes_its_thread(self):
        bots.create_bot("Scout", "Find talent")
        db = SimpleNamespace(get_session=lambda sid: None)
        agent = self._apply("scout", "new-session", db)
        assert agent.jetts_bot == "scout"
        assert bots.get_bot("scout")["session_id"] == "new-session"

    def test_resume_and_branch_reuse_the_bot_without_stealing_its_thread(self):
        bots.create_bot("Scout", "Find talent")
        bots.update_bot("scout", session_id="thread")
        db = SimpleNamespace(get_session=lambda sid: {"parent_session_id": "thread"} if sid == "branch" else None)
        agent = self._apply(None, "branch", db)
        assert agent.jetts_bot == "scout"
        assert bots.get_bot("scout")["session_id"] == "thread"

    def test_removed_bot_leaves_a_normal_session(self):
        db = SimpleNamespace(get_session=lambda sid: None)
        agent = self._apply("ghost", "s", db)
        assert not hasattr(agent, "jetts_bot")


class TestRoutines:
    def test_cron_job_carries_its_bot_and_rejects_unknown_bots(self):
        from cron.jobs import create_job

        bots.create_bot("Weekly Reporting", "Summarize the week")
        assert create_job("Summarize commits", "0 9 * * 5", bot="weekly-reporting")["bot"] == "weekly-reporting"
        with pytest.raises(ValueError):
            create_job("x", "0 9 * * 5", bot="ghost")

    def test_routine_scheduled_from_a_bot_thread_is_tagged_with_that_bot(self):
        import json

        from tools.cronjob_tools import cronjob

        bots.create_bot("Weekly Reporting", "Summarize the week")
        bots.update_bot("weekly-reporting", session_id="thread")
        with patch("agent.bots.bot_for_session", return_value="weekly-reporting") as lookup:
            res = json.loads(cronjob(action="create", prompt="Summarize", schedule="0 9 * * 5", session_id="thread"))
        lookup.assert_called_once_with("thread")
        assert res["job"]["bot"] == "weekly-reporting"


def test_cli_create_list_remove(capsys):
    from jettstui.bots_cmd import bots_command

    def run(**kw):
        return bots_command(argparse.Namespace(**kw))

    assert run(bot_action="create", name="Scout", role="Find talent", model=None, provider=None, accounts=None) == 0
    assert run(bot_action="list", json=False) == 0
    assert "scout" in capsys.readouterr().out
    assert run(bot_action="remove", bot="scout") == 0
    assert run(bot_action="remove", bot="scout") == 1


class TestBackgroundTasks:
    def _rpc(self, overrides):
        from tui_gateway import server

        return patch.dict(server._methods, overrides)

    def test_task_starts_a_thread_when_the_bot_has_none_and_submits_it(self):
        from tui_gateway import server

        bots.create_bot("Scout", "Find talent")
        calls = []

        def create(rid, params):
            calls.append(("create", params.get("bot")))
            return {"result": {"session_id": "live1", "stored_session_id": "stored1"}}

        def submit(rid, params):
            calls.append(("submit", params["session_id"], params["text"]))
            assert params.get("echo") is True  # no client drew the task, so the backend echoes it
            return {"result": {"status": "streaming"}}

        with self._rpc({"session.create": create, "prompt.submit": submit}):
            res = server._methods["bots.assign"]("r", {"id": "scout", "task": "Find 3 Rust devs"})
        assert res["result"] == {"session_id": "live1", "stored_session_id": "stored1"}
        assert calls == [("create", "scout"), ("submit", "live1", "Find 3 Rust devs")]

    def test_task_resumes_the_existing_thread_and_falls_back_when_it_is_gone(self):
        from tui_gateway import server

        bots.create_bot("Scout", "Find talent")
        bots.update_bot("scout", session_id="thread")
        seen = []
        resume = lambda rid, p: seen.append(("resume", p["session_id"])) or {"error": {"code": 4007}}
        create = lambda rid, p: seen.append(("create", p["bot"])) or {"result": {"session_id": "live2"}}
        submit = lambda rid, p: {"result": {}}
        with self._rpc({"session.resume": resume, "session.create": create, "prompt.submit": submit}):
            res = server._methods["bots.assign"]("r", {"id": "scout", "task": "go"})
        assert seen == [("resume", "thread"), ("create", "scout")]
        assert res["result"]["session_id"] == "live2"

    def test_empty_task_and_unknown_bot_are_rejected(self):
        from tui_gateway import server

        assert "error" in server._methods["bots.assign"]("r", {"id": "ghost", "task": "x"})
        bots.create_bot("Scout", "Find talent")
        assert "error" in server._methods["bots.assign"]("r", {"id": "scout", "task": "  "})

    def test_status_reports_working_and_waiting_on_approval(self):
        from tui_gateway import server

        bots.create_bot("Scout", "Find talent")
        live = {"a": {"bot": "scout", "running": True, "session_key": "k1"}}
        with patch.dict(server._sessions, live):
            assert server._bot_status("scout") == "working"
            with patch("tools.approval.has_blocking_approval", side_effect=lambda key: key == "k1"):
                assert server._bot_status("scout") == "needs_you"
        assert server._bot_status("scout") == "idle"

    def test_task_for_a_bot_already_open_queues_on_that_thread(self):
        from tui_gateway import server

        bots.create_bot("Scout", "Find talent")
        submitted = []
        submit = lambda rid, p: submitted.append(p) or {"result": {}}
        create = lambda rid, p: pytest.fail("must not open a second thread")
        with self._rpc({"prompt.submit": submit, "session.create": create}), \
             patch.dict(server._sessions, {"live9": {"bot": "scout"}}):
            res = server._methods["bots.assign"]("r", {"id": "scout", "task": "next"})
        assert res["result"]["session_id"] == "live9"
        assert submitted == [{"session_id": "live9", "text": "next", "queued": True, "echo": True}]


class TestBotComputer:
    @pytest.fixture(autouse=True)
    def _bot_with_computer(self):
        from tools.computer_use import tool as cu

        bots.create_bot("Scout", "Find talent")
        bots.update_bot("scout", session_id="bot-thread")
        bots.set_bot_computer("Lab-VM")
        cu.reset_backend_for_tests()
        cu.set_approval_callback(lambda *a: "approve_once")
        yield
        cu.set_approval_callback(None)
        cu.reset_backend_for_tests()

    def _call(self, args, session_id):
        from tools.computer_use import tool as cu

        db = SimpleNamespace(get_session=lambda sid: None)
        with patch("jettstui_state.SessionDB", return_value=db), \
             patch("tools.computer_use.vm_manager.VMManager.handle_action", return_value='{"ok": true}') as vm, \
             patch.dict("os.environ", {"JETTSTUI_COMPUTER_USE_BACKEND": "noop"}):
            out = cu.handle_computer_use(dict(args), session_id=session_id)
        return out, vm

    def test_bot_desktop_actions_go_to_the_bots_computer(self):
        _, vm = self._call({"action": "click", "coordinate": [1, 2]}, "bot-thread")
        assert vm.call_args.args[1]["target"] == "Lab-VM"

    def test_bot_cannot_reach_the_users_desktop(self):
        import json

        out, vm = self._call({"action": "type", "text": "x", "target": "host"}, "bot-thread")
        assert "off-limits" in json.loads(out)["error"]
        vm.assert_not_called()

    def test_ordinary_chats_are_unaffected(self):
        _, vm = self._call({"action": "click", "coordinate": [1, 2]}, "someone-else")
        vm.assert_not_called()

    def test_prompt_names_the_computer_only_when_computer_use_is_available(self):
        with_tool = SimpleNamespace(ephemeral_system_prompt=None, _memory_store=None, valid_tool_names={"computer_use"})
        without = SimpleNamespace(ephemeral_system_prompt=None, _memory_store=None, valid_tool_names=set())
        bots.apply_bot(with_tool, "scout")
        bots.apply_bot(without, "scout")
        assert "'Lab-VM'" in with_tool.ephemeral_system_prompt
        assert "Lab-VM" not in without.ephemeral_system_prompt

    def test_open_computer_opens_the_configured_vm_console(self):
        from tui_gateway import server

        with patch("tools.computer_use.vm_manager.VMManager.open_console",
                   return_value={"ok": True, "message": "opened"}) as open_console:
            res = server._methods["bots.open_computer"]("r", {})
        open_console.assert_called_once_with("Lab-VM")
        assert res["result"]["ok"] is True
        bots.set_bot_computer(None)
        assert "error" in server._methods["bots.open_computer"]("r", {})


def test_hyperv_console_launches_vmconnect_for_that_vm():
    from tools.computer_use.vm_manager import HyperVProvider

    with patch("os.path.exists", return_value=True), patch("subprocess.Popen") as popen:
        assert HyperVProvider().open_console("Lab VM")["ok"] is True
    argv = popen.call_args.args[0]
    assert argv[0].lower().endswith("vmconnect.exe") and argv[1:] == ["localhost", "Lab VM"]


class TestBotHandoff:
    def test_bot_param_appears_only_when_bots_exist_and_never_mutates_the_static_schema(self):
        from tools.delegate_tool import DELEGATE_TASK_SCHEMA, _build_dynamic_schema_overrides

        assert "bot" not in _build_dynamic_schema_overrides()["parameters"]["properties"]
        bots.create_bot("Research", "Dig up facts with sources")
        props = _build_dynamic_schema_overrides()["parameters"]["properties"]
        assert props["bot"]["enum"] == ["research"]
        assert props["tasks"]["items"]["properties"]["bot"]["enum"] == ["research"]
        assert "Dig up facts" in props["bot"]["description"]
        assert "bot" not in DELEGATE_TASK_SCHEMA["parameters"]["properties"]["tasks"]["items"]["properties"]

    def test_unknown_bot_is_refused_before_anything_spawns(self):
        import json

        from tests.tools.test_delegate import _make_mock_parent
        from tools.delegate_tool import delegate_task

        with patch("tools.delegate_tool._build_child_preserving_parent_tools") as build:
            out = json.loads(delegate_task(goal="x", bot="ghost", parent_agent=_make_mock_parent()))
        assert "ghost" in out["error"]
        build.assert_not_called()

    def test_child_takes_the_bots_role_label_and_computer(self):
        from tests.tools.test_delegate import _make_mock_parent
        from tools.delegate_tool import _build_child_agent

        bots.create_bot("Research", "Dig up facts with sources")
        bots.set_bot_computer("Lab-VM")
        built = SimpleNamespace(ephemeral_system_prompt="Child brief", _memory_store=None,
                                session_id="child-1", valid_tool_names={"computer_use"})
        with patch("run_agent.AIAgent", return_value=built):
            child = _build_child_agent(task_index=0, goal="Find 3 sources", context=None, toolsets=None,
                                       model=None, max_iterations=5, task_count=1,
                                       parent_agent=_make_mock_parent(), bot="research")
        assert child.jetts_bot == "research"
        assert child.ephemeral_system_prompt.startswith("Child brief\n\n")
        assert "Your job: Dig up facts with sources" in child.ephemeral_system_prompt
        assert child._display_goal == "Research: Find 3 sources"
        # Delegated from an ordinary chat, the child still works on the Bots' computer.
        from tools.computer_use.tool import _bot_computer_for

        assert _bot_computer_for("child-1") == "Lab-VM"

    def test_new_bots_reach_delegate_task_without_a_restart(self):
        from model_tools import get_tool_definitions

        def bot_enum():
            tools = get_tool_definitions(enabled_toolsets=["delegation"], quiet_mode=True)
            props = next(t["function"] for t in tools if t["function"]["name"] == "delegate_task")["parameters"]["properties"]
            return props.get("bot", {}).get("enum")

        assert bot_enum() is None
        bots.create_bot("Research", "Dig up facts")
        assert bot_enum() == ["research"]
        bots.remove_bot("research")
        assert bot_enum() is None


def test_queued_echo_survives_only_if_every_merged_message_was_echoed():
    from tui_gateway.server import _enqueue_prompt

    session = {}
    _enqueue_prompt(session, "task one", None, echo=True)
    _enqueue_prompt(session, "task two", None, echo=True)
    assert session["queued_prompt"]["echo"] is True
    assert session["queued_prompt"]["text"].split() == ["task", "one", "task", "two"]
    _enqueue_prompt(session, "typed by the user", None)
    assert session["queued_prompt"]["echo"] is False  # the client already drew part of it


def test_session_info_names_the_bot_for_the_composer():
    from tui_gateway.server import _bot_name_for

    bots.create_bot("Research", "Dig up facts")
    assert _bot_name_for(SimpleNamespace(jetts_bot="research")) == "Research"
    assert _bot_name_for(SimpleNamespace()) == ""
    assert _bot_name_for(SimpleNamespace(jetts_bot="gone")) == ""


def test_bot_usage_sums_the_thread_lineage_and_this_week_only():
    import time as _time

    from jettstui_state import SessionDB

    db = SessionDB()
    now = _time.time()
    rows = [  # id, parent, started_at, actual, estimated, tokens in, out
        ("thread", None, now - 10 * 86400, 0.0, 1.00, 100, 50),   # old: total only
        ("cont", "thread", now - 3600, 0.25, 9.99, 10, 5),        # actual wins over estimate
        ("branch", "cont", now - 60, 0.0, 0.05, 1, 1),
        ("other", None, now, 5.0, 5.0, 999, 999),                 # not this bot's
    ]
    with db._lock:
        for sid, parent, started, actual, est, tin, tout in rows:
            db._conn.execute(
                "INSERT INTO sessions (id, source, started_at, parent_session_id, actual_cost_usd,"
                " estimated_cost_usd, input_tokens, output_tokens) VALUES (?,?,?,?,?,?,?,?)",
                (sid, "desktop", started, parent, actual, est, tin, tout),
            )
        db._conn.commit()
    bots.create_bot("Research", "Dig up facts")
    assert bots.bot_usage("research", db) == {"cost_usd": 0.0, "cost_usd_week": 0.0, "tokens": 0}
    bots.update_bot("research", session_id="thread")
    usage = bots.bot_usage("research", db)
    assert usage["cost_usd"] == pytest.approx(1.30)
    assert usage["cost_usd_week"] == pytest.approx(0.30)
    assert usage["tokens"] == 167


def test_memoryless_runs_still_read_the_bots_notes_without_writing_them():
    from tools.memory_tool import MemoryStore

    bots.create_bot("Research", "Dig up facts")
    notes = MemoryStore(memory_dir=bots.bots_dir() / "research")
    notes.load_from_disk()
    notes.add("memory", "Dana approves offers")
    child = SimpleNamespace(ephemeral_system_prompt="Brief", _memory_store=None, valid_tool_names=set())
    bots.apply_bot(child, "research")
    assert "Dana approves offers" in child.ephemeral_system_prompt
    assert child._memory_store is None  # still no memory tool or writes
    empty = SimpleNamespace(ephemeral_system_prompt="Brief", _memory_store=None, valid_tool_names=set())
    bots.create_bot("Quiet", "Say little")
    bots.apply_bot(empty, "quiet")
    assert "notes from past work" not in empty.ephemeral_system_prompt


class TestBotLimits:
    @pytest.fixture(autouse=True)
    def _clean_maps(self):
        bots._session_bots.clear()
        bots._not_bot_sessions.clear()
        yield
        bots._session_bots.clear()
        bots._not_bot_sessions.clear()

    def _agent(self, sid="s1"):
        names = ["web_search", "terminal", "memory", "send_message"]
        return SimpleNamespace(ephemeral_system_prompt=None, _memory_store=None, session_id=sid,
                               tools=[{"function": {"name": n}} for n in names], valid_tool_names=set(names))

    def test_allowlist_hides_other_tools_but_keeps_memory(self):
        bots.create_bot("Research", "Dig up facts")
        bots.update_bot("research", tools="web_search", ask_before=["send_message"])
        agent = self._agent()
        bots.apply_bot(agent, "research")
        assert agent.valid_tool_names == {"web_search", "memory"}

    def test_dispatch_gate_blocks_and_asks_for_that_bot_only(self):
        from jettstui.plugins import resolve_pre_tool_block

        bots.create_bot("Research", "Dig up facts")
        bots.update_bot("research", tools="web_search, send_message", ask_before="send_message")
        bots.apply_bot(self._agent("bot-s"), "research")
        assert "isn't allowed to use terminal" in resolve_pre_tool_block("terminal", {}, session_id="bot-s")
        assert resolve_pre_tool_block("web_search", {}, session_id="bot-s") is None
        with patch("tools.approval.request_tool_approval", return_value={"approved": False, "message": "BLOCKED: no"}) as gate:
            assert resolve_pre_tool_block("send_message", {}, session_id="bot-s") == "BLOCKED: no"
        assert "needs your OK" in gate.call_args.args[1]
        with patch("tools.approval.request_tool_approval", return_value={"approved": True}):
            assert resolve_pre_tool_block("send_message", {}, session_id="bot-s") is None
        assert resolve_pre_tool_block("terminal", {}, session_id="someone-else") is None

    def test_continuation_resolves_once_and_non_bots_are_remembered(self):
        bots.create_bot("Research", "Dig up facts")
        bots.update_bot("research", tools="web_search")
        bots.apply_bot(self._agent("root"), "research")
        with patch("agent.bots.bot_for_session", side_effect=lambda s, db=None: "research" if s == "cont" else None) as walk:
            assert bots.tool_policy("cont", "terminal")[0] == "block"
            assert bots.tool_policy("cont", "terminal")[0] == "block"
            assert bots.tool_policy("plain", "terminal") is None
            assert bots.tool_policy("plain", "terminal") is None
        assert walk.call_count == 2  # once per unknown session, then cached

    def test_tool_names_are_validated(self):
        bots.create_bot("Research", "Dig up facts")
        with pytest.raises(ValueError):
            bots.update_bot("research", tools="web_search; rm -rf /")
        assert bots.update_bot("research", tools="")["tools"] is None


def test_notes_round_trip_and_refuse_a_stale_edit():
    bots.create_bot("Scout", "Find talent")
    saved = bots.save_bot_notes("scout", ["Dana approves", " ", "Dana approves", "Weekly report"], [])
    assert saved["notes"] == ["Dana approves", "Weekly report"]

    # The Bot learned something while the user was editing.
    with pytest.raises(ValueError, match="meantime"):
        bots.save_bot_notes("scout", ["Only mine"], ["Dana approves"])
    with pytest.raises(ValueError, match="longer"):
        bots.save_bot_notes("scout", ["x" * (saved["limit"] + 1)], saved["notes"])
    assert bots.bot_notes("scout")["notes"] == ["Dana approves", "Weekly report"]


def test_replies_come_from_the_thread_newest_first():
    from jettstui_state import SessionDB

    db = SessionDB()
    for sid, parent in (("root", None), ("tip", "root"), ("other", None)):
        db.create_session(sid, source="desktop", parent_session_id=parent)
    db.append_message("root", "assistant", "First report")
    db.append_message("tip", "user", "thanks")
    db.append_message("tip", "assistant", "Second report")
    db.append_message("other", "assistant", "Not mine")
    bots.create_bot("Scout", "Find talent")
    assert bots.bot_replies("scout", db=db) == []
    bots.update_bot("scout", session_id="root")

    assert [r["text"] for r in bots.bot_replies("scout", db=db)] == ["Second report", "First report"]


def test_stop_interrupts_only_that_bots_running_turns():
    from tui_gateway import server

    live = {
        "a": {"bot": "scout", "running": True},
        "b": {"bot": "scout", "running": False},
        "c": {"bot": "other", "running": True},
    }
    seen = []
    interrupt = lambda rid, params: seen.append(params["session_id"]) or {"result": {}}  # noqa: E731
    with patch.dict(server._sessions, live, clear=True), patch.dict(
        server._methods, {"session.interrupt": interrupt}
    ):
        assert server._methods["bots.stop"]("r", {"id": "scout"})["result"] == {"stopped": 1}
    assert seen == ["a"]
