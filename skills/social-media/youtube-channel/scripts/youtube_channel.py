#!/usr/bin/env python3
"""Manage the user's own YouTube channel through the official API (stdlib only).

Read:   status | channel | videos | comments | subscriptions | feed | playlists | analytics
Change: upload | update | thumbnail | reply | moderate | delete | subscribe | unsubscribe | playlist-add
Setup:  auth --client-secret FILE | signout

The verb always comes first: JettsTUI asks the user before every change.
Output is JSON; tokens are never printed.
"""

from __future__ import annotations

import argparse
import base64
import hashlib
import json
import mimetypes
import os
import re
import secrets
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
import webbrowser
from datetime import date, timedelta
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path
from typing import Any, Dict, List, Optional

for _stream in (sys.stdout, sys.stderr):  # Windows consoles default to a legacy codepage
    if hasattr(_stream, "reconfigure"):
        _stream.reconfigure(encoding="utf-8")

API = "https://www.googleapis.com/youtube/v3"
UPLOAD = "https://www.googleapis.com/upload/youtube/v3"
ANALYTICS = "https://youtubeanalytics.googleapis.com/v2/reports"
TOKEN_URL = "https://oauth2.googleapis.com/token"
SCOPES = ("https://www.googleapis.com/auth/youtube.force-ssl",
          "https://www.googleapis.com/auth/youtube.upload",
          "https://www.googleapis.com/auth/yt-analytics.readonly")
CHUNK = 8 * 1024 * 1024  # a multiple of 256 KiB, as the resumable protocol requires


class YouTubeError(Exception):
    """A problem the user can act on; the message is shown as is."""


def token_path() -> Path:
    home = os.environ.get("JETTSTUI_HOME", "").strip()
    return (Path(home) if home else Path.home() / ".jettstui") / "youtube_token.json"


def save_token(data: Dict[str, Any]) -> None:
    path = token_path()
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(".tmp")
    # Created private, so the refresh token is never readable by others.
    fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(fd, "w", encoding="utf-8") as f:
        json.dump(data, f)
    os.replace(tmp, path)


def explain(exc: urllib.error.HTTPError) -> str:
    raw = exc.read().decode("utf-8", "replace")
    try:
        error = json.loads(raw)["error"]
    except (ValueError, KeyError, TypeError):
        return f"YouTube answered {exc.code}: {raw[:300]}"
    if isinstance(error, str):  # the token endpoint
        if error == "invalid_grant":
            return "the YouTube sign-in expired or was removed; run auth again"
        return f"Google sign-in failed: {error}"
    reason = ((error.get("errors") or [{}])[0]).get("reason", "")
    if reason == "quotaExceeded":
        return "today's YouTube API quota is used up; it resets at midnight Pacific time"
    return f"YouTube answered {exc.code} ({reason or 'error'}): {re.sub(r'<[^>]+>', '', error.get('message', ''))[:300]}"


def request(method: str, url: str, *, params: Optional[Dict[str, Any]] = None, body: Any = None,
            form: Optional[Dict[str, str]] = None, data: Optional[bytes] = None,
            headers: Optional[Dict[str, str]] = None, auth: bool = True) -> tuple:
    headers = dict(headers or {})
    if auth:
        headers["Authorization"] = f"Bearer {access_token()}"
    if params:
        url += "?" + urllib.parse.urlencode({k: v for k, v in params.items() if v not in (None, "")})
    if body is not None:
        data = json.dumps(body).encode()
        headers["Content-Type"] = "application/json; charset=UTF-8"
    elif form is not None:
        data = urllib.parse.urlencode(form).encode()
    elif data is None and method == "POST":
        data = b""
    try:
        with urllib.request.urlopen(urllib.request.Request(url, data=data, method=method, headers=headers), timeout=120) as r:
            raw = r.read()
            return (json.loads(raw) if raw.strip() else {}), r.headers
    except urllib.error.HTTPError as exc:
        raise YouTubeError(explain(exc)) from None
    except urllib.error.URLError as exc:
        raise YouTubeError(f"could not reach YouTube: {exc.reason}") from None


