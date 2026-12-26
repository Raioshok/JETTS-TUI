"""``jettstui bot`` CLI — create and manage Jetts Bots (named AI teammates).

State lives in ``$JETTSTUI_HOME/bots/`` (see :mod:`agent.bots`). Footprint
ladder rung 2: a CLI command + gateway RPCs, with zero model-tool schema cost.
"""

from __future__ import annotations

import argparse
import json
import sys

from agent import bots


def build_parser(parent_subparsers: argparse._SubParsersAction) -> argparse.ArgumentParser:
    parser = parent_subparsers.add_parser(
        "bot",
        help="Manage Jetts Bots (named AI teammates)",
        description=(
            "A Jetts Bot is a named teammate with a job, its own memory and its own "
            "ongoing conversation. Bots share what they know about you (USER.md)."
        ),
    )
    sub = parser.add_subparsers(dest="bot_action")

    p_create = sub.add_parser("create", help="Create a bot")
    p_create.add_argument("name", help="Bot name, e.g. 'Sales Outbound'")
    p_create.add_argument("--role", required=True, help="The bot's job, in plain words")
    p_create.add_argument("--model", default=None, help="Model for this bot (default: profile model)")
    p_create.add_argument("--provider", default=None)
    p_create.add_argument("--accounts", help="Accounts it works in, e.g. 'youtube, x, patreon.com'")

    p_list = sub.add_parser("list", aliases=["ls"], help="List bots")
    p_list.add_argument("--json", action="store_true")

    p_show = sub.add_parser("show", help="Show one bot")
    p_show.add_argument("bot", help="Bot id")

    p_rm = sub.add_parser("remove", aliases=["rm"], help="Archive a bot (memory is kept)")
    p_rm.add_argument("bot", help="Bot id")

    p_edit = sub.add_parser("edit", help="Change a bot's job or limits")
    p_edit.add_argument("bot", help="Bot id")
    p_edit.add_argument("--role", help="New job description")
    p_edit.add_argument("--tools", help="Only these tools (comma-separated); '' = all tools")
    p_edit.add_argument("--ask-before", dest="ask_before",
                        help="Tools that always need your OK for this bot (comma-separated); '' = none")

    p_edit.add_argument("--accounts", help="Accounts it works in (comma-separated); '' = none")

    p_in = sub.add_parser("sign-in", help="Open the bot's own browser so you can sign in to an account")
    p_in.add_argument("bot", help="Bot id")
    p_in.add_argument("account", help="One of its accounts, or a website")

    p_pc = sub.add_parser("computer", help="Show or set the VM the Bots use as their own computer")
    p_pc.add_argument("vm", nargs="?", help="VM/VPS name (see `jettstui computer-use vm list`)")
    p_pc.add_argument("--clear", action="store_true", help="Bots go back to having no computer")

    parser.set_defaults(func=bots_command)
    return parser


def bots_command(args: argparse.Namespace) -> int:
    action = getattr(args, "bot_action", None)
    try:
        if action == "create":
            bot = bots.create_bot(args.name, args.role, model=args.model, provider=args.provider,
                                  accounts=args.accounts)
            print(f"Created bot '{bot['name']}' (id: {bot['id']}). Open it from the Bots tab in the desktop app.")
            return 0
        if action in ("list", "ls"):
            rows = bots.list_bots()
            if args.json:
                print(json.dumps(rows, indent=2))
            elif not rows:
                print("No bots yet. Create one: jettstui bot create \"Name\" --role \"what it does\"")
            for bot in [] if args.json else rows:
                model = f"  [{bot['model']}]" if bot.get("model") else ""
                print(f"{bot['id']:<24} {bot['name']}{model}\n    {bot['role']}")
            return 0
        if action == "show":
            bot = bots.get_bot(args.bot)
            if bot is None:
                raise ValueError(f"no bot named {args.bot!r}")
            print(json.dumps(bot, indent=2))
            return 0
        if action == "edit":
            fields = {k: getattr(args, k) for k in ("role", "tools", "ask_before", "accounts") if getattr(args, k) is not None}
            if not fields:
                raise ValueError("nothing to change; pass --role, --tools, --ask-before or --accounts")
            bot = bots.update_bot(args.bot, **fields)
            print(f"Updated {bot['name']}: tools={bot.get('tools') or 'all'}, ask before={bot.get('ask_before') or 'nothing extra'}")
            return 0
        if action == "sign-in":
            import time

            from agent.bot_accounts import accounts_status, clean_accounts, open_browser

            open_browser(args.bot, args.account)
            print("The bot's browser is open on the login page. Sign in, wait for the site to load, then close the window.")
            while (status := accounts_status(args.bot))["window_open"]:
                time.sleep(1)
            account = (clean_accounts(args.account) or [""])[0]
            signed_in = next((a["signed_in"] for a in status["accounts"] if a["id"] == account), None)
            print({True: "Signed in.", False: "Not signed in yet; run this again.",
                   None: "Window closed. This site gives no sign of a login, so try a small task."}[signed_in])
            return 0
        if action == "computer":
            if args.clear or args.vm:
                bots.set_bot_computer(None if args.clear else args.vm)
            current = bots.bot_computer()
            print(f"Bots' computer: {current}" if current else "The Bots have no computer of their own; desktop work uses yours, with approval.")
            return 0
        if action in ("remove", "rm"):
            dest = bots.remove_bot(args.bot)
            print(f"Archived bot '{args.bot}' to {dest}")
            return 0
    except ValueError as exc:
        print(f"Error: {exc}", file=sys.stderr)
        return 1
    print("usage: jettstui bot {create,list,show,edit,sign-in,remove,computer}", file=sys.stderr)
    return 1
