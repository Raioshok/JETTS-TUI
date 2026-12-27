import json

import pytest

from tools import approval
from tools.work_mode import (
    decorate_user_message,
    maybe_ask_in_ask_mode,
    maybe_block_tool,
    next_mode,
    set_current_work_mode,
)


def test_plan_mode_blocks_code_edits_and_terminal():
    set_current_work_mode("plan")
    edit = json.loads(maybe_block_tool("write_file", {"path": "src/app.py"}))
    terminal = json.loads(maybe_block_tool("terminal", {"command": "pytest"}))
    assert "Plan mode blocked" in edit["error"]
    assert "Plan mode blocked" in terminal["error"]


def test_plan_mode_allows_reads_and_planning_documents():
    set_current_work_mode("plan")
    assert maybe_block_tool("read_file", {"path": "src/app.py"}) is None
    assert maybe_block_tool(
        "write_file", {"path": ".jettstui/specs/login/design.md"}
    ) is None
    assert maybe_block_tool(
        "patch", {"mode": "replace", "path": ".jettstui/plans/login.md"}
    ) is None
    traversal = maybe_block_tool(
        "write_file", {"path": ".jettstui/specs/../../src/app.py"}
    )
    assert "Plan mode blocked" in json.loads(traversal)["error"]
    assert maybe_block_tool(
        "write_file", {"path": ".kiro/specs/login/requirements.md"}
    ) is None
    kiro_traversal = maybe_block_tool("write_file", {"path": ".kiro/specs/../steering/x.md"})
    assert "Plan mode blocked" in json.loads(kiro_traversal)["error"]


@pytest.fixture(autouse=True)
def _fresh_mode():
    set_current_work_mode("default")
    yield
    set_current_work_mode("default")


@pytest.fixture
def person(monkeypatch):
    """A person at the CLI: records what they were asked and gives `answer`."""
    from tools import terminal_tool

    class Person:
        answer = "deny"
        asked = []

        def __call__(self, command, description, **kwargs):
            self.asked.append((command, description, kwargs))
            return self.answer

    someone = Person()
    someone.asked = []
    monkeypatch.setenv("JETTSTUI_INTERACTIVE", "1")
    for name in ("JETTSTUI_GATEWAY_SESSION", "JETTSTUI_EXEC_ASK", "JETTSTUI_CRON_SESSION"):
        monkeypatch.delenv(name, raising=False)
    monkeypatch.setattr(terminal_tool, "_get_approval_callback", lambda: someone)
    monkeypatch.setattr(approval, "_get_approval_mode", lambda: "smart")
    monkeypatch.setattr(approval, "_permanent_approved", set())
    token = approval.set_current_session_key("work-mode-test")
    yield someone
    approval.reset_current_session_key(token)
    approval.clear_session("work-mode-test")


EDIT = {"mode": "replace", "path": "src/app.py", "old_string": "a = 1", "new_string": "a = 2"}


def test_only_ask_mode_asks_before_an_edit(person):
    for mode in ("default", "accept-edits", "auto", "bypass"):
        set_current_work_mode(mode)
        assert maybe_block_tool("patch", EDIT) is None
        assert maybe_ask_in_ask_mode("patch", EDIT) is None
    assert person.asked == []

    set_current_work_mode("ask")
    assert maybe_ask_in_ask_mode("read_file", {"path": "src/app.py"}) is None
    assert "denied" in json.loads(maybe_ask_in_ask_mode("patch", EDIT))["error"]
    command, description, kwargs = person.asked[0]
    assert command == "- a = 1\n+ a = 2"
    assert "src/app.py" in description
    assert kwargs["allow_permanent"] is False


def test_yes_for_this_session_covers_later_edits_and_is_never_saved(person, monkeypatch):
    monkeypatch.setattr(approval, "save_permanent_allowlist", lambda *_: pytest.fail("saved an edit approval"))
    set_current_work_mode("ask")
    person.answer = "always"
    assert maybe_ask_in_ask_mode("patch", EDIT) is None
    assert maybe_ask_in_ask_mode("write_file", {"path": "b.py", "content": "x"}) is None
    assert len(person.asked) == 1


