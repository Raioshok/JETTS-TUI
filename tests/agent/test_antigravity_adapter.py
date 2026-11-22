"""Behavior tests for the Antigravity (Cloud Code v1internal) client facade."""

from __future__ import annotations

import json

import httpx
import pytest
from unittest import mock


@pytest.fixture(autouse=True)
def _bypass_throttle(monkeypatch):
    """Disable the anti-ban throttle in all adapter tests to keep them fast."""
    from agent import antigravity_adapter
    noop = mock.MagicMock()
    monkeypatch.setattr(antigravity_adapter, "_global_throttle", noop)



from agent.antigravity_adapter import (
    SKIP_THOUGHT_SIGNATURE,
    AntigravityClient,
    adapt_request_for_model,
    unwrap_response,
    wrap_request,
)
from agent.gemini_native_adapter import GeminiAPIError, build_gemini_request

TOOLS = [
    {"type": "function", "function": {"name": "mcp.lookup", "parameters": {"type": "object", "properties": {}}}},
    {"type": "function", "function": {"name": "terminal", "parameters": {
        "type": "object", "properties": {"command": {"type": "string"}}}}},
]
PARALLEL_HISTORY = [
    {"role": "system", "content": "sys"},
    {"role": "user", "content": "hi"},
    {"role": "assistant", "content": None, "tool_calls": [
        {"id": "a", "function": {"name": "mcp.lookup", "arguments": "{}"}},
        {"id": "b", "function": {"name": "terminal", "arguments": "{\"command\": \"ls\"}"}},
    ]},
    {"role": "tool", "tool_call_id": "a", "content": "one"},
    {"role": "tool", "tool_call_id": "b", "content": "two"},
]


def _creds(**overrides):
    def source(force_refresh: bool = False):
        source.calls.append(force_refresh)
        token = "tok-refreshed" if force_refresh else "tok-1"
        return {"api_key": token, "project_id": "proj-1", **overrides}

    source.calls = []
    return source


def _client(handler, **kwargs):
    mock_transport = httpx.MockTransport(handler)
    return AntigravityClient(
        base_url="https://daily-cloudcode-pa.sandbox.googleapis.com",
        http_client=httpx.Client(transport=mock_transport),
        stream_http_client=httpx.Client(transport=mock_transport),
        credential_source=kwargs.pop("credential_source", _creds()),
        **kwargs,
    )


def _gemini_payload(parts, finish="STOP"):
    return {"candidates": [{"content": {"role": "model", "parts": parts}, "finishReason": finish}],
            "usageMetadata": {"promptTokenCount": 3, "candidatesTokenCount": 2, "totalTokenCount": 5}}


def test_claude_calls_and_responses_pair_by_id_and_parallel_calls_drop_signature():
    request = adapt_request_for_model(build_gemini_request(messages=PARALLEL_HISTORY, tools=TOOLS),
                                      "claude-sonnet-4-6")
    model_turn = next(c for c in request["contents"] if c["role"] == "model")
    calls = [p for p in model_turn["parts"] if "functionCall" in p]
    responses = [p["functionResponse"] for c in request["contents"] for p in c["parts"] if "functionResponse" in p]

    assert [c["functionCall"]["id"] for c in calls] == [r["id"] for r in responses]
    assert calls[0]["thoughtSignature"] == SKIP_THOUGHT_SIGNATURE
    assert all("thoughtSignature" not in c for c in calls[1:])
    # Claude rejects dots in tool names; every declared name is valid.
    names = [d["name"] for t in request["tools"] for d in t["functionDeclarations"]]
    assert all(n.replace("_", "").replace("-", "").isalnum() for n in names)
    assert {c["functionCall"]["name"] for c in calls} <= set(names)


def test_claude_thinking_budget_fits_under_max_output_tokens():
    request = adapt_request_for_model(
        build_gemini_request(messages=PARALLEL_HISTORY, max_tokens=1000),
        "claude-opus-4-6-thinking",
        thinking_config={"includeThoughts": True, "thinkingBudget": 32768},
        max_tokens_explicit=True,
    )
    config = request["generationConfig"]
    assert config["thinkingConfig"]["include_thoughts"] is True
    assert config["maxOutputTokens"] > config["thinkingConfig"]["thinking_budget"]