def access_token() -> str:
    try:
        saved = json.loads(token_path().read_text(encoding="utf-8"))
    except (OSError, ValueError):
        raise YouTubeError("not connected; the user has to run auth first") from None
    if saved.get("expires_at", 0) > time.time() + 60:
        return saved["access_token"]
    fresh, _ = request("POST", TOKEN_URL, auth=False, form={
        "client_id": saved["client_id"], "client_secret": saved["client_secret"],
        "refresh_token": saved["refresh_token"], "grant_type": "refresh_token"})
    saved.update(access_token=fresh["access_token"], expires_at=time.time() + fresh.get("expires_in", 3600))
    save_token(saved)
    return saved["access_token"]


def cmd_auth(args: argparse.Namespace) -> Any:
    try:
        client = json.loads(Path(args.client_secret).expanduser().read_text(encoding="utf-8"))["installed"]
    except (OSError, ValueError, KeyError):
        raise YouTubeError("that is not a client secret file for a 'Desktop app' OAuth client") from None
    state, verifier = secrets.token_urlsafe(24), secrets.token_urlsafe(64)
    answer: Dict[str, str] = {}

    class Handler(BaseHTTPRequestHandler):
        def do_GET(self) -> None:  # noqa: N802
            query = dict(urllib.parse.parse_qsl(urllib.parse.urlsplit(self.path).query))
            ours = secrets.compare_digest(query.get("state", ""), state)
            if ours:
                answer.update(query)
            self.send_response(200 if ours else 400)
            self.send_header("Content-Type", "text/plain; charset=utf-8")
            self.end_headers()
            self.wfile.write(b"You can close this tab and go back to JettsTUI." if ours else b"Unknown request.")

        def log_message(self, *_: Any) -> None:  # the request line holds the one-time code
            pass

    with HTTPServer(("127.0.0.1", 0), Handler) as server:
        server.timeout = 1
        redirect = f"http://127.0.0.1:{server.server_port}"
        challenge = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).rstrip(b"=").decode()
        url = "https://accounts.google.com/o/oauth2/v2/auth?" + urllib.parse.urlencode({
            "client_id": client["client_id"], "redirect_uri": redirect, "response_type": "code",
            "scope": " ".join(SCOPES), "access_type": "offline", "prompt": "consent", "state": state,
            "code_challenge": challenge, "code_challenge_method": "S256"})
        print(f"Open this address and choose the channel to connect:\n{url}", file=sys.stderr, flush=True)
        webbrowser.open(url)
        deadline = time.monotonic() + args.timeout
        while not answer and time.monotonic() < deadline:
            server.handle_request()
    if "code" not in answer:
        raise YouTubeError("sign-in was not finished" + (f": {answer['error']}" if "error" in answer else " in time"))
    token, _ = request("POST", TOKEN_URL, auth=False, form={
        "client_id": client["client_id"], "client_secret": client["client_secret"], "code": answer["code"],
        "code_verifier": verifier, "redirect_uri": redirect, "grant_type": "authorization_code"})
    if "refresh_token" not in token:
        raise YouTubeError("Google sent no refresh token; remove the app at https://myaccount.google.com/permissions and try again")
    save_token({"client_id": client["client_id"], "client_secret": client["client_secret"],
                "refresh_token": token["refresh_token"], "access_token": token["access_token"],
                "expires_at": time.time() + token.get("expires_in", 3600)})
    return cmd_channel(args)


def cmd_signout(_: argparse.Namespace) -> Any:
    token_path().unlink(missing_ok=True)
    return {"connected": False, "also": "remove access at https://myaccount.google.com/permissions"}


def cmd_status(_: argparse.Namespace) -> Any:
    if not token_path().exists():
        return {"connected": False}
    return {"connected": True, "channel": my_channel("snippet")["snippet"]["title"]}


def my_channel(part: str) -> Dict[str, Any]:
    items = request("GET", f"{API}/channels", params={"part": part, "mine": "true"})[0].get("items")
    if not items:
        raise YouTubeError("this Google account has no YouTube channel")
    return items[0]


def cmd_channel(_: argparse.Namespace) -> Any:
    c = my_channel("snippet,statistics")
    return {"id": c["id"], "title": c["snippet"]["title"], "description": c["snippet"].get("description", ""), **c["statistics"]}


def pages(resource: str, limit: int, **params: Any) -> List[Dict[str, Any]]:
    items: List[Dict[str, Any]] = []
    page = None
    while len(items) < limit:
        got, _ = request("GET", f"{API}/{resource}", params={**params, "maxResults": min(50, limit - len(items)), "pageToken": page})
        items += got.get("items", [])
        page = got.get("nextPageToken")
        if not page:
            break
    return items[:limit]