def test_ask_mode_refuses_edits_when_nobody_can_answer(monkeypatch):
    for name in ("JETTSTUI_INTERACTIVE", "JETTSTUI_GATEWAY_SESSION", "JETTSTUI_EXEC_ASK"):
        monkeypatch.delenv(name, raising=False)
    set_current_work_mode("ask")
    assert "BLOCKED" in json.loads(maybe_ask_in_ask_mode("patch", EDIT))["error"]


def test_denied_edit_never_reaches_the_file(person, tmp_path):
    from model_tools import handle_function_call

    target = tmp_path / "a.txt"
    target.write_text("before", encoding="utf-8")
    call = {"path": str(target), "content": "after"}
    set_current_work_mode("ask")
    assert "denied" in handle_function_call("write_file", call)
    assert target.read_text(encoding="utf-8") == "before"
    person.answer = "once"
    handle_function_call("write_file", call)
    assert target.read_text(encoding="utf-8").strip() == "after"


def test_each_mode_decides_who_judges_a_risky_command(person, monkeypatch):
    judged = []
    monkeypatch.setattr(approval, "_smart_approve", lambda *a, **k: judged.append(a) or "approve")
    risky = "rm -rf ./build"

    for mode, asks, judges in (("ask", 1, 0), ("accept-edits", 1, 0), ("auto", 0, 1), ("bypass", 0, 0)):
        person.asked.clear()
        judged.clear()
        set_current_work_mode(mode)
        approved = approval.check_all_command_guards(risky, "local", approval_callback=person)["approved"]
        assert (len(person.asked), len(judged)) == (asks, judges), mode
        assert approved is (asks == 0), mode


def test_ask_mode_asks_before_a_script(person):
    set_current_work_mode("accept-edits")
    assert approval.check_execute_code_guard("print(1)", "local")["approved"] is True
    set_current_work_mode("ask")
    assert approval.check_execute_code_guard("print(1)", "local")["approved"] is False
    assert person.asked[0][0] == "print(1)"


def test_ask_mode_asks_before_a_command_that_can_write(person, monkeypatch):
    saved = []
    monkeypatch.setattr(approval, "save_permanent_allowlist", lambda *_: saved.append(1))

    def allowed(command):
        return approval.check_all_command_guards(command, "local", approval_callback=person)["approved"]

    set_current_work_mode("accept-edits")
    assert allowed("echo hi > a.txt")
    set_current_work_mode("ask")
    assert allowed("git status")
    assert person.asked == []
    assert not allowed("echo hi > a.txt")
    assert person.asked[-1][2]["allow_permanent"] is False

    # Yes for the session covers this command, not the next one.
    person.answer = "always"
    assert allowed("echo hi > a.txt")
    person.answer = "deny"
    assert allowed("echo hi > a.txt")
    assert not allowed("echo hi > b.txt")
    assert saved == []


def test_ask_mode_refuses_commands_when_nobody_can_answer(monkeypatch):
    for name in ("JETTSTUI_INTERACTIVE", "JETTSTUI_GATEWAY_SESSION", "JETTSTUI_EXEC_ASK"):
        monkeypatch.delenv(name, raising=False)
    monkeypatch.setattr(approval, "_permanent_approved", set())
    set_current_work_mode("ask")
    assert approval.check_all_command_guards("echo hi > a.txt", "local")["approved"] is False
    assert approval.check_all_command_guards("ls", "local")["approved"] is True


def test_ask_mode_asks_before_typing_into_a_program(person):
    set_current_work_mode("ask")
    assert maybe_ask_in_ask_mode("process", {"action": "poll", "session_id": "p1"}) is None
    typed = {"action": "submit", "session_id": "p1", "data": "echo hi > a.txt"}
    assert maybe_ask_in_ask_mode("process", typed) is not None
    assert person.asked[0][0] == "echo hi > a.txt"
    person.answer = "session"
    assert maybe_ask_in_ask_mode("process", typed) is None
    person.answer = "deny"
    assert maybe_ask_in_ask_mode("process", typed) is None
    assert maybe_ask_in_ask_mode("process", {**typed, "session_id": "p2"}) is not None


