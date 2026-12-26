"""skills/social-media/social-posting/scripts/social.py against a fake HTTP layer."""

from __future__ import annotations

import json
import sys
from pathlib import Path
from unittest.mock import patch

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "skills" / "social-media" / "social-posting" / "scripts"))

import social

ENV = {n: "value" for cls in social.NETWORKS.values() for n in cls.env}


def run(capsys, *argv, answers=None, env=ENV):
    """Run the CLI; ``answers`` maps a URL fragment to a reply. Returns (exit code, output, calls)."""
    calls = []

    def http(method, url, **kw):
        calls.append((method, url, kw))
        for fragment, answer in (answers or {}).items():
            if fragment in url:
                if isinstance(answer, Exception):
                    raise answer
                return answer if isinstance(answer, tuple) else (answer, {})
        return {}, {}

    with patch.dict("os.environ", env, clear=True), patch.object(social, "http", http), patch.object(social.time, "sleep"):
        code = social.main(list(argv))
    return code, json.loads(capsys.readouterr().out), calls


SESSION = {"createSession": {"did": "did:plc:me", "accessJwt": "jwt"}, "createRecord": {"uri": "at://did:plc:me/app.bsky.feed.post/abc"}}


def test_bluesky_facets_count_bytes_not_characters():
    text = "é 🎉 see https://a.example/x. #news"
    facets = social.bluesky_facets(text)
    shown = [text.encode()[f["index"]["byteStart"]:f["index"]["byteEnd"]].decode() for f in facets]
    assert shown == ["https://a.example/x", "#news"]


def test_bluesky_reply_keeps_the_thread_root(capsys):
    root = {"uri": "at://root", "cid": "r"}
    code, out, calls = run(capsys, "reply", "bluesky", "https://bsky.app/profile/dana.example/post/p1", "--text", "thanks", answers={
        **SESSION, "resolveHandle": {"did": "did:plc:dana"},
        "getPosts": {"posts": [{"uri": "at://did:plc:dana/app.bsky.feed.post/p1", "cid": "c", "record": {"reply": {"root": root}}}]}})
    assert code == 0 and out["bluesky"]["url"].endswith("/post/abc")
    record = calls[-1][2]["body"]["record"]
    assert record["reply"]["root"] == root and record["reply"]["parent"]["cid"] == "c"


def test_nothing_is_sent_when_one_network_would_refuse_the_length(capsys):
    code, out, calls = run(capsys, "post", "mastodon,bluesky", "--text", "x" * 301)
    assert code == 2 and "Nothing was sent" in out["error"] and not calls


def test_one_failing_network_is_reported_beside_the_ones_that_worked(capsys):
    code, out, _ = run(capsys, "post", "bluesky,mastodon", "--text", "hi",
                       answers={**SESSION, "v1/statuses": social.SocialError("mastodon said no")})
    assert code == 1 and out["bluesky"]["id"] and out["mastodon"] == {"error": "mastodon said no"}


def test_mastodon_reply_mentions_the_author(capsys):
    _, _, calls = run(capsys, "reply", "mastodon", "https://m.example/@dana/42", "--text", "thanks", answers={"v1/statuses/42": {"account": {"acct": "dana"}}})
    form = calls[-1][2]["form"]
    assert form == {"status": "@dana thanks", "in_reply_to_id": "42"}


def test_instagram_publishes_only_after_the_container_is_ready(capsys):
    states = iter(["IN_PROGRESS", "FINISHED"])
    calls = []

    def http(method, url, **kw):
        calls.append(url.rsplit("/", 1)[-1])
        if url.endswith("/me/media"):
            return {"id": "box"}, {}
        return ({"status_code": next(states)} if url.endswith("/box") else {"id": "done"}), {}

    with patch.dict("os.environ", ENV, clear=True), patch.object(social, "http", http), patch.object(social.time, "sleep"):
        assert social.main(["post", "instagram", "--text", "hi", "--image", "https://a.example/x.jpg"]) == 0
    assert calls == ["media", "box", "box", "media_publish"]


def test_instagram_refuses_a_local_file(capsys):
    code, out, calls = run(capsys, "post", "instagram", "--text", "hi", "--image", "C:/x.jpg")
    assert code == 1 and "https://" in out["instagram"]["error"] and not calls


def test_linkedin_escapes_markup_and_returns_the_header_id(capsys):
    _, out, calls = run(capsys, "post", "linkedin", "--text", "New (beta) #launch",
                        answers={"userinfo": {"sub": "u1"}, "rest/posts": ({}, {"x-restli-id": "urn:li:share:1"})})
    assert calls[-1][2]["body"]["commentary"] == r"New \(beta\) #launch"
    assert calls[-1][2]["body"]["author"] == "urn:li:person:u1" and out["linkedin"]["id"] == "urn:li:share:1"


def test_devto_stays_a_draft_unless_told_to_publish(capsys):
    for extra, published in (([], False), (["--publish"], True)):
        _, _, calls = run(capsys, "post", "devto", "--title", "T", "--text", "body", *extra, answers={"articles": {"id": 1}})
        assert calls[-1][2]["body"]["article"]["published"] is published


def test_missing_keys_are_named_and_never_sent(capsys):
    code, out, calls = run(capsys, "recent", "threads", env={})
    assert code == 1 and "THREADS_ACCESS_TOKEN" in out["threads"]["error"] and not calls


def test_http_errors_do_not_leak_the_token_in_the_address():
    import urllib.error

    with patch("urllib.request.urlopen", side_effect=urllib.error.URLError("refused")):
        with pytest.raises(social.SocialError) as err:
            social.http("GET", "https://graph.threads.com/v1.0/me", params={"access_token": "SECRET"})
    assert "SECRET" not in str(err.value) and "graph.threads.com" in str(err.value)