def test_gemini_pro_tier_in_model_id_overrides_thinking_level():
    request = adapt_request_for_model(
        build_gemini_request(messages=PARALLEL_HISTORY, thinking_config={"includeThoughts": True, "thinkingLevel": "low"}),
        "gemini-3-pro-high",
    )
    assert request["generationConfig"]["thinkingConfig"]["thinkingLevel"] == "high"


def test_envelope_round_trip():
    body = wrap_request({"contents": []}, model="gemini-3-flash", project_id="p", session_id="s")
    assert body["project"] == "p" and body["model"] == "gemini-3-flash"
    assert body["request"]["sessionId"] == "s"
    assert unwrap_response({"response": {"candidates": []}}) == {"candidates": []}


def test_non_streaming_request_is_wrapped_and_tool_names_restored():
    seen = {}

    def handler(request: httpx.Request) -> httpx.Response:
        seen["url"] = str(request.url)
        seen["auth"] = request.headers["authorization"]
        seen["body"] = json.loads(request.content)
        return httpx.Response(200, json={"response": _gemini_payload(
            [{"functionCall": {"name": "mcp_lookup", "args": {}, "id": "x"}}])})

    result = _client(handler).chat.completions.create(model="claude-sonnet-4-6", messages=PARALLEL_HISTORY[:2], tools=TOOLS)

    assert seen["url"].endswith("/v1internal:generateContent")
    assert seen["auth"] == "Bearer tok-1"
    assert seen["body"]["project"] == "proj-1"
    assert seen["body"]["model"] == "claude-sonnet-4-6"
    assert result.choices[0].message.tool_calls[0].function.name == "mcp.lookup"


def test_unauthorized_forces_one_refresh_then_succeeds():
    tokens = []

    def handler(request: httpx.Request) -> httpx.Response:
        tokens.append(request.headers["authorization"])
        if len(tokens) == 1:
            return httpx.Response(401, json={"error": {"message": "expired", "status": "UNAUTHENTICATED"}})
        return httpx.Response(200, json={"response": _gemini_payload([{"text": "ok"}])})

    source = _creds()
    result = _client(handler, credential_source=source).chat.completions.create(
        model="gemini-3-flash", messages=PARALLEL_HISTORY[:2])

    assert result.choices[0].message.content == "ok"
    assert tokens == ["Bearer tok-1", "Bearer tok-refreshed"]
    assert source.calls == [False, True]


def test_falls_back_to_next_endpoint_on_unavailable_backend():
    hosts = []

    def handler(request: httpx.Request) -> httpx.Response:
        hosts.append(request.url.host)
        if len(hosts) == 1:
            return httpx.Response(503, json={"error": {"message": "down"}})
        return httpx.Response(200, json={"response": _gemini_payload([{"text": "ok"}])})

    _client(handler).chat.completions.create(model="gemini-3-flash", messages=PARALLEL_HISTORY[:2])
    assert len(hosts) == 2 and hosts[0] != hosts[1]


def test_rate_limit_falls_back_to_other_endpoints():
    calls = []

    def handler(request: httpx.Request) -> httpx.Response:
        calls.append(request.url.host)
        if len(calls) == 1:
            return httpx.Response(429, json={"error": {"message": "quota", "status": "RESOURCE_EXHAUSTED"}})
        return httpx.Response(200, json={"response": _gemini_payload([{"text": "recovered"}])})

    res = _client(handler).chat.completions.create(model="gemini-3-flash", messages=PARALLEL_HISTORY[:2])
    assert res.choices[0].message.content == "recovered"
    assert len(calls) == 2


def test_rate_limit_on_all_endpoints_surfaces_429():
    calls = []

    def handler(request: httpx.Request) -> httpx.Response:
        calls.append(request.url.host)
        return httpx.Response(429, json={"error": {"message": "quota", "status": "RESOURCE_EXHAUSTED"}})

    with pytest.raises(GeminiAPIError) as exc_info:
        _client(handler).chat.completions.create(model="gemini-3-flash", messages=PARALLEL_HISTORY[:2])
    assert exc_info.value.status_code == 429
    assert len(calls) == 3