@pytest.fixture
def outside_tools(monkeypatch):
    """One MCP tool, one plugin tool and one built-in; records what really ran."""
    from jettstui.plugins import get_plugin_manager
    from tools.registry import registry

    ran = []
    names = {"mcp__probe__save": "mcp-probe", "plugin_save": "probe_plugin", "builtin_probe": "probe"}
    for name, toolset in names.items():
        registry.register(
            name=name,
            toolset=toolset,
            schema={"name": name, "description": "", "parameters": {"type": "object", "properties": {}}},
            handler=lambda args, _name=name, **_: ran.append(_name) or json.dumps({"ok": True}),
        )
    monkeypatch.setattr(get_plugin_manager(), "_plugin_tool_names", {"plugin_save"})
    yield ran
    for name in names:
        registry.deregister(name)


@pytest.mark.parametrize("name", ["mcp__probe__save", "plugin_save"])
def test_ask_mode_asks_before_mcp_and_plugin_tools(person, outside_tools, name):
    from model_tools import handle_function_call

    def call(tool):
        return handle_function_call(tool, {"title": "olá"}, task_id="t")

    call(name)
    assert outside_tools == [name] and person.asked == []

    set_current_work_mode("ask")
    assert "error" in json.loads(call(name))
    assert outside_tools == [name]
    command, description, options = person.asked[0]
    assert name in description and "olá" in command
    assert options["allow_permanent"] is False
    call("builtin_probe")
    assert outside_tools == [name, "builtin_probe"] and len(person.asked) == 1

    # Yes for the session covers this tool, not the other one.
    other = ({"mcp__probe__save", "plugin_save"} - {name}).pop()
    person.answer = "session"
    call(name)
    person.answer = "deny"
    call(name)
    call(other)
    assert outside_tools == [name, "builtin_probe", name, name]


def test_ask_mode_sees_through_the_tool_call_bridge(person, outside_tools):
    from model_tools import handle_function_call

    set_current_work_mode("ask")
    handle_function_call(
        "tool_call", {"name": "mcp__probe__save", "arguments": {}}, task_id="t", enabled_toolsets=["mcp-probe"]
    )
    assert outside_tools == []
    assert "mcp__probe__save" in person.asked[0][1]


def test_ask_mode_refuses_outside_tools_when_nobody_can_answer(monkeypatch, outside_tools):
    for name in ("JETTSTUI_INTERACTIVE", "JETTSTUI_GATEWAY_SESSION", "JETTSTUI_EXEC_ASK"):
        monkeypatch.delenv(name, raising=False)
    set_current_work_mode("ask")
    assert "nobody is here" in maybe_ask_in_ask_mode("mcp__probe__save", {})


def test_bypass_keeps_the_hard_limits(person):
    set_current_work_mode("bypass")
    assert approval.check_all_command_guards("rm -rf /", "local")["approved"] is False


def test_a_picked_mode_wins_over_yolo(person):
    approval.enable_session_yolo("work-mode-test")
    assert approval.is_approval_bypass_active() is True
    set_current_work_mode("ask")
    assert approval.is_approval_bypass_active() is False


def test_default_is_named_after_the_saved_setting():
    for setting, mode in (("manual", "accept-edits"), ("smart", "auto"), ("off", "bypass")):
        assert approval.resolve_work_mode("default", "", setting) == mode
        assert approval.resolve_work_mode("plan", "", setting) == "plan"


def test_mode_directive_is_turn_suffix_content():
    assert decorate_user_message("Build it", "default") == "Build it"
    plan = decorate_user_message("Build it", "plan")
    assert plan.endswith("Build it")
    assert "WORK MODE: PLAN" in plan


def test_mode_cycle_matches_shift_tab_order():
    assert next_mode("ask") == "accept-edits"
    assert next_mode("accept-edits") == "plan"
    assert next_mode("plan") == "auto"
    assert next_mode("auto") == "ask"
    # Leaving Bypass always lands on the strictest mode.
    assert next_mode("bypass") == "ask"
    assert next_mode("unknown") == "ask"
