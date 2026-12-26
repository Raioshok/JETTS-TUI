#!/usr/bin/env python3
"""Post to and read from social networks through their official APIs (stdlib only).

    social.py networks
    social.py recent   NETWORK [--limit N]
    social.py mentions NETWORK [--limit N]
    social.py comments NETWORK POST_ID [--limit N]
    social.py post     NETWORK[,NETWORK] --text TEXT [--image PATH_OR_URL] [--alt TEXT]
                                         [--video URL] [--title T] [--tags a,b] [--publish]
    social.py reply    NETWORK ID --text TEXT
    social.py delete   NETWORK POST_ID

The verb always comes first: JettsTUI asks the user before post, reply and delete.
Output is JSON; credentials are never printed.
"""

from __future__ import annotations

import argparse
import json
import mimetypes
import os
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional

for _stream in (sys.stdout, sys.stderr):  # Windows consoles default to a legacy codepage
    if hasattr(_stream, "reconfigure"):
        _stream.reconfigure(encoding="utf-8")


class SocialError(Exception):
    """A problem the user can act on; the message is shown as is."""


def http(method: str, url: str, *, token: str = "", headers: Optional[Dict[str, str]] = None,
         params: Optional[Dict[str, Any]] = None, body: Any = None, form: Optional[Dict[str, Any]] = None,
         data: Optional[bytes] = None) -> tuple:
    """Return ``(parsed JSON or {}, response headers)``."""
    headers = {"User-Agent": "JettsTUI", "Accept": "application/json", **(headers or {})}
    if token:
        headers["Authorization"] = f"Bearer {token}"
    if params:
        url += ("&" if "?" in url else "?") + urllib.parse.urlencode(params, doseq=True)
    if body is not None:
        data = json.dumps(body).encode()
        headers.setdefault("Content-Type", "application/json")
    elif form is not None:
        data = urllib.parse.urlencode(form, doseq=True).encode()
        headers.setdefault("Content-Type", "application/x-www-form-urlencoded")
    request = urllib.request.Request(url, data=data, method=method, headers=headers)
    # Never name the full URL in an error: Meta tokens travel in the query string.
    host = urllib.parse.urlsplit(url).netloc
    try:
        with urllib.request.urlopen(request, timeout=60) as response:
            raw = response.read()
            return (json.loads(raw) if raw.strip()[:1] in (b"{", b"[") else {}), response.headers
    except urllib.error.HTTPError as exc:
        raise SocialError(f"{host} answered {exc.code}: {exc.read().decode('utf-8', 'replace')[:400]}") from None
    except urllib.error.URLError as exc:
        raise SocialError(f"could not reach {host}: {exc.reason}") from None


def read_image(path: str) -> tuple:
    file = Path(path).expanduser()
    if not file.is_file():
        raise SocialError(f"no such image: {path}")
    return file.read_bytes(), mimetypes.guess_type(file.name)[0] or "image/jpeg", file.name


def need_url(value: str, what: str) -> str:
    if not value.startswith("https://"):
        raise SocialError(f"this network fetches the {what} itself, so pass a public https:// address")
    return value


def lookup_id(value: str) -> str:
    """The numeric id from an id or a post address."""
    return value.rstrip("/").rsplit("/", 1)[-1]


class Network:
    env: tuple = ()
    limit: Optional[int] = None
    help = ""

    def __init__(self) -> None:
        missing = [n for n in self.env if not os.environ.get(n, "").strip()]
        if missing:
            raise SocialError(f"not connected: {', '.join(missing)} not set. {self.help}")
        self.key = {n: os.environ[n].strip() for n in self.env}

    def _no(self, what: str) -> Any:
        raise SocialError(f"{type(self).__name__} has no {what} through its API")

    def recent(self, limit: int) -> Any:
        return self._no("post list")

    def mentions(self, limit: int) -> Any:
        return self._no("mentions list")

    def comments(self, post: str, limit: int) -> Any:
        return self._no("comment list")

    def post(self, args: argparse.Namespace) -> Any:
        return self._no("posting")

    def reply(self, target: str, text: str) -> Any:
        return self._no("replies")

    def delete(self, post: str) -> Any:
        return self._no("deleting")


# --------------------------------------------------------------------- Bluesky