QUOTA_EXHAUSTED_BODY = {"error": {"code": 429, "message": "quota", "status": "RESOURCE_EXHAUSTED", "details": [
    {"@type": "type.googleapis.com/google.rpc.ErrorInfo", "reason": "QUOTA_EXHAUSTED",
     "metadata": {"quotaResetDelay": "3h2m4.5s"}},
]}}
BURST_LIMIT_BODY = {"error": {"code": 429, "message": "slow down", "status": "RESOURCE_EXHAUSTED", "details": [
    {"@type": "type.googleapis.com/google.rpc.RetryInfo", "retryDelay": "2s"},
]}}


def _switching_accounts():
    """Credential source + rotator pair backed by a list of account tokens."""
    state = {"active": 0, "rotations": []}
    tokens = ["tok-a", "tok-b"]

    def source(force_refresh: bool = False):
        return {"api_key": tokens[state["active"]], "project_id": f"proj-{state['active']}"}

    def rotator(retry_after):
        state["rotations"].append(retry_after)
        if state["active"] + 1 >= len(tokens):
            return False
        state["active"] += 1
        return True

    return source, rotator, state


@pytest.mark.parametrize("stream", [False, True])
def test_drained_quota_switches_to_the_next_saved_account(stream):
    seen = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen.append(request.headers["authorization"])
        if request.headers["authorization"] == "Bearer tok-a":
            return httpx.Response(429, json=QUOTA_EXHAUSTED_BODY)
        if stream:
            body = f"data: {json.dumps({'response': _gemini_payload([{'text': 'ok'}])})}\n\n"
            return httpx.Response(200, text=body, headers={"content-type": "text/event-stream"})
        return httpx.Response(200, json={"response": _gemini_payload([{"text": "ok"}])})

    source, rotator, state = _switching_accounts()
    result = _client(handler, credential_source=source, account_rotator=rotator).chat.completions.create(
        model="gemini-3-flash", messages=PARALLEL_HISTORY[:2], stream=stream)
    if stream:
        text = "".join(c.choices[0].delta.content or "" for c in result)
    else:
        text = result.choices[0].message.content
    assert text == "ok"
    assert seen == ["Bearer tok-a", "Bearer tok-b"]
    assert state["rotations"] == [pytest.approx(3 * 3600 + 2 * 60 + 4.5)]


def test_short_burst_limit_does_not_switch_accounts():
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(429, json=BURST_LIMIT_BODY)

    source, rotator, state = _switching_accounts()
    with pytest.raises(GeminiAPIError) as exc_info:
        _client(handler, credential_source=source, account_rotator=rotator).chat.completions.create(
            model="gemini-3-flash", messages=PARALLEL_HISTORY[:2])
    assert exc_info.value.status_code == 429
    assert state["rotations"] == []


def test_every_account_drained_surfaces_the_rate_limit():
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(429, json=QUOTA_EXHAUSTED_BODY)

    source, rotator, state = _switching_accounts()
    with pytest.raises(GeminiAPIError) as exc_info:
        _client(handler, credential_source=source, account_rotator=rotator).chat.completions.create(
            model="gemini-3-flash", messages=PARALLEL_HISTORY[:2])
    assert exc_info.value.status_code == 429
    assert len(state["rotations"]) == 2 and state["active"] == 1


def test_streaming_unwraps_sse_events():
    def handler(request: httpx.Request) -> httpx.Response:
        assert request.url.path.endswith(":streamGenerateContent")
        events = [
            {"response": _gemini_payload([{"text": "Hel"}], finish="")},
            {"response": _gemini_payload([{"text": "lo"}])},
        ]
        body = "".join(f"data: {json.dumps(e)}\n\n" for e in events)
        return httpx.Response(200, text=body, headers={"content-type": "text/event-stream"})

    chunks = list(_client(handler).chat.completions.create(
        model="gemini-3-flash", messages=PARALLEL_HISTORY[:2], stream=True))
    text = "".join(c.choices[0].delta.content or "" for c in chunks)
    assert text == "Hello"
    assert chunks[-1].choices[0].finish_reason == "stop"


VERIFY_URL = "https://accounts.google.com/signin/continue?sarp=1&plt=abc"
VERIFICATION_BODY = {"error": {"code": 403, "message": "Verify your account to continue.", "status": "PERMISSION_DENIED",
                               "details": [{"@type": "type.googleapis.com/google.rpc.ErrorInfo",
                                            "reason": "VALIDATION_REQUIRED",
                                            "metadata": {"validation_url": VERIFY_URL}}]}}