def recent_uploads(channel: Dict[str, Any], limit: int) -> List[str]:
    playlist = channel["contentDetails"]["relatedPlaylists"]["uploads"]
    return [i["contentDetails"]["videoId"] for i in pages("playlistItems", limit, part="contentDetails", playlistId=playlist)]


def cmd_videos(args: argparse.Namespace) -> Any:
    ids = recent_uploads(my_channel("contentDetails"), args.limit)
    out = []
    for start in range(0, len(ids), 50):
        got, _ = request("GET", f"{API}/videos", params={"part": "snippet,statistics,status", "id": ",".join(ids[start:start + 50])})
        out += [{"id": v["id"], "title": v["snippet"]["title"], "published": v["snippet"]["publishedAt"],
                 "privacy": v["status"]["privacyStatus"], "scheduled": v["status"].get("publishAt"), **v["statistics"]}
                for v in got.get("items", [])]
    return out


def cmd_comments(args: argparse.Namespace) -> Any:
    me = my_channel("id")["id"]
    where = {"videoId": args.video} if args.video else {"allThreadsRelatedToChannelId": me}
    out = []
    for t in pages("commentThreads", args.limit, part="snippet,replies", order="time", textFormat="plainText",
                   moderationStatus=args.status, **where):
        top = t["snippet"]["topLevelComment"]
        s = top["snippet"]
        # `replies` holds at most five of them, so this can only miss, never invent, an answer.
        answered = any((r["snippet"].get("authorChannelId") or {}).get("value") == me
                       for r in (t.get("replies") or {}).get("comments", []))
        if args.unanswered and (answered or (s.get("authorChannelId") or {}).get("value") == me):
            continue
        out.append({"id": top["id"], "video": t["snippet"].get("videoId"), "author": s["authorDisplayName"],
                    "text": s["textDisplay"], "likes": s["likeCount"], "at": s["publishedAt"],
                    "replies": t["snippet"]["totalReplyCount"], "answered": answered})
    return out


def cmd_reply(args: argparse.Namespace) -> Any:
    made, _ = request("POST", f"{API}/comments", params={"part": "snippet"},
                      body={"snippet": {"parentId": args.comment, "textOriginal": args.text}})
    return {"id": made["id"], "text": made["snippet"]["textOriginal"]}


def cmd_moderate(args: argparse.Namespace) -> Any:
    request("POST", f"{API}/comments/setModerationStatus", params={"id": args.comment, "moderationStatus": args.status})
    return {"id": args.comment, "status": args.status}


def cmd_subscriptions(args: argparse.Namespace) -> Any:
    return [{"subscription": s["id"], "channel": s["snippet"]["resourceId"]["channelId"], "title": s["snippet"]["title"],
             "new_videos": s["contentDetails"]["newItemCount"]}
            for s in pages("subscriptions", args.limit, part="snippet,contentDetails", mine="true", order=args.order)]


def cmd_feed(args: argparse.Namespace) -> Any:
    """New videos from the subscribed channels, newest first."""
    since = (date.today() - timedelta(days=args.days)).isoformat()
    channels = [s["snippet"]["resourceId"]["channelId"]
                for s in pages("subscriptions", args.channels, part="snippet", mine="true", order="unread")]
    found = []
    for channel in channels:
        # An "UU…" playlist is that channel's uploads, so no extra lookup is needed.
        try:
            items = pages("playlistItems", 5, part="snippet,contentDetails", playlistId="UU" + channel[2:])
        except YouTubeError as exc:
            if "404" in str(exc):  # the channel has no uploads
                continue
            raise
        found += [{"channel": i["snippet"]["channelTitle"], "title": i["snippet"]["title"],
                   "url": f"https://www.youtube.com/watch?v={i['contentDetails']['videoId']}",
                   "at": i["contentDetails"].get("videoPublishedAt", "")}
                  for i in items if i["contentDetails"].get("videoPublishedAt", "") >= since]
    return sorted(found, key=lambda v: v["at"], reverse=True)


def cmd_subscribe(args: argparse.Namespace) -> Any:
    made, _ = request("POST", f"{API}/subscriptions", params={"part": "snippet"}, body={
        "snippet": {"resourceId": {"kind": "youtube#channel", "channelId": args.channel}}})
    return {"subscription": made["id"], "title": made["snippet"]["title"]}