def bluesky_facets(text: str) -> List[Dict[str, Any]]:
    """Links and hashtags; Bluesky wants UTF-8 byte offsets, not characters."""
    facets = []
    for pattern, kind in ((r"https?://[^\s<>\"]+", "link"), (r"(?<!\S)#([^\s#.,!?;:]+)", "tag")):
        for m in re.finditer(pattern, text):
            value = m.group(0).rstrip(".,!?;:)") if kind == "link" else m.group(1)
            start = len(text[:m.start()].encode())
            shown = value if kind == "link" else "#" + value
            feature = {"$type": f"app.bsky.richtext.facet#{kind}", ("uri" if kind == "link" else "tag"): value}
            facets.append({"index": {"byteStart": start, "byteEnd": start + len(shown.encode())}, "features": [feature]})
    return facets


class Bluesky(Network):
    env = ("BLUESKY_HANDLE", "BLUESKY_APP_PASSWORD")
    limit = 300
    help = "Create an app password at https://bsky.app/settings/app-passwords"

    def __init__(self) -> None:
        super().__init__()
        self.host = os.environ.get("BLUESKY_SERVER", "").strip().rstrip("/") or "https://bsky.social"
        session, _ = http("POST", f"{self.host}/xrpc/com.atproto.server.createSession", body={
            "identifier": self.key["BLUESKY_HANDLE"].lstrip("@"), "password": self.key["BLUESKY_APP_PASSWORD"]})
        self.did, self.jwt = session["did"], session["accessJwt"]

    def _get(self, name: str, **params: Any) -> Dict[str, Any]:
        return http("GET", f"{self.host}/xrpc/{name}", token=self.jwt, params=params)[0]

    def _uri(self, post: str) -> str:
        m = re.match(r"https://bsky\.app/profile/([^/]+)/post/([^/?#]+)", post)
        if not m:
            return post
        who = m.group(1)
        if not who.startswith("did:"):
            who = self._get("com.atproto.identity.resolveHandle", handle=who)["did"]
        return f"at://{who}/app.bsky.feed.post/{m.group(2)}"

    @staticmethod
    def _brief(p: Dict[str, Any]) -> Dict[str, Any]:
        return {"id": p.get("uri"), "author": (p.get("author") or {}).get("handle"),
                "text": (p.get("record") or {}).get("text"), "at": p.get("indexedAt"),
                "likes": p.get("likeCount"), "reposts": p.get("repostCount"), "replies": p.get("replyCount")}

    def recent(self, limit: int) -> Any:
        feed = self._get("app.bsky.feed.getAuthorFeed", actor=self.did, limit=limit)["feed"]
        return [self._brief(item["post"]) for item in feed]

    def mentions(self, limit: int) -> Any:
        rows = self._get("app.bsky.notification.listNotifications", limit=100)["notifications"]
        return [{**self._brief(n), "kind": n.get("reason"), "seen": n.get("isRead")}
                for n in rows if n.get("reason") in ("mention", "reply", "quote")][:limit]

    def comments(self, post: str, limit: int) -> Any:
        thread = self._get("app.bsky.feed.getPostThread", uri=self._uri(post), depth=1)["thread"]
        return [self._brief(r["post"]) for r in thread.get("replies") or [] if r.get("post")][:limit]

    def _create(self, record: Dict[str, Any]) -> Any:
        record = {"$type": "app.bsky.feed.post", "createdAt": datetime.now(timezone.utc).isoformat(),
                  "facets": bluesky_facets(record["text"]), **record}
        made, _ = http("POST", f"{self.host}/xrpc/com.atproto.repo.createRecord", token=self.jwt, body={
            "repo": self.did, "collection": "app.bsky.feed.post", "record": record})
        return {"id": made["uri"], "url": f"https://bsky.app/profile/{self.did}/post/{lookup_id(made['uri'])}"}

    def post(self, args: argparse.Namespace) -> Any:
        record: Dict[str, Any] = {"text": args.text}
        if args.image:
            raw, mime, _ = read_image(args.image)
            blob, _ = http("POST", f"{self.host}/xrpc/com.atproto.repo.uploadBlob", token=self.jwt,
                           data=raw, headers={"Content-Type": mime})
            record["embed"] = {"$type": "app.bsky.embed.images",
                               "images": [{"image": blob["blob"], "alt": args.alt or ""}]}
        return self._create(record)

    def reply(self, target: str, text: str) -> Any:
        found = self._get("app.bsky.feed.getPosts", uris=self._uri(target))["posts"]
        if not found:
            raise SocialError("that post no longer exists")
        parent = {"uri": found[0]["uri"], "cid": found[0]["cid"]}
        root = ((found[0].get("record") or {}).get("reply") or {}).get("root") or parent
        return self._create({"text": text, "reply": {"root": root, "parent": parent}})

    def delete(self, post: str) -> Any:
        http("POST", f"{self.host}/xrpc/com.atproto.repo.deleteRecord", token=self.jwt, body={
            "repo": self.did, "collection": "app.bsky.feed.post", "rkey": lookup_id(self._uri(post))})
        return {"deleted": post}