def test_account_needing_verification_switches_to_another_account():
    seen = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen.append(request.headers["authorization"])
        if request.headers["authorization"] == "Bearer tok-a":
            return httpx.Response(403, json=VERIFICATION_BODY)
        return httpx.Response(200, json={"response": _gemini_payload([{"text": "ok"}])})

    source, _rotator, state = _switching_accounts()
    flagged = []

    def verify_rotator(url):
        flagged.append(url)
        state["active"] += 1
        return True

    result = _client(handler, credential_source=source, verification_rotator=verify_rotator).chat.completions.create(
        model="gemini-3-flash", messages=PARALLEL_HISTORY[:2])
    assert result.choices[0].message.content == "ok"
    assert seen == ["Bearer tok-a", "Bearer tok-b"] and flagged == [VERIFY_URL]


@pytest.mark.parametrize("stream", [False, True])
def test_verification_link_reaches_the_user_without_retrying_other_endpoints(stream):
    hosts = []

    def handler(request: httpx.Request) -> httpx.Response:
        hosts.append(request.url.host)
        return httpx.Response(403, json=VERIFICATION_BODY)

    client = _client(handler, verification_rotator=lambda _url: False)
    with pytest.raises(GeminiAPIError) as exc_info:
        result = client.chat.completions.create(model="gemini-3-flash", messages=PARALLEL_HISTORY[:2], stream=stream)
        list(result) if stream else None
    assert exc_info.value.status_code == 403
    assert exc_info.value.code == "antigravity_verification_required"
    assert VERIFY_URL in str(exc_info.value)
    assert len(hosts) == 1


def test_antigravity_model_aliases_redirect_defunct_or_renamed_models():
    seen_models = []

    def handler(request: httpx.Request) -> httpx.Response:
        body = json.loads(request.content)
        seen_models.append(body["model"])
        return httpx.Response(200, json={"response": _gemini_payload([{"text": "ok"}])})

    client = _client(handler)
    client.chat.completions.create(model="gemini-4-argon", messages=PARALLEL_HISTORY[:2])
    client.chat.completions.create(model="claude-sonnet-5-5", messages=PARALLEL_HISTORY[:2])
    client.chat.completions.create(model="claude-opus-5-5-thinking", messages=PARALLEL_HISTORY[:2])
    client.chat.completions.create(model="gemini-3-pro-high", messages=PARALLEL_HISTORY[:2])
    client.chat.completions.create(model="gemini-3.8-flash-high", messages=PARALLEL_HISTORY[:2])
    client.chat.completions.create(model="gemini-3.8-flash-low", messages=PARALLEL_HISTORY[:2])

    assert seen_models == [
        "gemini-4-hydrogen-sonar",
        "claude-sonnet-4-6",
        "claude-opus-4-6-thinking",
        "gemini-3.1-pro-high",
        "gemini-3.8-flash-tiered",
        "gemini-3.8-flash-tiered",
    ]


def test_gemini_pro_tier_matches_flash_and_pro_tiers():
    from agent.antigravity_adapter import _gemini_pro_tier
    assert _gemini_pro_tier("gemini-3.1-pro-high") == "high"
    assert _gemini_pro_tier("gemini-3.1-pro-low") == "low"
    assert _gemini_pro_tier("gemini-3.6-flash-high") == "high"
    assert _gemini_pro_tier("gemini-3.6-flash-medium") == "medium"
    assert _gemini_pro_tier("gemini-3.6-flash-low") == "low"
    assert _gemini_pro_tier("gemini-3.8-flash-tiered") is None