def cmd_unsubscribe(args: argparse.Namespace) -> Any:
    request("DELETE", f"{API}/subscriptions", params={"id": args.subscription})
    return {"unsubscribed": args.subscription}


def cmd_playlists(args: argparse.Namespace) -> Any:
    return [{"id": p["id"], "title": p["snippet"]["title"], "videos": p["contentDetails"]["itemCount"]}
            for p in pages("playlists", args.limit, part="snippet,contentDetails", mine="true")]


def cmd_playlist_add(args: argparse.Namespace) -> Any:
    made, _ = request("POST", f"{API}/playlistItems", params={"part": "snippet"}, body={"snippet": {
        "playlistId": args.playlist, "resourceId": {"kind": "youtube#video", "videoId": args.video}}})
    return {"item": made["id"]}


def cmd_analytics(args: argparse.Namespace) -> Any:
    end = date.today()
    params = {"ids": "channel==MINE", "startDate": (end - timedelta(days=args.days)).isoformat(), "endDate": end.isoformat(),
              "metrics": "views,estimatedMinutesWatched,averageViewDuration,likes,comments,subscribersGained,subscribersLost"}
    if args.by == "video":
        params.update(dimensions="video", sort="-views", maxResults=args.limit)
    elif args.by == "day":
        params.update(dimensions="day", sort="day")
    got, _ = request("GET", ANALYTICS, params=params)
    names = [c["name"] for c in got.get("columnHeaders", [])]
    return [dict(zip(names, row)) for row in got.get("rows") or []]


def privacy(args: argparse.Namespace) -> Dict[str, Any]:
    if args.publish_at:  # YouTube only schedules private videos
        return {"privacyStatus": "private", "publishAt": args.publish_at}
    return {"privacyStatus": args.privacy} if args.privacy else {}


def cmd_upload(args: argparse.Namespace) -> Any:
    file = Path(args.file).expanduser()
    if not file.is_file():
        raise YouTubeError(f"no such video: {args.file}")
    size, mime = file.stat().st_size, mimetypes.guess_type(file.name)[0] or "application/octet-stream"
    body = {"snippet": {"title": args.title, "description": args.description or "", "categoryId": args.category,
                        "tags": [t.strip() for t in (args.tags or "").split(",") if t.strip()]},
            "status": {"privacyStatus": "private", **privacy(args), "selfDeclaredMadeForKids": args.made_for_kids}}
    _, headers = request("POST", f"{UPLOAD}/videos", params={"uploadType": "resumable", "part": "snippet,status"}, body=body,
                         headers={"X-Upload-Content-Length": str(size), "X-Upload-Content-Type": mime})
    video = send_file(headers["Location"], file, size, mime)
    return {"id": video["id"], "url": f"https://youtu.be/{video['id']}", "privacy": video["status"]["privacyStatus"],
            "scheduled": video["status"].get("publishAt")}


def send_file(session: str, file: Path, size: int, mime: str) -> Dict[str, Any]:
    """Upload in chunks, continuing where YouTube says it stopped."""
    sent, failures = 0, 0
    with file.open("rb") as f:
        while True:
            f.seek(sent)
            chunk = f.read(CHUNK)
            span = f"bytes {sent}-{sent + len(chunk) - 1}/{size}" if chunk else f"bytes */{size}"
            req = urllib.request.Request(session, data=chunk, method="PUT", headers={"Content-Type": mime, "Content-Range": span})
            try:
                with urllib.request.urlopen(req, timeout=300) as r:
                    return json.loads(r.read())
            except urllib.error.HTTPError as exc:
                if exc.code == 308:  # "resume incomplete": the header says how much arrived
                    got = exc.headers.get("Range")
                    now = int(got.rsplit("-", 1)[-1]) + 1 if got else 0
                    failures = 0 if now > sent else failures + 1
                    sent = now
                elif exc.code in (500, 502, 503, 504):
                    failures += 1
                else:
                    raise YouTubeError(explain(exc)) from None
            except (urllib.error.URLError, OSError):
                failures += 1
            if failures > 5:
                raise YouTubeError(f"the upload stopped after {sent} of {size} bytes; no video was created")
            if failures:
                time.sleep(2 ** failures)


