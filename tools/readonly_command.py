"""Tell whether a shell command can only read, so Ask mode may run it unasked.

A command counts as read-only when every part of it is understood and on the
lists below. Anything else gets a question, so a miss costs one extra prompt,
never a silent write.
"""

from __future__ import annotations

import re
from typing import Optional

_ANY_ARGS = frozenset(
    "[ basename cat cd cksum cmp comm cut df diff dir dirname du echo egrep false fgrep grep head id ls md5sum "
    "nl printf ps pwd readlink realpath rev seq sha1sum sha256sum stat tac tail test tr true type uname wc which "
    "whoami".split()
)
_VERSION_ONLY = frozenset("bun cargo docker git go java node npm npx pip pnpm python python3 ruby rustc uv yarn".split())
_FIND_WRITES = ("-delete", "-exec", "-ok", "-fprint", "-fls")
_GIT_READS = frozenset(
    "blame cat-file describe diff grep log ls-files ls-tree merge-base rev-list rev-parse shortlog show status".split()
)
_GIT_LISTS = {
    "branch": frozenset({"-a", "-r", "-v", "-vv", "--all", "--list", "--remotes", "--show-current"}),
    "remote": frozenset({"-v", "--verbose"}),
    "tag": frozenset({"-l", "--list"}),
}
# These write a file or start another program.
_GIT_UNSAFE = ("--output", "--ext-diff", "--textconv", "--open-files-in-pager")

# Output sent nowhere, or to the other stream, is not a write.
_HARMLESS_REDIRECT = re.compile(r"(?:&?>>?[ \t]*/dev/null|>&[12])(?=[\s;|&]|$)")
_SED_PRINT = re.compile(r"\d+(?:,(?:\d+|\$))?p")


def _parse(command: str) -> Optional[list[list[str]]]:
    """Split into simple commands, or None when the shell could do more than the text shows."""
    segments: list[list[str]] = [[]]
    word: Optional[str] = None
    quoted = False
    i, end = 0, len(command)

    def finish() -> None:
        nonlocal word, quoted
        if word is not None:
            segments[-1].append(word)
        word, quoted = None, False

    while i < end:
        ch = command[i]
        if ch in "'\"":
            close = command.find(ch, i + 1)
            if close < 0:
                return None
            text = command[i + 1:close]
            # Inside double quotes the shell still expands $ and `, and \ can hide a quote.
            if ch == '"' and re.search(r'[$`]|\\(?:[\\\n]|$)', text):
                return None
            word, quoted = (word or "") + text, True
            i = close + 1
        elif ch in " \t":
            finish()
            i += 1
        elif ch in "&>" and (redirect := _HARMLESS_REDIRECT.match(command, i)):
            # The 2 of "2>" names a stream, it is not an argument.
            if word is not None and word.isdigit() and not quoted:
                word = None
            finish()
            i = redirect.end()
        elif ch in ";|\n" or command.startswith("&&", i):
            finish()
            segments.append([])
            i += 2 if command[i:i + 2] in ("&&", "||") else 1
        elif ch in "$`\\(){}<>&!\r" or (ch == "#" and word is None):
            return None
        else:
            word = (word or "") + ch
            i += 1
    finish()
    return [segment for segment in segments if segment]


def _has_short_flag(args: list[str], letters: str) -> bool:
    return any(re.match(rf"-[^-]*[{letters}]", arg) for arg in args)


def _git_only_reads(args: list[str]) -> bool:
    while args and args[0] in ("--no-pager", "-C"):
        args = args[2 if args[0] == "-C" else 1:]
    if not args:
        return False
    sub, rest = args[0], args[1:]
    if sub in _GIT_LISTS:
        return all(arg in _GIT_LISTS[sub] for arg in rest)
    if sub == "stash":
        return rest == ["list"]
    if sub not in _GIT_READS or (sub == "grep" and _has_short_flag(rest, "O")):
        return False
    # Git accepts shortened long options, so "--outp" is "--output".
    flags = [arg.split("=")[0] for arg in rest if arg.startswith("--") and len(arg) > 2]
    return not any(flag.startswith(bad) or bad.startswith(flag) for flag in flags for bad in _GIT_UNSAFE)


def _only_reads(program: str, args: list[str]) -> bool:
    if args == ["--version"] and program in _VERSION_ONLY:
        return True
    if program == "git":
        return _git_only_reads(args)
    if program == "find":
        return not any(arg.startswith(_FIND_WRITES) for arg in args)
    if program == "rg":
        return not any(arg.startswith(("--pre", "--hostname-bin")) for arg in args)
    if program == "sort":
        return not _has_short_flag(args, "oT") and not any(arg.startswith(("--o", "--c", "--t")) for arg in args)
    if program == "sed":
        return len(args) >= 2 and args[0] == "-n" and bool(_SED_PRINT.fullmatch(args[1])) and not any(
            arg.startswith("-") for arg in args[2:]
        )
    if program == "date":
        return all(arg.startswith("+") for arg in args)
    if program == "command":
        return args[:1] == ["-v"]
    return program in _ANY_ARGS


def is_read_only_command(command: str) -> bool:
    segments = _parse(command or "")
    return bool(segments) and all(_only_reads(segment[0], segment[1:]) for segment in segments)