# -------------------------------------------------------------------- Mastodon


class Mastodon(Network):
    env = ("MASTODON_SERVER", "MASTODON_ACCESS_TOKEN")
    help = "On your server: Preferences > Development > New application"

    def _call(self, method: str, path: str, **kw: Any) -> Any:
        host = self.key["MASTODON_SERVER"].rstrip("/")
        host = host if host.startswith("http") else f"https://{host}"
        return http(method, f"{host}/api/{path}", token=self.key["MASTODON_ACCESS_TOKEN"], **kw)[0]

    @staticmethod
    def _brief(s: Dict[str, Any]) -> Dict[str, Any]:
        text = re.sub(r"<[^>]+>", "", re.sub(r"<br\s*/?>|</p>\s*<p>", "\n", s.get("content") or ""))
        return {"id": s.get("id"), "url": s.get("url"), "author": (s.get("account") or {}).get("acct"), "text": text,
                "at": s.get("created_at"), "likes": s.get("favourites_count"), "reposts": s.get("reblogs_count"),
                "replies": s.get("replies_count")}

    def recent(self, limit: int) -> Any:
        me = self._call("GET", "v1/accounts/verify_credentials")["id"]
        return [self._brief(s) for s in self._call("GET", f"v1/accounts/{me}/statuses", params={"limit": limit})]

    def mentions(self, limit: int) -> Any:
        rows = self._call("GET", "v1/notifications", params={"types[]": "mention", "limit": limit})
        return [self._brief(n["status"]) for n in rows if n.get("status")]

    def comments(self, post: str, limit: int) -> Any:
        return [self._brief(s) for s in self._call("GET", f"v1/statuses/{lookup_id(post)}/context")["descendants"]][:limit]

    def _create(self, form: Dict[str, Any]) -> Any:
        # The key stops a retried request from posting twice.
        return self._brief(self._call("POST", "v1/statuses", form=form, headers={"Idempotency-Key": uuid.uuid4().hex}))

    def post(self, args: argparse.Namespace) -> Any:
        form: Dict[str, Any] = {"status": args.text}
        if args.image:
            raw, mime, name = read_image(args.image)
            edge = uuid.uuid4().hex
            safe_name = re.sub(r'["\r\n]', "_", name)
            parts = b""
            if args.alt:
                parts += (f'--{edge}\r\nContent-Disposition: form-data; name="description"\r\n\r\n{args.alt}\r\n').encode()
            parts += (f'--{edge}\r\nContent-Disposition: form-data; name="file"; filename="{safe_name}"\r\n'
                      f"Content-Type: {mime}\r\n\r\n").encode() + raw + f"\r\n--{edge}--\r\n".encode()
            media = self._call("POST", "v2/media", data=parts,
                               headers={"Content-Type": f"multipart/form-data; boundary={edge}"})
            for _ in range(20):
                if media.get("url"):
                    break
                time.sleep(1)
                media = self._call("GET", f"v1/media/{media['id']}")
            form["media_ids[]"] = [media["id"]]
        return self._create(form)

    def reply(self, target: str, text: str) -> Any:
        target = lookup_id(target)
        author = self._call("GET", f"v1/statuses/{target}")["account"]["acct"]
        # Without the handle the other person is not notified.
        return self._create({"status": text if f"@{author}" in text else f"@{author} {text}", "in_reply_to_id": target})

    def delete(self, post: str) -> Any:
        self._call("DELETE", f"v1/statuses/{lookup_id(post)}")
        return {"deleted": post}


# ------------------------------------------------- Threads and Instagram (Meta)


class Meta(Network):
    base = ""
    collection = ""
    status_field = ""
    fields = ""

    def _call(self, method: str, path: str, **params: Any) -> Any:
        params = {**params, "access_token": self.key[self.env[0]]}
        kw = {"params": params} if method in ("GET", "DELETE") else {"form": params}
        return http(method, f"{self.base}/{path}", **kw)[0]

    def recent(self, limit: int) -> Any:
        return self._call("GET", f"me/{self.collection}", fields=self.fields, limit=limit)["data"]

    def _publish(self, **container: Any) -> Any:
        made = self._call("POST", f"me/{self.collection}", **container)["id"]
        for _ in range(60):  # Meta downloads and converts the media first
            status = self._call("GET", made, fields=self.status_field).get(self.status_field)
            if status == "FINISHED":
                break
            if status in ("ERROR", "EXPIRED"):
                raise SocialError(f"{type(self).__name__} could not process the post ({status})")
            time.sleep(5)
        else:
            raise SocialError(f"still processing after 5 minutes; nothing was published (container {made})")
        return self._call("POST", f"me/{self.collection}_publish", creation_id=made)