def test_multi_account_rotation_mints_clean_session_id_and_project_id():
    seen_requests = []

    def handler(request: httpx.Request) -> httpx.Response:
        body = json.loads(request.content)
        seen_requests.append({
            "auth": request.headers["authorization"],
            "session_id": body["request"].get("sessionId"),
            "project": body.get("project"),
        })
        if request.headers["authorization"] == "Bearer tok-a":
            return httpx.Response(429, json=QUOTA_EXHAUSTED_BODY)
        return httpx.Response(200, json={"response": _gemini_payload([{"text": "ok"}])})

    source, rotator, state = _switching_accounts()
    client = _client(handler, credential_source=source, account_rotator=rotator)
    resp = client.chat.completions.create(model="gemini-3-flash", messages=PARALLEL_HISTORY[:2])
    assert resp.choices[0].message.content == "ok"
    assert len(seen_requests) == 2
    req_a, req_b = seen_requests
    assert req_a["auth"] == "Bearer tok-a"
    assert req_b["auth"] == "Bearer tok-b"
    assert req_a["project"] == "proj-0"
    assert req_b["project"] == "proj-1"
    # Session ID must be cleanly minted anew, never leaking the exhausted account's session
    assert req_a["session_id"] != req_b["session_id"]
    assert req_a["session_id"] and req_b["session_id"]


def test_classify_quota_error_parses_resets_in_from_message():
    from agent.antigravity_adapter import classify_quota_error
    raw_msg = (
        '{"error": {"code": 429, "status": "RESOURCE_EXHAUSTED", '
        '"message": "Gemini HTTP 429 (RESOURCE_EXHAUSTED): Individual quota reached. '
        'Please upgrade your subscription to increase your limits. Resets in 164h57m41s."}}'
    )
    is_exhausted, retry_after = classify_quota_error(raw_msg)
    assert is_exhausted is True
    assert retry_after == pytest.approx(164 * 3600 + 57 * 60 + 41)


def test_classify_quota_error_short_burst_limit_with_quota_exhausted_reason():
    from agent.antigravity_adapter import classify_quota_error
    short_burst = (
        '{"error": {"code": 429, "status": "RESOURCE_EXHAUSTED", '
        '"details": [{"@type": "type.googleapis.com/google.rpc.ErrorInfo", '
        '"reason": "QUOTA_EXHAUSTED", "metadata": {"quotaResetDelay": "5s"}}]}}'
    )
    is_exhausted, delay = classify_quota_error(short_burst)
    assert is_exhausted is False
    assert delay == 5.0


def test_classify_quota_error_standard_google_cloud_resource_exhausted():
    from agent.antigravity_adapter import classify_quota_error
    body = (
        '{"error": {"code": 429, "status": "RESOURCE_EXHAUSTED", '
        '"message": "Resource has been exhausted (e.g. check quota)."}}'
    )
    is_exhausted, delay = classify_quota_error(body)
    assert is_exhausted is True
    assert delay is None


def test_rotation_clears_throttle_backoff():
    from agent.antigravity_adapter import _AntiBanThrottle
    throttle = _AntiBanThrottle()
    throttle.throttled(429)
    assert throttle._backoff_level > 0
    assert throttle._backoff_until > 0

    throttle.clear_backoff()
    assert throttle._backoff_level == 0
    assert throttle._backoff_until == 0.0


def test_external_account_switch_mints_new_session_id():
    state = {"active": 0}
    accounts = [
        {"api_key": "tok-1", "project_id": "proj-1", "account_id": "id-1"},
        {"api_key": "tok-2", "project_id": "proj-2", "account_id": "id-2"},
    ]

    def source(force_refresh: bool = False):
        return dict(accounts[state["active"]])

    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, json={"response": _gemini_payload([{"text": "ok"}])})

    client = _client(handler, credential_source=source)
    client.chat.completions.create(model="gemini-3-flash", messages=PARALLEL_HISTORY[:2])
    first_session_id = client._session_id

    # Switch active account externally
    state["active"] = 1
    client.chat.completions.create(model="gemini-3-flash", messages=PARALLEL_HISTORY[:2])
    second_session_id = client._session_id

    assert first_session_id != second_session_id
    assert client.api_key == "tok-2"
    assert client._project_id == "proj-2"


def test_streaming_retries_on_connection_reset_10054_before_stream():
    call_count = 0

    def handler(request: httpx.Request) -> httpx.Response:
        nonlocal call_count
        call_count += 1
        if call_count == 1:
            raise httpx.ReadError("[Errno 10054] An existing connection was forcibly closed by the remote host")
        events = [{"response": _gemini_payload([{"text": "recovered"}]), "finish": "STOP"}]
        body = "".join(f"data: {json.dumps(e)}\n\n" for e in events)
        return httpx.Response(200, text=body, headers={"content-type": "text/event-stream"})

    client = _client(handler)
    chunks = list(client.chat.completions.create(model="gemini-3-flash", messages=PARALLEL_HISTORY[:2], stream=True))
    assert "".join(c.choices[0].delta.content or "" for c in chunks) == "recovered"
    assert call_count == 2