def cmd_update(args: argparse.Namespace) -> Any:
    items = request("GET", f"{API}/videos", params={"part": "snippet,status", "id": args.video})[0].get("items")
    if not items:
        raise YouTubeError(f"no video {args.video} on this channel")
    # videos.update replaces the whole part: start from what is there so nothing is wiped.
    old = items[0]["snippet"]
    snippet = {k: old[k] for k in ("title", "description", "tags", "categoryId", "defaultLanguage", "defaultAudioLanguage") if k in old}
    snippet.update({k: v for k, v in (("title", args.title), ("description", args.description)) if v is not None})
    if args.tags is not None:
        snippet["tags"] = [t.strip() for t in args.tags.split(",") if t.strip()]
    keep = ("privacyStatus", "publishAt", "license", "embeddable", "publicStatsViewable", "selfDeclaredMadeForKids")
    status = {k: v for k, v in items[0]["status"].items() if k in keep}
    change = privacy(args)
    if change:
        status.pop("publishAt", None)
        status.update(change)
    made, _ = request("PUT", f"{API}/videos", params={"part": "snippet,status"},
                      body={"id": args.video, "snippet": snippet, "status": status})
    return {"id": made["id"], "title": made["snippet"]["title"], "privacy": made["status"]["privacyStatus"],
            "scheduled": made["status"].get("publishAt")}


def cmd_thumbnail(args: argparse.Namespace) -> Any:
    file = Path(args.file).expanduser()
    if not file.is_file():
        raise YouTubeError(f"no such image: {args.file}")
    request("POST", f"{UPLOAD}/thumbnails/set", params={"videoId": args.video}, data=file.read_bytes(),
            headers={"Content-Type": mimetypes.guess_type(file.name)[0] or "image/jpeg"})
    return {"id": args.video, "thumbnail": "updated"}


def cmd_delete(args: argparse.Namespace) -> Any:
    request("DELETE", f"{API}/{args.kind}s", params={"id": args.id})
    return {"deleted": args.id}


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(description="Manage your own YouTube channel.")
    sub = parser.add_subparsers(dest="verb", required=True)

    def add(name: str, *positional: str, limit: int = 0) -> argparse.ArgumentParser:
        p = sub.add_parser(name)
        p.set_defaults(run=globals()["cmd_" + name.replace("-", "_")])
        for arg in positional:
            p.add_argument(arg)
        if limit:
            p.add_argument("--limit", type=int, default=limit)
        return p

    p = add("auth")
    p.add_argument("--client-secret", required=True)
    p.add_argument("--timeout", type=int, default=300)
    for name in ("signout", "status", "channel"):
        add(name)
    add("videos", limit=20)
    add("playlists", limit=50)
    p = add("comments", limit=50)
    p.add_argument("--video")
    p.add_argument("--status", choices=("published", "heldForReview", "likelySpam"), default="published")
    p.add_argument("--unanswered", action="store_true")
    add("subscriptions", limit=200).add_argument("--order", choices=("alphabetical", "relevance", "unread"), default="alphabetical")
    p = add("feed")
    p.add_argument("--days", type=int, default=7)
    p.add_argument("--channels", type=int, default=50)
    p = add("analytics", limit=25)
    p.add_argument("--days", type=int, default=28)
    p.add_argument("--by", choices=("total", "video", "day"), default="total")
    add("reply", "comment").add_argument("--text", required=True)
    add("moderate", "comment").add_argument("--status", choices=("published", "heldForReview", "rejected"), required=True)
    add("subscribe", "channel")
    add("unsubscribe", "subscription")
    add("playlist-add", "playlist", "video")
    add("thumbnail", "video", "file")
    p = add("delete")
    p.add_argument("kind", choices=("video", "comment"))
    p.add_argument("id")
    for name in ("upload", "update"):
        p = add(name, "file" if name == "upload" else "video")
        p.add_argument("--title", required=name == "upload")
        p.add_argument("--description")
        p.add_argument("--tags")
        p.add_argument("--privacy", choices=("private", "unlisted", "public"))
        p.add_argument("--publish-at", help="schedule it, e.g. 2026-06-01T09:00:00Z")
        if name == "upload":
            p.add_argument("--category", default="22")
            p.add_argument("--made-for-kids", action="store_true")
    return parser


def main(argv: Optional[List[str]] = None) -> int:
    args = build_parser().parse_args(argv)
    try:
        print(json.dumps(args.run(args), indent=2, ensure_ascii=False))
        return 0
    except YouTubeError as exc:
        print(json.dumps({"error": str(exc)}, ensure_ascii=False))
        return 1


if __name__ == "__main__":
    sys.exit(main())
