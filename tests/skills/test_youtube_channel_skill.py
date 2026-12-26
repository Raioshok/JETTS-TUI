"""skills/social-media/youtube-channel/scripts/youtube_channel.py: a fake YouTube on localhost."""

from __future__ import annotations

import json
import sys
import threading
import time
import urllib.parse
import urllib.request
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path
from unittest.mock import patch

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "skills" / "social-media" / "youtube-channel" / "scripts"))

import youtube_channel as yt


@pytest.fixture
def signed_in(tmp_path, monkeypatch):
    monkeypatch.setenv("JETTSTUI_HOME", str(tmp_path))
    yt.save_token({"client_id": "c", "client_secret": "s", "refresh_token": "r", "access_token": "a", "expires_at": time.time() + 3600})
    return tmp_path


def run(capsys, *argv, answers):
    calls = []

    def request(method, url, **kw):
        calls.append((method, url, kw))
        answer = answers[url.rsplit("/", 1)[-1]]
        return (answer(kw) if callable(answer) else answer), {}

    with patch.object(yt, "request", request):
        code = yt.main(list(argv))
    return code, json.loads(capsys.readouterr().out), calls


def comment(cid, author, replies=()):
    def snippet(who):
        return {"snippet": {"authorChannelId": {"value": who}, "authorDisplayName": who, "textDisplay": "hi", "likeCount": 0, "publishedAt": "2026-01-01"}}
    return {"snippet": {"topLevelComment": {"id": cid, **snippet(author)}, "videoId": "v", "totalReplyCount": len(replies)},
            "replies": {"comments": [snippet(r) for r in replies]}}


def test_unanswered_leaves_out_answered_and_own_comments(signed_in, capsys):
    rows = [comment("open", "fan"), comment("done", "fan", ["me"]), comment("mine", "me"), comment("chatter", "fan", ["other"])]
    _, out, _ = run(capsys, "comments", "--unanswered", answers={"channels": {"items": [{"id": "me"}]}, "commentThreads": {"items": rows}})
    assert [c["id"] for c in out] == ["open", "chatter"]


def test_update_keeps_what_was_not_changed(signed_in, capsys):
    old = {"snippet": {"title": "Old", "description": "Keep me", "tags": ["a"], "categoryId": "10"},
           "status": {"privacyStatus": "public", "embeddable": False, "uploadStatus": "processed"}}
    seen = []

    def videos(kw):
        if "body" not in kw:
            return {"items": [old]}
        seen.append(kw["body"])
        return {"id": "v", **kw["body"]}

    run(capsys, "update", "v", "--title", "New", answers={"videos": videos})
    assert seen[0]["snippet"] == {"title": "New", "description": "Keep me", "tags": ["a"], "categoryId": "10"}
    assert seen[0]["status"] == {"privacyStatus": "public", "embeddable": False}


def test_feed_is_recent_and_newest_first_and_skips_empty_channels(signed_in, capsys):
    today = time.strftime("%Y-%m-%d")

    def uploads(kw):
        if kw["params"]["playlistId"] == "UUempty":
            raise yt.YouTubeError("YouTube answered 404 (playlistNotFound)")
        return {"items": [{"snippet": {"channelTitle": "A", "title": at}, "contentDetails": {"videoId": at, "videoPublishedAt": at}}
                          for at in ("2001-01-01T00:00:00Z", f"{today}T01:00:00Z", f"{today}T02:00:00Z")]}

    subs = {"items": [{"snippet": {"resourceId": {"channelId": c}}} for c in ("UCempty", "UCa")]}
    _, out, _ = run(capsys, "feed", answers={"subscriptions": subs, "playlistItems": uploads})
    assert [v["title"] for v in out] == [f"{today}T02:00:00Z", f"{today}T01:00:00Z"]


