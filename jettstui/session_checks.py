"""Read-only answers for /review and /doctor, shared by the CLI, app and chat platforms."""

from __future__ import annotations

import shutil
import subprocess
import sys

from jettstui_constants import display_jettstui_home, get_jettstui_home

REVIEW_USAGE = "Usage: /review [unstaged|staged|all|base <branch>|commit <sha>]"


def review_output(arg: str, cwd: str) -> str:
    """Summarise the git changes to review, plus a prompt for a deeper model review."""
    parts = (arg or "").split()
    mode = parts[0].lower() if parts else "unstaged"
    ref = parts[1] if len(parts) >= 2 else ""
    # A ref starting with "-" would be read by git as an option (--output=<file> overwrites files).
    if ref.startswith("-"):
        return REVIEW_USAGE
    if mode in {"staged", "--staged", "cached", "--cached"}:
        label, base = "staged changes", ["git", "diff", "--cached"]
    elif mode in {"all", "--all", "head"}:
        label, base = "all changes vs HEAD", ["git", "diff", "HEAD"]
    elif mode == "base" and ref:
        label, base = f"changes vs {ref}", ["git", "diff", f"{ref}...HEAD"]
    elif mode == "commit" and ref:
        label, base = f"commit {ref}", ["git", "show", "--oneline", "--no-renames", ref]
    elif mode in {"unstaged", "working", "--unstaged"}:
        label, base = "unstaged changes", ["git", "diff"]
    else:
        return REVIEW_USAGE
    names_cmd = ["git", "show", "--name-only", "--format=", ref] if mode == "commit" else [*base, "--name-only"]
    try:
        stat, names = (
            subprocess.run(
                cmd, cwd=cwd, stdin=subprocess.DEVNULL,
                capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=20,
            )
            for cmd in ([*base, "--stat"], names_cmd)
        )
    except Exception as exc:
        return f"Review unavailable: {exc}"
    if stat.returncode != 0:
        from tools.working_diff import git_failure_line

        return git_failure_line(stat.stderr)
    files = [line.strip() for line in (names.stdout or "").splitlines() if line.strip()]
    if not (stat.stdout or "").strip() and not files:
        return f"No {label}."
    shown = "\n".join(f"  - {f}" for f in files[:30])
    extra = f"\n  ... and {len(files) - 30} more" if len(files) > 30 else ""
    return "\n".join(
        [
            f"Review target: {label}",
            "",
            (stat.stdout or "").rstrip(),
            "",
            "Changed files:",
            shown or "  (none listed)",
            extra,
            "",
            "To run a deeper model review, send:",
            f"Review the {label}. Inspect the changed files and report prioritized bugs, "
            "security issues, regressions, missing tests, and UX risks. Do not edit files.",
        ]
    )


def doctor_output(provider: str, model: str, arg: str = "") -> str:
    """Quick setup check of the running install."""
    checks = [
        ("Python", sys.version.split()[0]),
        ("Git", "found" if shutil.which("git") else "missing"),
        ("Node", "found" if shutil.which("node") else "missing"),
        ("JettsTUI home", display_jettstui_home()),
        ("Provider", provider or "unknown"),
        ("Model", model or "unknown"),
        (".env", "found" if (get_jettstui_home() / ".env").exists() else "missing"),
    ]
    lines = ["Doctor: quick runtime check", ""]
    for name, value in checks:
        glyph = "✓" if value not in {"missing", "unknown"} else "⚠"
        lines.append(f"  {glyph} {name:<16} {value}")
    if arg.strip().lower() == "full":
        lines.extend(["", "For the full diagnostic suite, run: jettstui doctor"])
    else:
        lines.extend(["", "Use /doctor full for the external full-suite command hint."])
    return "\n".join(lines)