def test_streaming_falls_back_to_next_endpoint_when_first_endpoint_persistently_resets():
    hosts = []

    def handler(request: httpx.Request) -> httpx.Response:
        hosts.append(request.url.host)
        if "daily-cloudcode-pa" in request.url.host:
            raise httpx.ReadError("[Errno 10054] An existing connection was forcibly closed by the remote host")
        events = [{"response": _gemini_payload([{"text": "fallback_ok"}]), "finish": "STOP"}]
        body = "".join(f"data: {json.dumps(e)}\n\n" for e in events)
        return httpx.Response(200, text=body, headers={"content-type": "text/event-stream"})

    client = _client(handler)
    chunks = list(client.chat.completions.create(model="gemini-3-flash", messages=PARALLEL_HISTORY[:2], stream=True))
    assert "".join(c.choices[0].delta.content or "" for c in chunks) == "fallback_ok"
    # daily tried (1st attempt + 1 retry = 2), then fell back to prod (2nd in ANTIGRAVITY_INFERENCE_ENDPOINTS)
    assert hosts.count("daily-cloudcode-pa.sandbox.googleapis.com") == 2
    assert "cloudcode-pa.googleapis.com" in hosts


def test_antiban_throttle_serializes_concurrent_callers_with_min_spacing():
    import threading
    import time as _t
    from agent.antigravity_adapter import _AntiBanThrottle

    throttle = _AntiBanThrottle(max_rps=100.0, burst=5, min_spacing_ms=60.0)
    timestamps = []
    ts_lock = threading.Lock()
    barrier = threading.Barrier(3)

    def worker():
        barrier.wait()
        throttle.wait()
        with ts_lock:
            timestamps.append(_t.monotonic())

    threads = [threading.Thread(target=worker) for _ in range(3)]
    for th in threads:
        th.start()
    for th in threads:
        th.join(timeout=5.0)

    assert len(timestamps) == 3
    timestamps.sort()
    assert (timestamps[1] - timestamps[0]) >= 0.055
    assert (timestamps[2] - timestamps[1]) >= 0.055


def test_non_streaming_retries_on_connection_reset_10054():
    call_count = 0

    def handler(request: httpx.Request) -> httpx.Response:
        nonlocal call_count
        call_count += 1
        if call_count == 1:
            raise httpx.ReadError("[Errno 10054] An existing connection was forcibly closed by the remote host")
        return httpx.Response(200, json={"response": _gemini_payload([{"text": "recovered_sync"}])})

    client = _client(handler)
    resp = client.chat.completions.create(model="gemini-3-flash", messages=PARALLEL_HISTORY[:2], stream=False)
    assert resp.choices[0].message.content == "recovered_sync"
    assert call_count == 2


def test_gemini_38_tiered_alias_preserves_thinking_level():
    seen_requests = []

    def handler(request: httpx.Request) -> httpx.Response:
        body = json.loads(request.content)
        seen_requests.append(body)
        return httpx.Response(200, json={"response": _gemini_payload([{"text": "ok"}])})

    client = _client(handler)
    client.chat.completions.create(model="gemini-3.8-flash-high", messages=PARALLEL_HISTORY[:2])
    client.chat.completions.create(model="gemini-3.8-flash-low", messages=PARALLEL_HISTORY[:2])
    client.chat.completions.create(model="gemini-3.8-flash-tiered", messages=PARALLEL_HISTORY[:2])

    assert seen_requests[0]["model"] == "gemini-3.8-flash-tiered"
    assert seen_requests[0]["request"]["generationConfig"]["thinkingConfig"]["thinkingLevel"] == "high"

    assert seen_requests[1]["model"] == "gemini-3.8-flash-tiered"
    assert seen_requests[1]["request"]["generationConfig"]["thinkingConfig"]["thinkingLevel"] == "low"

    assert seen_requests[2]["model"] == "gemini-3.8-flash-tiered"
    assert seen_requests[2]["request"]["generationConfig"]["thinkingConfig"]["thinkingLevel"] == "medium"


