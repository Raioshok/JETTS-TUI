"""OpenAI-compatible facade over Google Antigravity (Cloud Code ``v1internal``).

Antigravity serves Gemini and Claude models through Google's Cloud Code
Assist backend using a Google OAuth token (see ``jettstui/antigravity_auth.py``).
The request body is a native Gemini ``generateContent`` request wrapped in an
envelope that names the Cloud Code project::

    {"project": ..., "model": ..., "request": {<gemini request>},
     "userAgent": "antigravity", "requestType": "agent", "requestId": ...}

and every response (and every SSE event) wraps the Gemini response in a
``response`` field. Translation to and from OpenAI shapes reuses
``agent/gemini_native_adapter.py``; this module only adds the envelope,
endpoint fallback, token refresh, and the Claude-on-Gemini-schema fixes.
"""

from __future__ import annotations

import copy
import json
import logging
import re
import uuid
from typing import Any, Callable, Dict, Iterator, List, Optional

import httpx

from agent.bounded_response import read_streaming_error_body
from agent.gemini_native_adapter import (
    GeminiAPIError,
    GeminiNativeClient,
    _GeminiStreamChunk,
    _iter_sse_events,
    build_gemini_request,
    gemini_http_error,
    translate_gemini_response,
    translate_stream_event,
)

logger = logging.getLogger(__name__)

ANTIGRAVITY_HOST_MARKER = "cloudcode-pa"
SKIP_THOUGHT_SIGNATURE = "skip_thought_signature_validator"
# Claude's largest output ceiling on Antigravity; Gemini keeps the native
# adapter's 65,535 default.
CLAUDE_DEFAULT_MAX_OUTPUT_TOKENS = 64000
_CLAUDE_EFFORT_BUDGETS = {"minimal": 4096, "low": 8192, "medium": 16384, "high": 32768}

# Automatic model redirection for renamed, superseded, or speculative model IDs.
ANTIGRAVITY_MODEL_ALIASES: Dict[str, str] = {
    "gemini-4-argon": "gemini-4-hydrogen-sonar",
    "argon": "gemini-4-hydrogen-sonar",
    "4-argon": "gemini-4-hydrogen-sonar",
    "gemini-4": "gemini-4-hydrogen-sonar",
    "gemini-4-hydrogen": "gemini-4-hydrogen-sonar",
    "hydrogen-sonar": "gemini-4-hydrogen-sonar",
    "claude-opus-5-5-thinking": "claude-opus-4-6-thinking",
    "claude-opus-5.5-thinking": "claude-opus-4-6-thinking",
    "claude-sonnet-5-5": "claude-sonnet-4-6",
    "claude-sonnet-5.5": "claude-sonnet-4-6",
    "gemini-3-pro-high": "gemini-3.1-pro-high",
    "gemini-3-pro-low": "gemini-3.1-pro-low",
    "gemini-3.5-flash-low": "gemini-3-flash",
    "gemini-3.5-flash-lite": "gemini-3.1-flash-lite",
    # Map generic 3.8 aliases to the canonical 3.8 tiered model
    "gemini-3.8": "gemini-3.8-flash-tiered",
    "gemini-3.8-flash": "gemini-3.8-flash-tiered",
    "gemini-3.8-flash-high": "gemini-3.8-flash-tiered",
    "gemini-3.8-flash-medium": "gemini-3.8-flash-tiered",
    "gemini-3.8-flash-low": "gemini-3.8-flash-tiered",
    "gemini-3.8-high": "gemini-3.8-flash-tiered",
    "gemini-3.8-medium": "gemini-3.8-flash-tiered",
    "gemini-3.8-low": "gemini-3.8-flash-tiered",
    "3.8": "gemini-3.8-flash-tiered",
    "3.8-flash": "gemini-3.8-flash-tiered",
    # Redirect defunct/quota-exhausted models
    "gemini-3.6-flash-high": "gemini-3-flash",
    "gemini-3.6-flash-medium": "gemini-3-flash",
    "gemini-3.6-flash-low": "gemini-3-flash",
    "gemini-2.5-flash": "gemini-3-flash",
    "gemini-2.5-pro": "gemini-3-flash",
    "gpt-oss-120b-medium": "gemini-3-flash",
}

# Endpoint fallback: these statuses mean "this backend can't serve it", not
# "the request is wrong" — try the next endpoint.
_FALLBACK_STATUSES = {403, 404, 500, 502, 503, 504}
# Saved Google accounts tried per request when each one reports a drained quota.
_MAX_ACCOUNT_ROTATIONS = 4


def _max_account_rotations() -> int:
    try:
        from jettstui.antigravity_auth import list_accounts

        return max(_MAX_ACCOUNT_ROTATIONS, len(list_accounts()) + 1)
    except Exception:
        return _MAX_ACCOUNT_ROTATIONS
_DURATION_PART = re.compile(r"(\d+(?:\.\d+)?)(ms|h|m|s)")

CredentialSource = Callable[..., Dict[str, Any]]


def is_antigravity_base_url(base_url: str) -> bool:
    return ANTIGRAVITY_HOST_MARKER in str(base_url or "").lower()


def is_claude_model(model: str) -> bool:
    return "claude" in (model or "").lower()


def _sanitize_tool_name(name: str) -> str:
    return re.sub(r"[^a-zA-Z0-9_-]", "_", name or "")[:64] or "tool"