class Threads(Meta):
    env = ("THREADS_ACCESS_TOKEN",)
    limit = 500
    base = "https://graph.threads.com/v1.0"
    collection = "threads"
    status_field = "status"
    fields = "id,text,permalink,timestamp,media_type"
    help = "Create a Meta app with the Threads use case at https://developers.facebook.com/apps"

    def comments(self, post: str, limit: int) -> Any:
        return self._call("GET", f"{post}/replies", fields="id,text,username,timestamp,permalink", limit=limit)["data"]

    def post(self, args: argparse.Namespace) -> Any:
        if args.video:
            return self._publish(media_type="VIDEO", video_url=need_url(args.video, "video"), text=args.text)
        if args.image:
            return self._publish(media_type="IMAGE", image_url=need_url(args.image, "image"), text=args.text)
        return self._publish(media_type="TEXT", text=args.text)

    def reply(self, target: str, text: str) -> Any:
        return self._publish(media_type="TEXT", text=text, reply_to_id=target)

    def delete(self, post: str) -> Any:
        return self._call("DELETE", post)


class Instagram(Meta):
    env = ("INSTAGRAM_ACCESS_TOKEN",)
    limit = 2200
    base = "https://graph.instagram.com/v27.0"
    collection = "media"
    status_field = "status_code"
    fields = "id,caption,permalink,timestamp,media_type,like_count,comments_count"
    help = "Needs a Business or Creator account and a Meta app: https://developers.facebook.com/apps"

    def comments(self, post: str, limit: int) -> Any:
        return self._call("GET", f"{post}/comments", fields="id,text,username,timestamp", limit=limit)["data"]

    def post(self, args: argparse.Namespace) -> Any:
        if args.video:
            return self._publish(media_type="REELS", video_url=need_url(args.video, "video"), caption=args.text)
        if not args.image:
            raise SocialError("Instagram posts need --image or --video")
        return self._publish(image_url=need_url(args.image, "image"), caption=args.text)

    def reply(self, target: str, text: str) -> Any:
        return self._call("POST", f"{target}/replies", message=text)


# -------------------------------------------------------------------- LinkedIn


def linkedin_text(text: str) -> str:
    """Escape LinkedIn's markup characters; unescaped ones cut the post short."""
    return re.sub(r"([\\|{}@\[\]()<>*_~])", r"\\\1", text)


class LinkedIn(Network):
    env = ("LINKEDIN_ACCESS_TOKEN",)
    limit = 3000
    base = "https://api.linkedin.com"
    help = "Create an app with 'Share on LinkedIn' and 'Sign In with LinkedIn' at https://www.linkedin.com/developers/apps"

    def _call(self, method: str, path: str, **kw: Any) -> tuple:
        # shortcut: LinkedIn retires each API version after about a year; bump this month then.
        headers = {"Linkedin-Version": "202611", "X-Restli-Protocol-Version": "2.0.0", **kw.pop("headers", {})}
        return http(method, f"{self.base}/{path}", token=self.key["LINKEDIN_ACCESS_TOKEN"], headers=headers, **kw)

    def post(self, args: argparse.Namespace) -> Any:
        author = "urn:li:person:" + self._call("GET", "v2/userinfo")[0]["sub"]
        body = {"author": author, "commentary": linkedin_text(args.text), "visibility": "PUBLIC",
                "distribution": {"feedDistribution": "MAIN_FEED", "targetEntities": [], "thirdPartyDistributionChannels": []},
                "lifecycleState": "PUBLISHED", "isReshareDisabledByAuthor": False}
        if args.image:
            raw, mime, _ = read_image(args.image)
            slot = self._call("POST", "rest/images?action=initializeUpload",
                              body={"initializeUploadRequest": {"owner": author}})[0]["value"]
            http("PUT", slot["uploadUrl"], token=self.key["LINKEDIN_ACCESS_TOKEN"], data=raw, headers={"Content-Type": mime})
            body["content"] = {"media": {"id": slot["image"], "altText": args.alt or ""}}
        _, headers = self._call("POST", "rest/posts", body=body)
        urn = headers.get("x-restli-id")
        return {"id": urn, "url": f"https://www.linkedin.com/feed/update/{urn}/"}

    def delete(self, post: str) -> Any:
        self._call("DELETE", f"rest/posts/{urllib.parse.quote(post, safe='')}", headers={"X-RestLi-Method": "DELETE"})
        return {"deleted": post}


