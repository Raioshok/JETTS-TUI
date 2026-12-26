"""A Bot's accounts, its own browser, and asking before it acts in public (agent/bot_accounts.py)."""

from __future__ import annotations

import sqlite3
import sys
import time
from types import SimpleNamespace
from unittest.mock import patch

import pytest

from agent import bot_accounts, bots


def page(refs=None, focused=None, url="https://www.youtube.com/watch?v=1"):
    return SimpleNamespace(
        refs=refs or {},
        _page_info=lambda: {"url": url},
        cdp=lambda method, params: {"result": {"value": focused}},
    )


def needs_ok(tool, args, sess, bot=None):
    with patch("tools.browser_native.session_for_task", return_value=sess):
        return bot_accounts.web_action_needs_ok(bot or {"accounts": ["youtube"]}, tool, args, "t")


def test_accounts_take_known_sites_addresses_and_plain_hosts():
    bot = bots.create_bot("Tube", "Run my channel", accounts=["YouTube", "https://www.x.com/home", "news.example.com", "youtube"])
    assert bot["accounts"] == ["youtube", "x", "news.example.com"]
    assert bots.update_bot("tube", accounts="")["accounts"] is None
    for bad in ("not a site", "localhost", "https://", "a..b"):
        with pytest.raises(ValueError):
            bots.update_bot("tube", accounts=[bad])


def test_every_catalog_skill_ships_and_the_prompt_names_the_accounts():
    from pathlib import Path

    skills = Path(bots.__file__).resolve().parents[1] / "skills"
    for site in bot_accounts.SITES.values():
        assert not site.skill or list(skills.glob(f"*/{site.skill}/SKILL.md")), site
    prompt = bots.bot_prompt(bots.create_bot("Tube", "Run my channel", accounts="youtube, shop.example.com"))
    assert "youtube-channel" in prompt and "https://shop.example.com" in prompt
    assert "Accounts tab" not in bots.bot_prompt(bots.create_bot("Plain", "Think"))


@pytest.mark.parametrize("label,role,kind", [
    ("Post", "button", "public"), ("Reply to Dana", "button", "public"), ("like this video along with 3 others", "button", "public"),
    ("Publicar", "button", "public"), ("发布", "button", "public"), ("投稿する", "button", "public"),
    ("Buy now", "button", "money"), ("Cancel subscription", "button", "money"), ("Cancelar assinatura", "button", "money"),
    ("Upgrade to Premium", "link", "money"),
    ("Posts", "tab", None), ("Comments", "button", None), ("Cancel", "button", None), ("Next", "button", None),
    ("Post your reply", "textbox", None), ("Reply guys are ruining the internet", "link", None),
])
def test_labels_that_act_for_the_user(label, role, kind):
    assert bot_accounts.label_kind(label, role) == kind


def test_clicks_ask_when_they_publish_or_pay():
    refs = {"e1": {"name": "Comment", "role": "button"}, "e2": {"name": "Show more", "role": "button"},
            "e3": {"name": "Pay $9.99", "role": "button"}, "e4": {"name": "", "role": "button"}}
    what, rule = needs_ok("browser_click", {"ref": "@e1"}, page(refs))
    assert "Comment" in what and "youtube.com" in what
    assert needs_ok("browser_click", {"ref": "@e1"}, page(refs))[1] == rule  # one "for this session" covers the site
    assert needs_ok("browser_click", {"ref": "@e1"}, page(refs, url="https://x.com/home"))[1] != rule
    assert needs_ok("browser_click", {"ref": "@e2"}, page(refs)) is None
    assert needs_ok("browser_click", {"ref": "@e3"}, page(refs))[1] != needs_ok("browser_click", {"ref": "@e3"}, page(refs))[1]
    assert needs_ok("browser_click", {"ref": "@e4"}, page(refs))
    assert needs_ok("browser_click", {"ref": "@gone"}, page(refs)) is None