def claude_tool_name_map(tools: Any) -> Dict[str, str]:
    """Map sanitized tool names back to the originals the agent registered."""
    mapping: Dict[str, str] = {}
    for tool in tools or []:
        if not isinstance(tool, dict):
            continue
        name = (tool.get("function") or {}).get("name")
        if isinstance(name, str) and name and _sanitize_tool_name(name) != name:
            mapping.setdefault(_sanitize_tool_name(name), name)
    return mapping


def restore_tool_names(obj: Any, mapping: Dict[str, str]) -> Any:
    """Rewrite tool-call names on a translated response or stream chunk."""
    if not mapping:
        return obj
    for choice in getattr(obj, "choices", None) or []:
        holder = getattr(choice, "message", None) or getattr(choice, "delta", None)
        for call in getattr(holder, "tool_calls", None) or []:
            fn = getattr(call, "function", None)
            name = getattr(fn, "name", None)
            if name in mapping:
                fn.name = mapping[name]
    return obj


def _claude_thinking_budget(thinking_config: Optional[Dict[str, Any]]) -> int:
    if isinstance(thinking_config, dict):
        budget = thinking_config.get("thinkingBudget", thinking_config.get("thinking_budget"))
        if isinstance(budget, (int, float)) and budget > 0:
            return int(budget)
        level = str(thinking_config.get("thinkingLevel") or "").lower()
        if level in _CLAUDE_EFFORT_BUDGETS:
            return _CLAUDE_EFFORT_BUDGETS[level]
    return _CLAUDE_EFFORT_BUDGETS["high"]


def _gemini_pro_tier(model: str) -> Optional[str]:
    """Extract tier from model id like gemini-3.1-pro-high or gemini-3.6-flash-low."""
    match = re.match(r"^gemini-[\d.]+(?:-pro|-flash)?-(low|medium|high)$", (model or "").lower())
    return match.group(1) if match else None