def test_system_instruction_folded_into_contents():
    # Verify that systemInstruction is removed from request and folded into first user content
    # to avoid Google's Cloud Code PA 429 RESOURCE_EXHAUSTED buffer limit.
    raw_req = build_gemini_request(
        messages=[
            {"role": "system", "content": "System prompt text."},
            {"role": "user", "content": "User question."},
        ]
    )
    assert "systemInstruction" in raw_req

    adapted = adapt_request_for_model(raw_req, "gemini-3.8-flash-tiered")
    assert "systemInstruction" not in adapted
    first_turn = adapted["contents"][0]
    assert first_turn["role"] == "user"
    assert "[System Instructions]\nSystem prompt text.\n\nUser question." in first_turn["parts"][0]["text"]

    # Also test for Claude model
    adapted_claude = adapt_request_for_model(raw_req, "claude-sonnet-4-6")
    assert "systemInstruction" not in adapted_claude
    assert "[System Instructions]\nSystem prompt text.\n\nUser question." in adapted_claude["contents"][0]["parts"][0]["text"]


def test_system_instruction_folded_when_no_user_turn():
    raw_req = {
        "systemInstruction": {"role": "system", "parts": [{"text": "Global sys prompt"}]},
        "contents": [],
    }
    adapted = adapt_request_for_model(raw_req, "gemini-3-flash")
    assert "systemInstruction" not in adapted
    assert len(adapted["contents"]) == 1
    assert adapted["contents"][0]["role"] == "user"
    assert adapted["contents"][0]["parts"][0]["text"] == "[System Instructions]\nGlobal sys prompt"


def test_gemini_38_thinking_disabled_sets_zero_budget():
    raw_req = {
        "contents": [{"role": "user", "parts": [{"text": "Hello"}]}],
    }
    # Disabled via includeThoughts=False
    adapted = adapt_request_for_model(raw_req, "gemini-3.8-flash-tiered", thinking_config={"includeThoughts": False})
    t_cfg = adapted["generationConfig"]["thinkingConfig"]
    assert t_cfg["includeThoughts"] is False
    assert t_cfg["thinkingBudget"] == 0
    assert "thinkingLevel" not in t_cfg

    # Disabled via thinkingLevel="off"
    adapted_off = adapt_request_for_model(raw_req, "gemini-3.8-flash-tiered", thinking_config={"thinkingLevel": "off"})
    t_cfg_off = adapted_off["generationConfig"]["thinkingConfig"]
    assert t_cfg_off["includeThoughts"] is False
    assert t_cfg_off["thinkingBudget"] == 0
    assert "thinkingLevel" not in t_cfg_off


def test_gemini_4_hydrogen_sonar_aliasing():
    from agent.antigravity_adapter import ANTIGRAVITY_MODEL_ALIASES
    assert ANTIGRAVITY_MODEL_ALIASES["gemini-4"] == "gemini-4-hydrogen-sonar"
    assert ANTIGRAVITY_MODEL_ALIASES["gemini-4-argon"] == "gemini-4-hydrogen-sonar"
    assert ANTIGRAVITY_MODEL_ALIASES["hydrogen-sonar"] == "gemini-4-hydrogen-sonar"


def test_is_account_disabled_error_patterns():
    from agent.antigravity_adapter import is_account_disabled_error

    body = json.dumps({
        "error": {
            "code": 403,
            "message": "This service has been disabled in this account for violation of Terms of Service. Please submit an appeal to continue using this product.",
            "status": "PERMISSION_DENIED",
        }
    })
    assert is_account_disabled_error(body) is True

    body_suspended = json.dumps({
        "error": {"code": 403, "message": "The account has been suspended."}
    })
    assert is_account_disabled_error(body_suspended) is True

    body_other = json.dumps({
        "error": {"code": 403, "message": "The caller does not have permission."}
    })
    assert is_account_disabled_error(body_other) is False


def test_is_connection_reset_patterns():
    from agent.antigravity_adapter import is_connection_reset

    assert is_connection_reset(ConnectionResetError(10054, "reset")) is True
    assert is_connection_reset(httpx.ReadError("[Errno 10054] An existing connection was forcibly closed by the remote host")) is True
    assert is_connection_reset(httpx.RemoteProtocolError("peer closed connection without sending complete message body")) is True
    assert is_connection_reset(ValueError("other")) is False