def test_an_expired_token_is_refreshed_once_and_saved(signed_in):
    yt.save_token({**json.loads(yt.token_path().read_text()), "expires_at": 0})
    with patch.object(yt, "request", return_value=({"access_token": "new", "expires_in": 3600}, {})) as request:
        assert yt.access_token() == yt.access_token() == "new"
    assert request.call_count == 1 and json.loads(yt.token_path().read_text())["refresh_token"] == "r"


def test_upload_is_private_by_default_and_resumes_after_a_failure(signed_in, tmp_path, monkeypatch, capsys):
    monkeypatch.setattr(yt, "CHUNK", 256 * 1024)
    monkeypatch.setattr(yt.time, "sleep", lambda _: None)
    data = bytes(range(256)) * 2500  # 640,000 bytes: three chunks
    video = tmp_path / "v.mp4"
    video.write_bytes(data)
    got, meta, fail = bytearray(), {}, [True]

    class YouTube(BaseHTTPRequestHandler):
        def log_message(self, *_):
            pass

        def do_POST(self):  # noqa: N802
            meta.update(json.loads(self.rfile.read(int(self.headers["Content-Length"]))))
            self.send_response(200)
            self.send_header("Location", f"http://127.0.0.1:{self.server.server_port}/session")
            self.send_header("Content-Length", "0")
            self.end_headers()

        def do_PUT(self):  # noqa: N802
            body = self.rfile.read(int(self.headers["Content-Length"]))
            start = int(self.headers["Content-Range"].split()[1].split("-")[0])
            if start and fail and fail.pop():
                self.send_response(503)
                self.send_header("Content-Length", "0")
                self.end_headers()
                return
            assert start == len(got)
            got.extend(body)
            done = len(got) == len(data)
            reply = json.dumps({"id": "vid", "status": meta["status"]}).encode() if done else b""
            self.send_response(200 if done else 308)
            if not done:
                self.send_header("Range", f"bytes=0-{len(got) - 1}")
            self.send_header("Content-Length", str(len(reply)))
            self.end_headers()
            self.wfile.write(reply)

    server = HTTPServer(("127.0.0.1", 0), YouTube)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    try:
        monkeypatch.setattr(yt, "UPLOAD", f"http://127.0.0.1:{server.server_port}/upload")
        assert yt.main(["upload", str(video), "--title", "T"]) == 0
    finally:
        server.shutdown()
        server.server_close()
    out = json.loads(capsys.readouterr().out)
    assert bytes(got) == data and out["privacy"] == "private" and meta["snippet"]["title"] == "T"


def test_sign_in_ignores_a_request_with_the_wrong_state(tmp_path, monkeypatch, capsys):
    monkeypatch.setenv("JETTSTUI_HOME", str(tmp_path))
    secret = tmp_path / "client.json"
    secret.write_text(json.dumps({"installed": {"client_id": "c", "client_secret": "s"}}))

    def browser(url):
        query = dict(urllib.parse.parse_qsl(urllib.parse.urlsplit(url).query))

        def visit():
            for state, code in (("forged", "evil"), (query["state"], "good")):
                try:
                    urllib.request.urlopen(f"{query['redirect_uri']}/?{urllib.parse.urlencode({'state': state, 'code': code})}").read()
                except urllib.error.HTTPError:
                    pass
        threading.Thread(target=visit, daemon=True).start()

    def request(method, url, **kw):
        if url == yt.TOKEN_URL:
            assert kw["form"]["code"] == "good"
            return {"access_token": "a", "refresh_token": "r", "expires_in": 3600}, {}
        return {"items": [{"id": "me", "snippet": {"title": "My channel"}, "statistics": {}}]}, {}

    monkeypatch.setattr(yt.webbrowser, "open", browser)
    monkeypatch.setattr(yt, "request", request)
    assert yt.main(["auth", "--client-secret", str(secret), "--timeout", "20"]) == 0
    printed = capsys.readouterr()
    assert json.loads(printed.out)["title"] == "My channel" and yt.token_path().is_file()
    assert "good" not in printed.out + printed.err