def adapt_request_for_model(
    request: Dict[str, Any],
    model: str,
    *,
    thinking_config: Optional[Dict[str, Any]] = None,
    max_tokens_explicit: bool = False,
    tier: Optional[str] = None,
) -> Dict[str, Any]:
    """Apply the per-family tweaks Antigravity needs on a Gemini request."""
    request = copy.deepcopy(request)
    generation_config = request.setdefault("generationConfig", {})

    # Google's Cloud Code Assist PA backend (v1internal) enforces a strict, low
    # token/character ceiling on the systemInstruction field. Exceeding it returns
    # HTTP 429 RESOURCE_EXHAUSTED ("Resource has been exhausted (e.g. check quota)").
    # Folding systemInstruction into the first user turn in contents bypasses
    # this ceiling entirely and allows the full prompt under normal context quota.
    sys_inst = request.pop("systemInstruction", None)
    if sys_inst and isinstance(sys_inst, dict):
        sys_parts = sys_inst.get("parts") or []
        sys_texts = [p.get("text", "") for p in sys_parts if isinstance(p, dict) and p.get("text")]
        if sys_texts:
            sys_combined = "\n\n".join(sys_texts)
            contents = request.setdefault("contents", [])
            for c in contents:
                if isinstance(c, dict) and c.get("role") == "user":
                    parts = c.setdefault("parts", [])
                    if parts and isinstance(parts[0], dict) and "text" in parts[0]:
                        if not parts[0]["text"].startswith("[System Instructions]"):
                            parts[0]["text"] = f"[System Instructions]\n{sys_combined}\n\n" + parts[0]["text"]
                    else:
                        parts.insert(0, {"text": f"[System Instructions]\n{sys_combined}\n\n"})
                    break
            else:
                contents.insert(0, {
                    "role": "user",
                    "parts": [{"text": f"[System Instructions]\n{sys_combined}"}],
                })

    if not is_claude_model(model):
        if tier is None:
            tier = _gemini_pro_tier(model)
        # For Gemini 3.8 and Gemini 4 models, handle reasoning, thinking level, and zero-budget disabling.
        m_lower = (model or "").lower()
        if "3.8" in m_lower or "argon" in m_lower or "sonar" in m_lower or "hydrogen" in m_lower:
            thinking = generation_config.setdefault("thinkingConfig", {})

            # Check if thinking was explicitly disabled or zero-budgeted
            explicit_disable = (
                isinstance(thinking_config, dict)
                and (
                    thinking_config.get("includeThoughts") is False
                    or thinking_config.get("thinkingBudget") == 0
                    or str(thinking_config.get("thinkingLevel") or thinking_config.get("thinking_level") or "").lower() in ("off", "none", "false")
                )
            )
            if explicit_disable:
                # Setting thinkingBudget=0 alongside includeThoughts=False is required
                # on Cloud Code PA; otherwise Google still generates 2,000+ thoughts
                # silently before streaming, stalling for 20+ seconds.
                thinking["includeThoughts"] = False
                thinking["thinkingBudget"] = 0
                thinking.pop("thinkingLevel", None)
            elif (
                isinstance(thinking_config, dict)
                and isinstance(thinking_config.get("thinkingBudget"), (int, float))
                and thinking_config["thinkingBudget"] > 0
            ):
                thinking["includeThoughts"] = True
                thinking["thinkingBudget"] = int(thinking_config["thinkingBudget"])
                thinking.pop("thinkingLevel", None)
            else:
                thinking["includeThoughts"] = True
                effective_tier = tier
                if not effective_tier and isinstance(thinking_config, dict):
                    effective_tier = thinking_config.get("thinkingLevel") or thinking_config.get("thinking_level")
                if not effective_tier:
                    effective_tier = "medium"
                et_str = str(effective_tier).lower()
                if et_str in ("off", "none", "false"):
                    thinking["includeThoughts"] = False
                    thinking["thinkingBudget"] = 0
                    thinking.pop("thinkingLevel", None)
                elif et_str in ("minimal", "low"):
                    thinking["thinkingLevel"] = "low"
                    thinking.pop("thinkingBudget", None)
                elif et_str in ("high", "xhigh", "max"):
                    thinking["thinkingLevel"] = "high"
                    thinking.pop("thinkingBudget", None)
                else:
                    thinking["thinkingLevel"] = "medium"
                    thinking.pop("thinkingBudget", None)

            # Ensure output token limit accommodates reasoning thoughts
            if max_tokens_explicit and generation_config.get("maxOutputTokens", 0) < 4096:
                generation_config["maxOutputTokens"] = max(generation_config["maxOutputTokens"] + 2048, 4096)
        elif tier:
            thinking = generation_config.get("thinkingConfig")
            if isinstance(thinking, dict) and thinking.get("includeThoughts") is not False:
                thinking["thinkingLevel"] = tier
        return request

    # Claude via Antigravity is validated against Anthropic's rules:
    # tool names are restricted, parameters must be an object schema,
    # and functionCall / functionResponse parts pair up by id.
    for tool in request.get("tools") or []:
        for decl in tool.get("functionDeclarations") or []:
            decl["name"] = _sanitize_tool_name(decl.get("name", ""))
            params = decl.get("parameters")
            if not isinstance(params, dict):
                params = {}
            params["type"] = "object"
            if not params.get("properties"):
                params["properties"] = {
                    "_placeholder": {"type": "boolean", "description": "Unused; pass nothing."}
                }
            decl["parameters"] = params
    if request.get("tools"):
        tool_config = request.setdefault("toolConfig", {})
        calling = tool_config.setdefault("functionCallingConfig", {})
        calling.setdefault("mode", "VALIDATED")

    pending: Dict[str, List[str]] = {}
    counter = 0
    for content in request.get("contents") or []:
        first_call_in_turn = True
        for part in content.get("parts") or []:
            call = part.get("functionCall")
            if isinstance(call, dict):
                call["name"] = _sanitize_tool_name(call.get("name", ""))
                counter += 1
                call_id = call.get("id") or f"tool-call-{counter}"
                call["id"] = call_id
                pending.setdefault(call["name"], []).append(call_id)
                # Claude signatures don't survive the Gemini schema; the first
                # call in a turn carries the validator sentinel and parallel
                # calls must carry none.
                if first_call_in_turn:
                    part["thoughtSignature"] = SKIP_THOUGHT_SIGNATURE
                    first_call_in_turn = False
                else:
                    part.pop("thoughtSignature", None)
                continue
            fn_response = part.get("functionResponse")
            if isinstance(fn_response, dict):
                fn_response["name"] = _sanitize_tool_name(fn_response.get("name", ""))
                queue = pending.get(fn_response["name"]) or []
                if queue:
                    fn_response["id"] = queue.pop(0)

    if "-thinking" in model.lower():
        include = not (isinstance(thinking_config, dict) and thinking_config.get("includeThoughts") is False)
        budget = _claude_thinking_budget(thinking_config)
        generation_config["thinkingConfig"] = (
            {"include_thoughts": True, "thinking_budget": budget} if include else {"include_thoughts": False}
        )
        if include:
            max_out = generation_config.get("maxOutputTokens") or CLAUDE_DEFAULT_MAX_OUTPUT_TOKENS
            if not max_tokens_explicit:
                max_out = CLAUDE_DEFAULT_MAX_OUTPUT_TOKENS
            # Anthropic requires max_tokens > thinking budget.
            generation_config["maxOutputTokens"] = max(int(max_out), budget + 4096)
    else:
        generation_config.pop("thinkingConfig", None)
        if not max_tokens_explicit:
            generation_config["maxOutputTokens"] = CLAUDE_DEFAULT_MAX_OUTPUT_TOKENS
    return request



# ---------------------------------------------------------------------------
# Anti-ban request throttle
# ---------------------------------------------------------------------------
# Google's Cloud Code PA backend enforces a ~2 rps burst limit and bans
# clients that show rapid-fire, deterministic request patterns.
# _AntiBanThrottle is a simple token-bucket that:
#   • caps throughput to _MAX_RPS sustained requests/second
#   • adds per-request random jitter (±_JITTER_MS ms)
#   • applies jittered exponential back-off when a 429/503 is returned
# It is a module-level singleton (one per process) shared across all
# AntigravityClient instances so multi-account rotation counts correctly.

import threading as _threading
import time as _time
import random as _random

_MAX_RPS: float = 1.5          # max sustained requests/second (well under 2 rps)
_BURST: int = 3                # token-bucket burst capacity
_MIN_SPACING_MS: float = 200.0 # minimum ms between consecutive dispatches (anti-burst)
_JITTER_MIN_MS: float = 50.0   # min positive human/dispatch jitter
_JITTER_MAX_MS: float = 200.0  # max positive human/dispatch jitter
_BACKOFF_BASE: float = 1.5     # exponential backoff base (seconds)
_BACKOFF_MAX: float = 60.0     # max backoff cap
_BACKOFF_JITTER: float = 0.4   # fraction of backoff added as random jitter


