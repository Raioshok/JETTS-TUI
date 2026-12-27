"""Session-scoped work modes: Ask, Accept edits, Plan, Auto and Bypass.

The mode is carried in a ContextVar so parallel sessions do not leak policy
into each other.  It is intentionally not a model tool and does not alter the
system prompt; a short directive is appended to each new user turn instead.

``default`` means "nothing picked for this chat": the saved ``approvals.mode``
and ``/yolo`` decide. ``tools.approval.resolve_work_mode`` names the mode that
amounts to. Hardline blocks and user deny rules apply in every mode.
"""

from __future__ import annotations

import contextvars
import json
from pathlib import PurePath
from typing import Any, Dict, Optional


DEFAULT = "default"
ASK = "ask"
ACCEPT_EDITS = "accept-edits"
PLAN = "plan"
AUTO = "auto"
BYPASS = "bypass"
# Shift+Tab order. Bypass is left out so nobody lands on it by accident.
MODE_CYCLE = (ASK, ACCEPT_EDITS, PLAN, AUTO)
MODE_DETAILS = {
    ASK: "asks before anything that can change files",
    ACCEPT_EDITS: "edits files freely, asks before risky commands",
    PLAN: "read-only except .jettstui/plans and spec folders",
    AUTO: "edits files freely, a safety check reviews risky commands",
    BYPASS: "never asks; only blocked commands and your deny rules stop it",
    DEFAULT: "follows your saved approval setting",
}
VALID_MODES = tuple(MODE_DETAILS)
MODE_USAGE = "|".join(VALID_MODES)
# The approval behaviour each picked mode forces for its chat.
APPROVALS_BY_MODE = {ASK: "manual", ACCEPT_EDITS: "manual", AUTO: "smart", BYPASS: "off"}
EDIT_APPROVAL_KEY = "file_edit"
TOOL_APPROVAL_PREFIX = "outside_tool:"

_mode: contextvars.ContextVar[str] = contextvars.ContextVar(
    "jettstui_work_mode", default=DEFAULT
)

_PLAN_READ_TOOLS = frozenset({
    "read_file", "search_files", "web_search", "web_extract",
    "skills_list", "skill_view", "browser_snapshot",
    "browser_get_content", "browser_get_url", "tool_search", "tool_describe",
})


def normalize_mode(value: str) -> Optional[str]:
    aliases = {
        "normal": DEFAULT,
        "default": DEFAULT,
        "ask": ASK,
        "auto": AUTO,
        "bypass": BYPASS,
        "bypass-permissions": BYPASS,
        "bypasspermissions": BYPASS,
        "plan": PLAN,
        "planning": PLAN,
        "accept": ACCEPT_EDITS,
        "accept-edits": ACCEPT_EDITS,
        "acceptedits": ACCEPT_EDITS,
        "edit": ACCEPT_EDITS,
    }
    return aliases.get(str(value or "").strip().lower())


def set_current_work_mode(value: str):
    return _mode.set(normalize_mode(value) or DEFAULT)


def get_current_work_mode() -> str:
    return _mode.get()


def next_mode(value: str) -> str:
    """Return the mode after *value*; anything outside the cycle goes to Ask."""
    current = normalize_mode(value)
    if current not in MODE_CYCLE:
        return ASK
    return MODE_CYCLE[(MODE_CYCLE.index(current) + 1) % len(MODE_CYCLE)]


def turn_directive(mode: str) -> str:
    mode = normalize_mode(mode) or DEFAULT
    if mode == PLAN:
        return (
            "[WORK MODE: PLAN]\n"
            "Inspect and reason, but do not implement or mutate project files. "
            "You may write only planning artifacts under .jettstui/plans/, "
            ".jettstui/specs/ or .kiro/specs/. Finish with a plan/spec or a concise question."
        )
    if mode == ACCEPT_EDITS:
        return (
            "[WORK MODE: ACCEPT EDITS]\n"
            "The user authorizes workspace file edits needed for this request. "
            "Proceed without asking before each edit. Existing dangerous-command "
            "and external-action approvals still apply."
        )
    return ""


def decorate_user_message(message: Any, mode: str) -> Any:
    directive = turn_directive(mode)
    if not directive or not isinstance(message, str):
        return message
    return f"{directive}\n\n{message}"