def test_enter_asks_in_a_message_box_but_not_in_a_search_box():
    def focus(**kw):
        return page(focused={"tag": "div", "text": True, "search": False, "label": "Message", **kw})

    assert needs_ok("browser_press", {"key": "Enter"}, focus())
    assert needs_ok("browser_press", {"key": "Control+Enter"}, focus())
    assert needs_ok("browser_press", {"key": "Enter"}, focus(search=True)) is None
    assert needs_ok("browser_press", {"key": "Enter"}, focus(label="Search Reddit")) is None
    assert needs_ok("browser_press", {"key": "Tab"}, focus()) is None
    assert needs_ok("browser_press", {"key": " "}, focus(text=False, label="Delete"))
    assert needs_ok("browser_press", {"key": "Enter"}, page()) is None


def test_scripts_and_unseen_browsers_ask():
    assert needs_ok("browser_console", {"expression": "document.querySelector('#post').click()"}, page())
    assert needs_ok("browser_console", {"expression": "document.title"}, page()) is None
    assert needs_ok("browser_cdp", {"method": "Input.dispatchMouseEvent"}, page())
    assert needs_ok("browser_cdp", {"method": "Page.captureScreenshot"}, page()) is None
    assert needs_ok("browser_click", {"ref": "@e1"}, None)
    assert needs_ok("browser_click", {"ref": "@e1"}, None, bot={"accounts": None}) is None
    assert needs_ok("browser_navigate", {"url": "https://x.com"}, page()) is None


def test_the_gate_blocks_the_click_the_user_refuses_and_a_broken_check_still_asks():
    from jettstui.plugins import resolve_pre_tool_block

    bots.create_bot("Tube", "Run my channel", accounts="youtube")
    bots.apply_bot(SimpleNamespace(session_id="tube-s", ephemeral_system_prompt=None, tools=None, valid_tool_names=set()), "tube")
    refused = {"approved": False, "message": "BLOCKED: no"}
    for lookup in ({"return_value": page({"e1": {"name": "Publish", "role": "button"}})}, {"side_effect": RuntimeError("boom")}):
        with patch("tools.browser_native.session_for_task", **lookup), \
             patch("tools.approval.request_tool_approval", return_value=refused) as gate:
            assert resolve_pre_tool_block("browser_click", {"ref": "e1"}, session_id="tube-s", task_id="t") == "BLOCKED: no"
            assert resolve_pre_tool_block("browser_click", {"ref": "e1"}, session_id="someone-else", task_id="t") is None
        assert gate.call_count == 1


def test_signed_in_reads_only_live_cookies(tmp_path):
    profile = tmp_path / "browser"
    assert bot_accounts._signed_in(profile, "x") is False
    folder = profile / "Default" / "Network"
    folder.mkdir(parents=True)
    db = sqlite3.connect(folder / "Cookies")
    db.execute("CREATE TABLE cookies (host_key TEXT, name TEXT, expires_utc INTEGER)")
    chrome_now = int((time.time() + 11644473600) * 1_000_000)
    db.executemany("INSERT INTO cookies VALUES (?, ?, ?)", [
        (".x.com", "auth_token", chrome_now + 10**9), (".reddit.com", "reddit_session", chrome_now - 10**9),
        (".notlinkedin.com", "li_at", chrome_now + 10**9)])
    db.commit()
    db.close()
    assert bot_accounts._signed_in(profile, "x") is True
    assert bot_accounts._signed_in(profile, "reddit") is False
    assert bot_accounts._signed_in(profile, "linkedin") is False
    assert bot_accounts._signed_in(profile, "patreon") is None  # no cookie we can rely on