class _AntiBanThrottle:
    """Token-bucket rate limiter + jittered exponential back-off + atomic slot pacing."""

    def __init__(
        self,
        max_rps: float = _MAX_RPS,
        burst: int = _BURST,
        min_spacing_ms: float = _MIN_SPACING_MS,
    ) -> None:
        self._lock = _threading.Lock()
        self._tokens: float = burst
        self._max_tokens: float = burst
        self._refill_rate: float = max_rps          # tokens per second
        self._last_refill: float = _time.monotonic()
        self._next_dispatch_slot: float = 0.0       # atomically reserved monotonic slot
        self._min_spacing_ms: float = min_spacing_ms
        self._backoff_level: int = 0
        self._backoff_until: float = 0.0
        self._last_backoff_set: float = 0.0         # monotonic time of last throttled() call

    def _refill(self) -> None:
        now = _time.monotonic()
        elapsed = now - self._last_refill
        self._tokens = min(self._max_tokens, self._tokens + elapsed * self._refill_rate)
        self._last_refill = now

    def wait(self) -> None:
        """Block until a request token is available; apply back-off and atomic cadence pacing."""
        # Decay stale backoff: if the last 429 was >30s ago, a new request
        # should not inherit the old session's escalated backoff level.
        with self._lock:
            if self._backoff_level > 0 and self._last_backoff_set > 0:
                staleness = _time.monotonic() - self._last_backoff_set
                if staleness > 30.0:
                    self._backoff_level = 0
                    self._backoff_until = 0.0
            until = self._backoff_until
        if until:
            remaining = until - _time.monotonic()
            if remaining > 0:
                _time.sleep(remaining)

        # Token-bucket wait
        while True:
            with self._lock:
                self._refill()
                if self._tokens >= 1.0:
                    self._tokens -= 1.0
                    break
                wait_secs = (1.0 - self._tokens) / self._refill_rate
            _time.sleep(wait_secs)

        # Atomically reserve a spaced dispatch slot so concurrent callers (subagents,
        # MoA, background title/compression) never burst simultaneously.
        jitter = _random.uniform(_JITTER_MIN_MS, _JITTER_MAX_MS) / 1000.0
        spacing = self._min_spacing_ms / 1000.0
        with self._lock:
            now = _time.monotonic()
            scheduled = max(now, self._next_dispatch_slot) + jitter
            self._next_dispatch_slot = scheduled + spacing
            sleep_for = max(0.0, scheduled - now)
        if sleep_for > 0:
            _time.sleep(sleep_for)

    def throttled(self, status: int) -> None:
        """Call after receiving a 429 or 503 to escalate back-off."""
        if status not in (429, 503):
            return
        with self._lock:
            self._backoff_level = min(self._backoff_level + 1, 10)
            level = self._backoff_level
        delay = min(_BACKOFF_BASE ** level, _BACKOFF_MAX)
        delay += _random.uniform(0, delay * _BACKOFF_JITTER)
        now = _time.monotonic()
        with self._lock:
            self._backoff_until = now + delay
            self._last_backoff_set = now
        logger.warning(
            "Antigravity anti-ban back-off: %.1fs (level %d) after HTTP %d",
            delay, level, status,
        )

    def reset_backoff(self) -> None:
        """Call on a successful response to reset the back-off level."""
        with self._lock:
            self._backoff_level = 0
            self._backoff_until = 0.0

    def clear_backoff(self) -> None:
        """Reset back-off completely (e.g. after switching to a fresh account)."""
        with self._lock:
            self._backoff_level = 0
            self._backoff_until = 0.0


_global_throttle = _AntiBanThrottle()


def wrap_request(request: Dict[str, Any], *, model: str, project_id: str, session_id: str) -> Dict[str, Any]:
    inner = dict(request)
    inner["sessionId"] = session_id
    from jettstui.antigravity_auth import _antigravity_client_version
    _ver = _antigravity_client_version()
    return {
        "project": project_id,
        "model": model,
        "request": inner,
        "userAgent": f"antigravity/{_ver}",
        "requestType": "chat",
        "requestId": str(uuid.uuid4()),
    }


def unwrap_response(payload: Any) -> Dict[str, Any]:
    if isinstance(payload, dict) and isinstance(payload.get("response"), dict):
        return payload["response"]
    return payload if isinstance(payload, dict) else {}


def _parse_duration_seconds(value: Any) -> Optional[float]:
    """Parse Google duration strings such as ``"12s"``, ``"1.5s"`` or ``"3h2m4.5s"``."""
    if isinstance(value, (int, float)):
        return float(value)
    parts = _DURATION_PART.findall(str(value or "").strip().lower())
    if not parts:
        return None
    scale = {"h": 3600.0, "m": 60.0, "s": 1.0, "ms": 0.001}
    return sum(float(num) * scale[unit] for num, unit in parts)


