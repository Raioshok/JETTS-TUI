"""A prompting command must not read the worker's request pipe."""

import io
import sys

import pytest

import cli as cli_mod
from tui_gateway import slash_worker


@pytest.fixture
def pipe(monkeypatch):
    stdin = io.StringIO('{"id": 2, "command": "/cron"}\n')
    monkeypatch.setattr(sys, "stdin", stdin)
    return stdin


def test_reload_mcp_cancels_and_leaves_the_next_request(monkeypatch, pipe):
    cli = object.__new__(cli_mod.JettsTUICLI)
    cli._app = None
    reloads = []
    monkeypatch.setattr(cli, "_reload_mcp", lambda: reloads.append(1), raising=False)
    monkeypatch.setattr(cli, "process_command", cli._confirm_and_reload_mcp, raising=False)
    monkeypatch.setattr(cli_mod, "load_cli_config", lambda: {})

    assert "cancelled" in slash_worker._run(cli, "/reload-mcp")
    assert reloads == []
    assert sys.stdin is pipe
    assert '"/cron"' in pipe.readline()


def test_request_pipe_is_restored_when_a_command_fails(pipe):
    class Cli:
        def process_command(self, _cmd):
            input("Name: ")

    with pytest.raises(EOFError):
        slash_worker._run(Cli(), "/pet")
    assert sys.stdin is pipe