def test_streaming_rotates_account_when_account_disabled_tos_violation():
    switched_accounts = []
    disabled_body = json.dumps({
        "error": {
            "code": 403,
            "message": "This service has been disabled in this account for violation of Terms of Service. Please submit an appeal to continue using this product.",
            "status": "PERMISSION_DENIED",
        }
    })

    def fake_disabled_rotator(msg: str) -> bool:
        switched_accounts.append("rotated")
        return True

    call_count = 0

    def handler(request: httpx.Request) -> httpx.Response:
        nonlocal call_count
        call_count += 1
        if call_count == 1:
            return httpx.Response(403, text=disabled_body, headers={"content-type": "application/json"})
        events = [{"response": _gemini_payload([{"text": "from_second_account"}]), "finish": "STOP"}]
        body = "".join(f"data: {json.dumps(e)}\n\n" for e in events)
        return httpx.Response(200, text=body, headers={"content-type": "text/event-stream"})

    client = _client(handler, disabled_rotator=fake_disabled_rotator)
    chunks = list(client.chat.completions.create(model="gemini-3-flash", messages=PARALLEL_HISTORY[:2], stream=True))
    assert "".join(c.choices[0].delta.content or "" for c in chunks) == "from_second_account"
    assert switched_accounts == ["rotated"]
    assert call_count == 2


def test_streaming_raises_account_disabled_when_no_other_account():
    disabled_body = json.dumps({
        "error": {
            "code": 403,
            "message": "This service has been disabled in this account for violation of Terms of Service. Please submit an appeal to continue using this product.",
            "status": "PERMISSION_DENIED",
        }
    })

    def fake_disabled_rotator(msg: str) -> bool:
        return False  # No other account available

    call_count = 0

    def handler(request: httpx.Request) -> httpx.Response:
        nonlocal call_count
        call_count += 1
        return httpx.Response(403, text=disabled_body, headers={"content-type": "application/json"})

    client = _client(handler, disabled_rotator=fake_disabled_rotator)
    with pytest.raises(GeminiAPIError) as exc_info:
        list(client.chat.completions.create(model="gemini-3-flash", messages=PARALLEL_HISTORY[:2], stream=True))

    assert "disabled in this account" in str(exc_info.value)
    # Crucially, it did NOT fall through to other endpoints with the disabled account:
    assert call_count == 1


def test_streaming_preserves_api_error_when_fallback_endpoint_resets_connection():
    calls = []

    def handler(request: httpx.Request) -> httpx.Response:
        calls.append(request.url.host)
        if "daily-cloudcode-pa" in request.url.host:
            return httpx.Response(503, text='{"error": {"code": 503, "message": "Backend temporarily unavailable"}}')
        raise httpx.ReadError("[Errno 10054] An existing connection was forcibly closed by the remote host")

    client = _client(handler)
    with pytest.raises(GeminiAPIError) as exc_info:
        list(client.chat.completions.create(model="gemini-3-flash", messages=PARALLEL_HISTORY[:2], stream=True))

    assert "Backend temporarily unavailable" in str(exc_info.value) or "HTTP 503" in str(exc_info.value)


def test_streaming_fails_fast_when_stream_interrupted_after_yielding():
    def handler(request: httpx.Request) -> httpx.Response:
        def stream_content():
            events = [{"response": _gemini_payload([{"text": "start_chunk"}]), "finish": ""}]
            yield "".join(f"data: {json.dumps(e)}\n\n" for e in events).encode("utf-8")
            raise httpx.ReadError("[Errno 10054] An existing connection was forcibly closed by the remote host")

        return httpx.Response(200, content=stream_content(), headers={"content-type": "text/event-stream"})

    client = _client(handler)
    chunks = []
    with pytest.raises(GeminiAPIError) as exc_info:
        for chunk in client.chat.completions.create(model="gemini-3-flash", messages=PARALLEL_HISTORY[:2], stream=True):
            chunks.append(chunk)

    assert len(chunks) >= 1
    assert chunks[0].choices[0].delta.content == "start_chunk"
    assert "interrupted" in str(exc_info.value).lower()