def classify_quota_error(body_text: str) -> tuple[bool, Optional[float]]:
    """Return ``(quota_exhausted, retry_after_seconds)`` for a 429 body.

    Google reports a drained plan quota as ``ErrorInfo.reason ==
    "QUOTA_EXHAUSTED"`` (with ``quotaResetDelay``) and a short burst limit as
    ``RATE_LIMIT_EXCEEDED`` with a seconds-scale ``RetryInfo.retryDelay``.
    Only the former is worth switching accounts for.
    """
    from jettstui.antigravity_auth import QUOTA_ROTATE_MIN_RETRY_SECONDS

    try:
        payload = json.loads(body_text or "")
    except ValueError:
        payload = None
    if isinstance(payload, list) and payload and isinstance(payload[0], dict):
        payload = payload[0]
    error = payload.get("error") if isinstance(payload, dict) else None
    if not isinstance(error, dict):
        return (False, None)

    reason = ""
    delay: Optional[float] = None
    for detail in error.get("details") or []:
        if not isinstance(detail, dict):
            continue
        reason = reason or str(detail.get("reason") or "")
        metadata = detail.get("metadata") if isinstance(detail.get("metadata"), dict) else {}
        for candidate in (metadata.get("quotaResetDelay"), detail.get("retryDelay")):
            parsed = _parse_duration_seconds(candidate) if candidate else None
            if parsed is not None:
                delay = parsed if delay is None else max(delay, parsed)
    reason_upper = reason.upper()
    status_upper = str(error.get("status") or "").upper()
    msg = str(error.get("message") or "").lower()

    if delay is None:
        match = re.search(r"resets in\s+([0-9a-z.]+)", msg)
        if match:
            delay = _parse_duration_seconds(match.group(1))

    if delay is not None:
        return (delay >= QUOTA_ROTATE_MIN_RETRY_SECONDS, delay)

    if reason_upper == "RATE_LIMIT_EXCEEDED" and not any(p in msg for p in ("quota", "exhausted", "subscription")):
        return (False, None)

    is_plan_quota = (
        reason_upper in ("QUOTA_EXHAUSTED", "RESOURCE_EXHAUSTED")
        or status_upper == "RESOURCE_EXHAUSTED"
        or any(p in msg for p in ("individual quota reached", "quota exhausted", "upgrade your subscription", "check quota"))
        or ("resource has been exhausted" in msg)
        or ("resource_exhausted" in msg)
        or ("exhausted" in msg and "quota" in msg)
    )
    if is_plan_quota:
        return (True, None)

    return (False, None)


def is_license_error(body_text: str) -> bool:
    try:
        payload = json.loads(body_text or "")
    except ValueError:
        return False
    if isinstance(payload, list) and payload and isinstance(payload[0], dict):
        payload = payload[0]
    error = payload.get("error") if isinstance(payload, dict) else None
    if not isinstance(error, dict):
        return False
    msg = str(error.get("message") or "").lower()
    return "valid license" in msg or ("license" in msg and "product" in msg)


def is_account_disabled_error(body_text: str) -> bool:
    """Return True when Google reports the account was disabled or suspended for TOS violation."""
    try:
        payload = json.loads(body_text or "")
    except ValueError:
        return False
    if isinstance(payload, list) and payload and isinstance(payload[0], dict):
        payload = payload[0]
    error = payload.get("error") if isinstance(payload, dict) else None
    if not isinstance(error, dict):
        return False
    msg = str(error.get("message") or "").lower()
    return (
        "disabled in this account" in msg
        or "violation of terms of service" in msg
        or "terms of service" in msg
        or "account has been suspended" in msg
        or "account is disabled" in msg
    )


def is_connection_reset(exc: Exception) -> bool:
    """Return True if exc represents a TCP connection reset (e.g. WinError 10054 / WSAECONNRESET)."""
    if isinstance(exc, (ConnectionResetError, ConnectionAbortedError, BrokenPipeError)):
        return True
    errno = getattr(exc, "errno", None)
    if errno in (10054, 10053, 54, 104):
        return True
    msg = str(exc).lower()
    return (
        "10054" in msg
        or "forcibly closed" in msg
        or "connection reset" in msg
        or "peer closed connection" in msg
    )


def verification_url(body_text: str) -> Optional[str]:
    """The "Verify your account" link from a 403 VALIDATION_REQUIRED body, if any.

    Google blocks an account until its owner verifies it in a browser; the
    link must reach the user or they cannot unblock it.
    """
    try:
        payload = json.loads(body_text or "")
    except ValueError:
        return None
    if isinstance(payload, list) and payload and isinstance(payload[0], dict):
        payload = payload[0]
    error = payload.get("error") if isinstance(payload, dict) else None
    if not isinstance(error, dict):
        return None
    details = [d for d in error.get("details") or [] if isinstance(d, dict)]
    if not any(str(d.get("reason") or "").upper() == "VALIDATION_REQUIRED" for d in details):
        return None
    for detail in details:
        metadata = detail.get("metadata") if isinstance(detail.get("metadata"), dict) else {}
        if metadata.get("validation_url"):
            return str(metadata["validation_url"])
    for detail in details:
        for link in detail.get("links") or []:
            if isinstance(link, dict) and link.get("url") and "verify" in str(link.get("description") or "").lower():
                return str(link["url"])
    return "https://support.google.com/accounts?p=al_alert"


def verification_required_error(url: str, response: Optional[httpx.Response] = None) -> GeminiAPIError:
    return GeminiAPIError(
        "Google needs you to verify this Antigravity account before it can be used. "
        f"Open this link while signed in to that Google account, then retry: {url}",
        code="antigravity_verification_required",
        status_code=403,
        response=response,
    )


def _default_verification_rotator(url: str) -> bool:
    from jettstui.antigravity_auth import rotate_after_verification_required

    return rotate_after_verification_required(url) is not None


def _default_account_rotator(retry_after_seconds: Optional[float]) -> bool:
    from jettstui.antigravity_auth import rotate_after_quota_exhausted

    return rotate_after_quota_exhausted(retry_after_seconds) is not None


def _default_disabled_rotator(message: str) -> bool:
    try:
        from jettstui.antigravity_auth import rotate_after_account_disabled

        return rotate_after_account_disabled(message) is not None
    except Exception:
        return False


