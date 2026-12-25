"""Note browsing and editing behind the desktop Brain page."""

from __future__ import annotations

import pytest

from jettstui import brain


@pytest.fixture
def vault(tmp_path):
    root = tmp_path / "vault"
    (root / "01-Projects").mkdir(parents=True)
    (root / ".obsidian").mkdir()
    (root / "Home.md").write_text("# Home\nSee [[01-Projects/Alpha|Alpha]]\n", encoding="utf-8")
    (root / "01-Projects" / "Alpha.md").write_text("# Alpha\nShips on Friday\n", encoding="utf-8")
    (root / ".obsidian" / "secret.md").write_text("hidden", encoding="utf-8")
    (tmp_path / "outside.md").write_text("outside", encoding="utf-8")
    return root


def test_lists_notes_without_hidden_folders(vault):
    assert {n["path"] for n in brain.list_notes(vault)} == {"Home.md", "01-Projects/Alpha.md"}


def test_read_returns_backlinks(vault):
    assert brain.read_note("01-Projects/Alpha.md", vault)["backlinks"] == ["Home.md"]


@pytest.mark.parametrize("path", [
    "../outside.md", "..\\outside.md", ".obsidian/secret.md", "", "Home.txt", "C:/outside.md", "a/../../outside.md",
])
def test_paths_outside_the_notes_are_refused(vault, path):
    with pytest.raises((ValueError, FileNotFoundError)):
        brain.read_note(path, vault)
    with pytest.raises((ValueError, brain.NoteConflictError)):
        brain.write_note(path, "x", None, vault)
    assert (vault.parent / "outside.md").read_text(encoding="utf-8") == "outside"


def test_save_refuses_to_overwrite_a_change_made_elsewhere(vault):
    opened = brain.read_note("Home.md", vault)
    (vault / "Home.md").write_text("edited in Obsidian", encoding="utf-8")
    with pytest.raises(brain.NoteConflictError):
        brain.write_note("Home.md", "mine", opened["hash"], vault)
    assert (vault / "Home.md").read_text(encoding="utf-8") == "edited in Obsidian"


def test_save_round_trips_and_keeps_line_endings(vault):
    (vault / "Home.md").write_bytes(b"one\r\ntwo\r\n")
    opened = brain.read_note("Home.md", vault)
    saved = brain.write_note("Home.md", opened["content"] + "three\r\n", opened["hash"], vault)
    assert (vault / "Home.md").read_bytes() == b"one\r\ntwo\r\nthree\r\n"
    assert brain.read_note("Home.md", vault)["hash"] == saved["hash"]


def test_create_never_replaces_an_existing_note(vault):
    brain.write_note("02-Knowledge/New.md", "hi", None, vault)
    with pytest.raises(brain.NoteConflictError):
        brain.write_note("02-Knowledge/New.md", "again", None, vault)


def test_search_finds_names_before_text(vault):
    (vault / "Friday.md").write_text("plans", encoding="utf-8")
    hits = brain.search_notes("friday", vault)
    assert [h["path"] for h in hits] == ["Friday.md", "01-Projects/Alpha.md"]
    assert hits[1]["line"] == 2