# ---------------------------------------------------------------------- DEV.to


class DevTo(Network):
    env = ("DEVTO_API_KEY",)
    help = "Create a key at https://dev.to/settings/extensions"

    def _call(self, method: str, path: str, **kw: Any) -> Any:
        return http(method, f"https://dev.to/api/{path}", headers={"api-key": self.key["DEVTO_API_KEY"]}, **kw)[0]

    def recent(self, limit: int) -> Any:
        keep = ("id", "title", "url", "published", "published_at", "page_views_count", "public_reactions_count", "comments_count")
        return [{k: a.get(k) for k in keep} for a in self._call("GET", "articles/me/all", params={"per_page": limit})]

    def comments(self, post: str, limit: int) -> Any:
        return [{"id": c.get("id_code"), "author": (c.get("user") or {}).get("username"),
                 "text": re.sub(r"<[^>]+>", "", c.get("body_html") or "").strip()}
                for c in self._call("GET", "comments", params={"a_id": post})][:limit]

    def post(self, args: argparse.Namespace) -> Any:
        if not args.title:
            raise SocialError("DEV.to articles need --title")
        article = {"title": args.title, "body_markdown": args.text, "published": args.publish, "tags": args.tags or ""}
        if args.image:
            article["main_image"] = need_url(args.image, "image")
        made = self._call("POST", "articles", body={"article": article})
        return {"id": made.get("id"), "url": made.get("url"), "published": args.publish}


NETWORKS = {"bluesky": Bluesky, "mastodon": Mastodon, "threads": Threads,
            "instagram": Instagram, "linkedin": LinkedIn, "devto": DevTo}


def main(argv: Optional[List[str]] = None) -> int:
    parser = argparse.ArgumentParser(description="Read and post to social networks through their official APIs.")
    sub = parser.add_subparsers(dest="verb", required=True)
    sub.add_parser("networks", help="which networks are connected")
    for verb in ("recent", "mentions", "comments", "post", "reply", "delete"):
        p = sub.add_parser(verb)
        p.add_argument("network", help=", ".join(NETWORKS))
        if verb in ("comments", "reply", "delete"):
            p.add_argument("target", help="post or comment id")
        if verb in ("recent", "mentions", "comments"):
            p.add_argument("--limit", type=int, default=20)
        if verb in ("post", "reply"):
            p.add_argument("--text", required=True)
        if verb == "post":
            for flag in ("--image", "--alt", "--video", "--title", "--tags"):
                p.add_argument(flag, default="")
            p.add_argument("--publish", action="store_true", help="DEV.to only: publish instead of saving a draft")
    args = parser.parse_args(argv)

    if args.verb == "networks":
        print(json.dumps({name: {"connected": all(os.environ.get(e, "").strip() for e in cls.env), "needs": list(cls.env)}
                          for name, cls in NETWORKS.items()}, indent=2))
        return 0

    names = [n.strip().lower() for n in args.network.split(",") if n.strip()]
    unknown = [n for n in names if n not in NETWORKS]
    if unknown or not names or (len(names) > 1 and args.verb != "post"):
        print(json.dumps({"error": f"network must be one of {', '.join(NETWORKS)}"
                                   + ("" if args.verb == "post" else " (one at a time)")}))
        return 2
    if args.verb in ("post", "reply"):  # check every network before any of them goes public
        for n in names:
            limit = NETWORKS[n].limit
            if limit and len(args.text) > limit:
                print(json.dumps({"error": f"{n} allows {limit} characters; this text has {len(args.text)}. Nothing was sent."}))
                return 2

    results: Dict[str, Any] = {}
    failed = False
    for n in names:
        try:
            net = NETWORKS[n]()
            if args.verb == "post":
                results[n] = net.post(args)
            elif args.verb == "reply":
                results[n] = net.reply(args.target, args.text)
            elif args.verb == "delete":
                results[n] = net.delete(args.target)
            elif args.verb == "comments":
                results[n] = net.comments(args.target, args.limit)
            else:
                results[n] = getattr(net, args.verb)(args.limit)
        except SocialError as exc:
            failed = True
            results[n] = {"error": str(exc)}
    print(json.dumps(results, indent=2, ensure_ascii=False))
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