def _planning_path(path_value: Any) -> bool:
    if not isinstance(path_value, str) or not path_value.strip():
        return False
    normalized = path_value.strip().replace("\\", "/")
    while normalized.startswith("./"):
        normalized = normalized[2:]
    # Absolute paths are allowed only when their normalized components contain
    # the workspace-local planning directory marker.
    parts = tuple(part.lower() for part in PurePath(normalized).parts)
    if ".." in parts:
        return False
    for marker in ((".jettstui", "plans"), (".jettstui", "specs"), (".kiro", "specs")):
        if any(parts[index:index + 2] == marker for index in range(len(parts) - 1)):
            return True
    return False


def maybe_block_tool(tool_name: str, arguments: Dict[str, Any]) -> Optional[str]:
    """Return a JSON error when Plan mode forbids a tool call."""
    if get_current_work_mode() != PLAN:
        return None
    if tool_name in _PLAN_READ_TOOLS:
        return None
    if tool_name == "write_file" and _planning_path(arguments.get("path")):
        return None
    if (
        tool_name == "patch"
        and arguments.get("mode", "replace") == "replace"
        and _planning_path(arguments.get("path"))
    ):
        return None
    return json.dumps({
        "error": (
            f"Plan mode blocked '{tool_name}'. Only read/research tools and "
            "writes under .jettstui/plans/, .jettstui/specs/ or .kiro/specs/ are allowed. "
            "Switch with /mode accept-edits when the plan is approved."
        )
    }, ensure_ascii=False)


def _edit_preview(tool_name: str, arguments: Dict[str, Any]) -> str:
    """The change as the person should review it, built from the call itself."""
    if tool_name == "write_file":
        return str(arguments.get("content") or "")
    if arguments.get("mode", "replace") != "replace":
        return str(arguments.get("patch") or "")
    removed = str(arguments.get("old_string") or "").splitlines()
    added = str(arguments.get("new_string") or "").splitlines()
    return "\n".join([f"- {line}" for line in removed] + [f"+ {line}" for line in added])


def _outside_tool(tool_name: str) -> Optional[str]:
    """Name an MCP or plugin tool for the question, or None for a built-in one."""
    from jettstui.plugins import get_plugin_manager
    from tools.registry import registry

    entry = registry.get_entry(tool_name)
    if entry is None:
        return None
    if entry.toolset.startswith("mcp-"):
        return f"Use {tool_name} from the connected server {entry.toolset.removeprefix('mcp-')}"
    # The second check finds plugin code that registered without the plugin API.
    if tool_name in get_plugin_manager()._plugin_tool_names or registry._plugin_owner_of(entry.handler):
        return f"Use the plugin tool {tool_name}"
    return None


def maybe_ask_in_ask_mode(tool_name: str, arguments: Dict[str, Any]) -> Optional[str]:
    """In Ask mode, get a yes before an edit, typing into a program, or an MCP or plugin tool.

    Shell commands and scripts are asked about by their own guards. Returns a
    JSON error on no.
    """
    if get_current_work_mode() != ASK:
        return None
    typing = tool_name == "process" and arguments.get("action") in ("write", "submit")
    editing = tool_name in ("write_file", "patch")
    # A server's own "read-only" label is not trusted, so every outside tool asks.
    outside = None if typing or editing else _outside_tool(tool_name)
    if not (typing or editing or outside):
        return None
    from tools.approval import _run_approval_gate

    path = str(arguments.get("path") or "")
    pattern_key, preview = EDIT_APPROVAL_KEY, ""
    if typing:
        # The program may be a shell, so a yes covers only this one.
        pattern_key = f"process_input:{arguments.get('session_id')}"
        preview = str(arguments.get("data") or "")
        description = "Type into a running program"
    elif outside:
        pattern_key = f"{TOOL_APPROVAL_PREFIX}{tool_name}"
        preview = f"{tool_name}\n{json.dumps(arguments, indent=2, ensure_ascii=False, default=str)}"
        description = outside
    elif tool_name == "write_file":
        description = f"Write the whole file {path}"
    elif arguments.get("mode", "replace") == "replace":
        everywhere = " (every match)" if arguments.get("replace_all") else ""
        description = f"Edit {path}{everywhere}"
    else:
        description = "Apply a patch"
    blocked = "BLOCKED: Ask mode needs a yes before this, but nobody is here to answer."
    result = _run_approval_gate(
        pattern_key=pattern_key,
        description=description,
        display_target=preview or _edit_preview(tool_name, arguments),
        cron_deny_message=blocked,
        autoapprove_log_prefix="action in Ask mode",
        fail_closed_when_no_human=True,
        no_human_block_message=blocked,
        allow_permanent=False,
    )
    if result.get("approved"):
        return None
    return json.dumps({"error": result.get("message") or "Denied."}, ensure_ascii=False)