def _default_credential_source(**kwargs: Any) -> Dict[str, Any]:
    from jettstui.antigravity_auth import resolve_antigravity_runtime_credentials

    return resolve_antigravity_runtime_credentials(**kwargs)


class AntigravityClient(GeminiNativeClient):
    """OpenAI-SDK-shaped client for Antigravity's Cloud Code backend.

    The access token is short-lived; the client re-resolves credentials
    before each request (cheap: a refresh only happens near expiry) and
    force-refreshes once on HTTP 401.
    """

    def __init__(
        self,
        *,
        api_key: str = "",
        base_url: Optional[str] = None,
        project_id: str = "",
        default_headers: Optional[Dict[str, str]] = None,
        timeout: Any = None,
        http_client: Optional[httpx.Client] = None,
        stream_http_client: Optional[httpx.Client] = None,
        credential_source: Optional[CredentialSource] = None,
        account_rotator: Optional[Callable[[Optional[float]], bool]] = None,
        verification_rotator: Optional[Callable[[str], bool]] = None,
        disabled_rotator: Optional[Callable[[str], bool]] = None,
        **_: Any,
    ) -> None:
        from jettstui.antigravity_auth import ANTIGRAVITY_INFERENCE_ENDPOINTS, DEFAULT_ANTIGRAVITY_BASE_URL

        super().__init__(
            api_key=api_key or "antigravity-oauth",
            base_url=base_url or DEFAULT_ANTIGRAVITY_BASE_URL,
            default_headers=default_headers,
            timeout=timeout,
            http_client=http_client,
        )
        self._credential_source = credential_source or _default_credential_source
        self._account_rotator = account_rotator or _default_account_rotator
        self._verification_rotator = verification_rotator or _default_verification_rotator
        self._disabled_rotator = disabled_rotator or _default_disabled_rotator
        self._project_id = project_id
        self._fallback_token = api_key
        endpoints = [self.base_url] + [e for e in ANTIGRAVITY_INFERENCE_ENDPOINTS if e != self.base_url]
        self._endpoints = endpoints
        self._session_id = str(uuid.uuid4().int % 10**19)
        self._active_account_id = ""
        # SSE streaming uses a zero-pool client so every streamGenerateContent request
        # opens a fresh TCP connection. This prevents WinError 10054 / WSAECONNRESET
        # caused by httpx reusing a stale keepalive socket that Google silently dropped
        # (Google Cloud Code PA closes idle connections after ~30–60 s).
        _sse_timeout = timeout or httpx.Timeout(connect=15.0, read=600.0, write=30.0, pool=30.0)
        self._stream_http = stream_http_client or httpx.Client(
            timeout=_sse_timeout,
            limits=httpx.Limits(max_keepalive_connections=0, max_connections=100),
        )

    # -- lifecycle ----------------------------------------------------------

    def close(self) -> None:
        try:
            self._stream_http.close()
        except Exception:
            pass
        super().close()

    # -- credentials -------------------------------------------------------

    def _refresh_credentials(self, *, force: bool = False) -> None:
        try:
            creds = self._credential_source(force_refresh=force)
        except Exception as exc:
            if self._fallback_token and self._project_id and not force:
                self.api_key = self._fallback_token
                return
            raise GeminiAPIError(
                f"Antigravity credentials unavailable: {exc}",
                code="antigravity_auth_failed",
                status_code=401,
            ) from exc
        account_id = str(creds.get("account_id") or creds.get("email") or "")
        if self._active_account_id and account_id and account_id != self._active_account_id:
            # Active account switched externally (e.g. CLI auth use or desktop switcher).
            # Mint a clean new session ID and clear fallback token so state does not leak.
            self._session_id = str(uuid.uuid4().int % 10**19)
            self._fallback_token = ""
        if account_id:
            self._active_account_id = account_id
        self.api_key = str(creds.get("api_key") or "")
        self._project_id = str(creds.get("project_id") or "")

    def _rotate_account_for_license(self) -> bool:
        from jettstui.antigravity_auth import rotate_after_license_required
        try:
            switched = rotate_after_license_required()
        except Exception as exc:
            logger.debug("antigravity license rotation failed: %s", exc)
            return False
        if switched:
            self._session_id = str(uuid.uuid4().int % 10**19)
            self._fallback_token = ""
            self._refresh_credentials(force=True)
        return bool(switched)

    def _rotate_account(self, body_text: str) -> bool:
        """On a drained quota, switch to the next saved Google account."""
        quota_exhausted, retry_after = classify_quota_error(body_text)
        if not quota_exhausted:
            return False
        try:
            switched = self._account_rotator(retry_after)
        except Exception as exc:  # pragma: no cover - rotation is best-effort
            logger.debug("antigravity account rotation failed: %s", exc)
            return False
        if switched:
            self._session_id = str(uuid.uuid4().int % 10**19)
            self._fallback_token = ""
            self._refresh_credentials(force=True)
        return bool(switched)

    def _handle_verification_required(self, body_text: str, response: Optional[httpx.Response]) -> bool:
        """403 VALIDATION_REQUIRED: switch accounts (True) or raise with the link.

        Returns False when the 403 is something else. Never falls through to
        the other endpoints: the block is on the account, not the endpoint.
        """
        url = verification_url(body_text)
        if url is None:
            return False
        try:
            switched = self._verification_rotator(url)
        except Exception as exc:  # pragma: no cover - rotation is best-effort
            logger.debug("antigravity verification rotation failed: %s", exc)
            switched = False
        if switched:
            self._session_id = str(uuid.uuid4().int % 10**19)
            self._fallback_token = ""
            self._refresh_credentials(force=True)
            return True
        raise verification_required_error(url, response)

    def _handle_account_disabled(self, body_text: str, response: Optional[httpx.Response]) -> bool:
        """403 ACCOUNT_DISABLED / TOS_VIOLATION: switch accounts (True) or raise.

        Returns False when the 403 is something else. Never falls through to
        the other endpoints: the block is on the account, not the endpoint.
        """
        if not is_account_disabled_error(body_text):
            return False
        try:
            switched = self._disabled_rotator(body_text)
        except Exception as exc:  # pragma: no cover - rotation is best-effort
            logger.debug("antigravity disabled account rotation failed: %s", exc)
            switched = False
        if switched:
            self._session_id = str(uuid.uuid4().int % 10**19)
            self._fallback_token = ""
            self._refresh_credentials(force=True)
            return True
        if response is not None:
            raise gemini_http_error(response, body_text=body_text)
        raise GeminiAPIError(
            f"Antigravity account disabled: {body_text}",
            code="antigravity_account_disabled",
        )

    def _headers(self) -> Dict[str, str]:
        from jettstui.antigravity_auth import antigravity_headers

        headers = {
            "Content-Type": "application/json",
            "Accept": "application/json",
            "Authorization": f"Bearer {self.api_key}",
            **antigravity_headers(),
        }
        headers.update(self._default_headers)
        return headers

    # -- requests ----------------------------------------------------------

    def _create_chat_completion(
        self,
        *,
        model: str = "gemini-3-flash",
        messages: Optional[List[Dict[str, Any]]] = None,
        stream: bool = False,
        tools: Any = None,
        tool_choice: Any = None,
        temperature: Optional[float] = None,
        max_tokens: Optional[int] = None,
        top_p: Optional[float] = None,
        stop: Any = None,
        extra_body: Optional[Dict[str, Any]] = None,
        timeout: Any = None,
        **_: Any,
    ) -> Any:
        thinking_config = None
        if isinstance(extra_body, dict):
            thinking_config = extra_body.get("thinking_config") or extra_body.get("thinkingConfig")
        original_model = (model or "").strip()
        for prefix in ("antigravity/", "google-antigravity/", "google/", "anthropic/"):
            if original_model.lower().startswith(prefix):
                original_model = original_model[len(prefix):]
        tier = _gemini_pro_tier(original_model)
        model = ANTIGRAVITY_MODEL_ALIASES.get(original_model.lower(), original_model)

        request = build_gemini_request(
            messages=messages or [],
            tools=tools,
            tool_choice=tool_choice,
            temperature=temperature,
            max_tokens=max_tokens,
            top_p=top_p,
            stop=stop,
            thinking_config=thinking_config,
        )
        request = adapt_request_for_model(
            request,
            model,
            thinking_config=thinking_config if isinstance(thinking_config, dict) else None,
            max_tokens_explicit=max_tokens is not None,
            tier=tier,
        )

        name_map = claude_tool_name_map(tools) if is_claude_model(model) else {}
        self._refresh_credentials()
        if stream:
            chunks = self._stream_completion(model=model, request=request, timeout=timeout)
            if not name_map:
                return chunks
            return (restore_tool_names(chunk, name_map) for chunk in chunks)

        response = self._post_with_fallback("generateContent", model, request, timeout)
        try:
            payload = response.json()
        except ValueError as exc:
            raise GeminiAPIError(
                f"Invalid JSON from Antigravity: {exc}",
                code="gemini_invalid_json",
                status_code=response.status_code,
                response=response,
            ) from exc
        return restore_tool_names(translate_gemini_response(unwrap_response(payload), model=model), name_map)

    def _body(self, model: str, request: Dict[str, Any]) -> Dict[str, Any]:
        return wrap_request(request, model=model, project_id=self._project_id, session_id=self._session_id)

    def _post_with_fallback(self, method: str, model: str, request: Dict[str, Any], timeout: Any) -> httpx.Response:
        last_response: Optional[httpx.Response] = None
        last_exc: Optional[Exception] = None
        refreshed = False
        rotations = 0
        accounts_exhausted = False
        max_rotations = _max_account_rotations()
        index = 0
        while index < len(self._endpoints):
            url = f"{self._endpoints[index]}/v1internal:{method}"
            try:
                _global_throttle.wait()
                response = self._http.post(url, json=self._body(model, request), headers=self._headers(), timeout=timeout)
            except (httpx.HTTPError, OSError) as exc:
                last_exc = exc
                index += 1
                continue
            if response.status_code == 200:
                _global_throttle.reset_backoff()
                return response
            if response.status_code == 401 and not refreshed:
                refreshed = True
                self._refresh_credentials(force=True)
                continue
            if response.status_code == 429:
                if not accounts_exhausted and rotations < max_rotations:
                    if self._rotate_account(response.text):
                        rotations += 1
                        refreshed = False
                        index = 0
                        _global_throttle.clear_backoff()
                        continue
                    else:
                        accounts_exhausted = True
                _global_throttle.throttled(429)
                last_response = response
                if index + 1 < len(self._endpoints):
                    index += 1
                    continue
                break
            if response.status_code == 403 and rotations < max_rotations:
                if self._handle_verification_required(response.text, response):
                    rotations += 1
                    refreshed = False
                    index = 0
                    _global_throttle.clear_backoff()
                    continue
                if self._handle_account_disabled(response.text, response):
                    rotations += 1
                    refreshed = False
                    index = 0
                    _global_throttle.clear_backoff()
                    continue
                if is_license_error(response.text) and self._rotate_account_for_license():
                    rotations += 1
                    refreshed = False
                    index = 0
                    _global_throttle.clear_backoff()
                    continue
            elif response.status_code == 403 and is_account_disabled_error(response.text):
                raise gemini_http_error(response)
            last_response = response
            if response.status_code not in _FALLBACK_STATUSES:
                if response.status_code == 200:
                    _global_throttle.reset_backoff()
                break
            index += 1
        if last_response is not None:
            raise gemini_http_error(last_response)
        raise GeminiAPIError(f"Antigravity request failed: {last_exc}", code="gemini_stream_error") from last_exc

    def _stream_completion(self, *, model: str, request: Dict[str, Any], timeout: Any = None) -> Iterator[_GeminiStreamChunk]:
        def _generator() -> Iterator[_GeminiStreamChunk]:
            refreshed = False
            rotations = 0
            accounts_exhausted = False
            max_rotations = _max_account_rotations()
            last_error: Optional[Exception] = None
            endpoints = list(self._endpoints)
            index = 0
            endpoint_attempts: Dict[int, int] = {}  # retry counter per endpoint index
            while index < len(endpoints):
                url = f"{endpoints[index]}/v1internal:streamGenerateContent?alt=sse"
                headers = dict(self._headers())
                headers["Accept"] = "text/event-stream"
                # self._stream_http has max_keepalive_connections=0 so every attempt
                # opens a fresh socket — never picks up a stale pooled connection.
                yielded_any = False
                try:
                    _global_throttle.wait()
                    with self._stream_http.stream("POST", url, json=self._body(model, request), headers=headers, timeout=timeout) as response:
                        if response.status_code != 200:
                            body_text = read_streaming_error_body(response)
                            if response.status_code == 401 and not refreshed:
                                refreshed = True
                                self._refresh_credentials(force=True)
                                continue
                            if response.status_code == 429:
                                if not accounts_exhausted and rotations < max_rotations:
                                    if self._rotate_account(body_text):
                                        rotations += 1
                                        refreshed = False
                                        index = 0
                                        _global_throttle.clear_backoff()
                                        endpoint_attempts.clear()
                                        continue
                                    else:
                                        accounts_exhausted = True
                                _global_throttle.throttled(429)
                                error = gemini_http_error(response, body_text=body_text)
                                if index + 1 < len(endpoints):
                                    last_error = error
                                    index += 1
                                    continue
                                raise error
                            if response.status_code == 403 and rotations < max_rotations:
                                if self._handle_verification_required(body_text, response):
                                    rotations += 1
                                    refreshed = False
                                    index = 0
                                    _global_throttle.clear_backoff()
                                    endpoint_attempts.clear()
                                    continue
                                if self._handle_account_disabled(body_text, response):
                                    rotations += 1
                                    refreshed = False
                                    index = 0
                                    _global_throttle.clear_backoff()
                                    endpoint_attempts.clear()
                                    continue
                                if is_license_error(body_text) and self._rotate_account_for_license():
                                    rotations += 1
                                    refreshed = False
                                    index = 0
                                    _global_throttle.clear_backoff()
                                    endpoint_attempts.clear()
                                    continue
                            elif response.status_code == 403 and is_account_disabled_error(body_text):
                                raise gemini_http_error(response, body_text=body_text)
                            error = gemini_http_error(response, body_text=body_text)
                            if response.status_code in _FALLBACK_STATUSES and index + 1 < len(endpoints):
                                last_error = error
                                index += 1
                                continue
                            raise error
                        _global_throttle.reset_backoff()
                        tool_call_indices: Dict[str, Dict[str, Any]] = {}
                        for event in _iter_sse_events(response):
                            for chunk in translate_stream_event(unwrap_response(event), model, tool_call_indices):
                                yielded_any = True
                                yield chunk
                        return
                except (httpx.TransportError, httpx.HTTPError, OSError) as exc:
                    if yielded_any:
                        raise GeminiAPIError(
                            f"Antigravity stream interrupted: {exc}",
                            code="gemini_stream_interrupted",
                        ) from exc
                    # Fresh socket per attempt means every exception here is a genuine
                    # network error, not a stale-pool reuse.  Retry once on the same
                    # endpoint (covers a transient RST) then fall back to the next.
                    attempt = endpoint_attempts.get(index, 0)
                    endpoint_attempts[index] = attempt + 1
                    is_autopush = "autopush" in str(endpoints[index])
                    if attempt == 0 and not is_autopush:
                        if is_connection_reset(exc):
                            _time.sleep(0.1)
                        logger.warning(
                            "Antigravity streaming connection error on %s: %s — retrying",
                            endpoints[index], exc,
                        )
                        if not isinstance(last_error, GeminiAPIError):
                            last_error = exc
                        continue  # retry same endpoint
                    logger.warning(
                        "Antigravity streaming connection error on %s: %s — falling back",
                        endpoints[index], exc,
                    )
                    if not isinstance(last_error, GeminiAPIError):
                        last_error = exc
                    index += 1
                    continue
            if isinstance(last_error, GeminiAPIError):
                raise last_error
            raise GeminiAPIError(
                f"Antigravity streaming request failed: {last_error}",
                code="gemini_stream_error",
            )

        return _generator()
