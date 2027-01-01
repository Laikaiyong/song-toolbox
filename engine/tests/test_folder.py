import shutil

import pytest
from song_toolbox.folder import MusicFolder
from song_toolbox.pipeline import Engine
from test_app import client, library, tone  # noqa: F401


@pytest.fixture
def music(tmp_path):
    folder = tmp_path / "music"
    folder.mkdir()
    return folder


@pytest.fixture
def watcher(library, music):  # noqa: F811
    watcher = MusicFolder(library, Engine(library))
    watcher.choose(str(music), prepare=True)
    return watcher


def look(watcher, times=2):
    for _ in range(times):
        watcher.look()


def statuses(library):  # noqa: F811
    return sorted((s["title"], s["status"]) for s in library.all())


def test_songs_already_there_are_added_and_later_ones_are_also_prepared(watcher, library, music, tmp_path):  # noqa: F811
    (music / "Album").mkdir()
    tone(music / "Album" / "old.wav", 300)
    (music / "Album" / "cover.jpg").write_bytes(b"picture")
    look(watcher)
    assert statuses(library) == [("old", "added")]
    tone(music / "new.wav", 400)
    look(watcher)
    assert statuses(library) == [("new", "queued"), ("old", "added")]


def test_a_song_still_being_copied_waits(watcher, library, music, tmp_path):  # noqa: F811
    whole = tone(tmp_path / "a.wav").read_bytes()
    (music / "a.wav").write_bytes(whole[:9000])
    watcher.look()
    (music / "a.wav").write_bytes(whole)
    watcher.look()
    assert library.all() == []
    watcher.look()
    assert [s["duration"] for s in library.all()] == [4]


def test_a_removed_song_stays_away_after_a_restart(watcher, library, music):  # noqa: F811
    tone(music / "a.wav")
    look(watcher)
    library.remove(library.all()[0]["id"])
    look(MusicFolder(library, Engine(library)))
    assert library.all() == []


def test_a_large_arrival_is_not_prepared_unasked(watcher, library, music):  # noqa: F811
    look(watcher)
    for hz in range(300, 311):
        tone(music / f"{hz}.wav", hz, seconds=1)
    look(watcher)
    assert {s["status"] for s in library.all()} == {"added"} and len(library.all()) == 11


def test_locked_and_broken_files_are_counted_and_a_repaired_one_is_added(watcher, library, music, tmp_path):  # noqa: F811
    (music / "a.m4p").write_bytes(b"locked")
    (music / "b.mp3").write_bytes(b"broken")
    look(watcher)
    assert {k: watcher.state()[k] for k in ("added", "locked", "unreadable", "left")} == {"added": 0, "locked": 1, "unreadable": 1, "left": 0}
    shutil.copyfile(tone(tmp_path / "b.mp3"), music / "b.mp3")
    look(watcher)
    assert watcher.state()["added"] == 1 and watcher.state()["unreadable"] == 0


def test_a_disconnected_disk_forgets_nothing(watcher, library, music, tmp_path):  # noqa: F811
    tone(music / "a.wav")
    look(watcher)
    music.rename(tmp_path / "away")
    look(watcher)
    assert not watcher.state()["open"] and watcher.state()["added"] == 1
    assert len(library.all()) == 1


def test_the_copy_does_not_depend_on_the_folder(watcher, library, music):  # noqa: F811
    path = tone(music / "a.wav")
    path.chmod(0o444)
    whole = path.read_bytes()
    look(watcher)
    path.chmod(0o644)
    path.write_bytes(b"changed")
    song = library.all()[0]["id"]
    assert library.audio(song, "original").read_bytes() == whole


def test_whole_disks_and_the_library_itself_are_refused(client, library, music, monkeypatch):  # noqa: F811
    monkeypatch.setenv("HOME", str(music.parent))
    monkeypatch.setenv("USERPROFILE", str(music.parent))
    for path in ("/", str(music.parent), str(library.root / "songs"), str(music / "missing"), "music"):
        assert client.put("/api/folder", json={"path": path}).status_code == 422, path
    assert client.put("/api/folder", json={"path": str(music), "prepare": False}).json()["path"] == str(music.resolve())
    assert client.delete("/api/folder").json()["path"] is None