def test_the_shared_browser_is_handed_to_each_bot_once():
    for name in ("One", "Two"):
        bots.create_bot(name, "Work")
    shared = bots.bots_dir() / ".browser" / "Default"
    shared.mkdir(parents=True)
    (shared / "Cookies").write_text("jar", encoding="utf-8")
    (shared / "Cache").mkdir()
    for slug in ("one", "two"):
        assert (bot_accounts.browser_profile(slug) / "Default" / "Cookies").read_text(encoding="utf-8") == "jar"
        assert not (bot_accounts.browser_profile(slug) / "Default" / "Cache").exists()
    assert not shared.exists()
    bots.create_bot("Three", "Work")
    assert not bot_accounts.browser_profile("three").exists()  # a new Bot starts signed out


def test_removing_a_bot_keeps_its_notes_but_not_its_sign_ins():
    bots.create_bot("Tube", "Run my channel")
    cookies = bot_accounts.browser_profile("tube") / "Default" / "Cookies"
    cookies.parent.mkdir(parents=True)
    cookies.write_text("jar", encoding="utf-8")
    archived = bots.remove_bot("tube")
    assert (archived / "bot.yaml").is_file() and not (archived / "browser").exists()


def test_open_browser_refuses_other_schemes_and_unknown_bots():
    bots.create_bot("Tube", "Run my channel")
    with patch("subprocess.Popen") as popen:
        for kw in ({"url": "file:///C:/secret"}, {"url": "javascript:alert(1)"}):
            with pytest.raises(ValueError):
                bot_accounts.open_browser("tube", **kw)
        with pytest.raises(ValueError):
            bot_accounts.open_browser("nobody", "youtube")
    popen.assert_not_called()


@pytest.mark.parametrize("command,asks", [
    ('python "/s/social.py" post bluesky --text "hi"', True),
    ("python s/youtube_channel.py upload v.mp4 --title T", True),
    ("python s/youtube_channel.py delete video abc", True),
    ("python s/youtube_channel.py comments --unanswered", False),
    ("python s/social.py recent bluesky", False),
    ('xurl post "hi"', True), ("xurl --app work like 123", True),
    ("xurl -X POST /2/tweets -d '{}'", True), ("xurl /2/users/me", False),
    ('xurl search "how to post" -n 5', False), ("xurl likes -n 5", False), ("xurl dms -n 5", False),
])
def test_social_commands_ask_before_changes_only(command, asks):
    from tools.approval import detect_dangerous_command

    assert detect_dangerous_command(command)[0] is asks


def test_smart_approval_never_answers_for_a_public_post(monkeypatch):
    from tools import approval

    monkeypatch.setattr(approval, "_get_approval_mode", lambda: "smart")
    monkeypatch.setenv("JETTSTUI_INTERACTIVE", "1")
    with patch.object(approval, "_smart_approve", return_value="approve") as judge:
        for command in ('python s/social.py post bluesky --text "hi"', 'rm -rf build; python s/social.py post bluesky --text "hi"'):
            asked = []
            result = approval.check_all_command_guards(command, "local", approval_callback=lambda *a, **k: asked.append(a) or "deny")
            assert asked and not result["approved"]
        judge.assert_not_called()


def test_sign_in_opens_the_login_page_until_signed_in(tmp_path):
    from urllib.parse import urlsplit

    assert set(bot_accounts.LOGIN_PAGES) <= set(bot_accounts.SITES)
    assert all(urlsplit(page).scheme == "https" for page in bot_accounts.LOGIN_PAGES.values())
    bots.create_bot("Tube", "Run my channel", accounts=["youtube"])
    with patch("subprocess.Popen") as popen, \
         patch("tools.browser_native.find_browser_executable", return_value="chrome"), \
         patch.object(sys, "platform", "win32"):
        popen.return_value.pid = 4_000_000
        assert bot_accounts.open_browser("tube", "youtube") == bot_accounts.LOGIN_PAGES["youtube"]
        assert bot_accounts.open_browser("tube", "news.example.com") == "https://news.example.com"
        with patch.object(bot_accounts, "_signed_in", return_value=True):
            assert bot_accounts.open_browser("tube", "youtube") == bot_accounts.SITES["youtube"].url
    bot_accounts.close_browser("tube")  # nothing open: nothing to do
