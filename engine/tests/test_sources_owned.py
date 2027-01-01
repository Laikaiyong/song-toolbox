"""Songs from the user's own videos, music server and CDs."""

import plistlib
import subprocess
import sys

import httpx
import pytest
from song_toolbox import discs, servers
from test_app import add, client, library, tone  # noqa: F401


def video(path, *codec, title=None):
    tags = ["-metadata", f"title={title}"] if title else []
    subprocess.run(
        ["ffmpeg", "-v", "error", "-y", "-f", "lavfi", "-i", "testsrc=size=64x64:rate=5:duration=3", "-f", "lavfi", "-i", "sine=440:duration=3",
         "-shortest", *tags, *codec, str(path)], check=True)
    return path


@pytest.mark.parametrize("name, codec", [("a.mp4", ["-c:a", "aac"]), ("a.mov", ["-c:a", "pcm_s16le"]), ("a.webm", ["-c:v", "libvpx", "-c:a", "libopus"]), ("a.mkv", ["-c:a", "flac"])])
def test_a_video_gives_its_sound(client, library, tmp_path, name, codec):  # noqa: F811
    song = add(client, video(tmp_path / name, *codec, title="My concert")).json()
    assert (song["title"], song["file"]) == ("My concert", "original.m4a")
    assert song["duration"] == pytest.approx(3, abs=0.2)
    assert b"vide" not in library.audio(song["id"], "original").read_bytes()
    assert client.get(f"/api/songs/{song['id']}/audio/original").status_code == 200


def test_a_video_without_a_title_uses_its_file_name(client, tmp_path):  # noqa: F811
    assert add(client, video(tmp_path / "Birthday party.mp4")).json()["title"] == "Birthday party"


def test_silent_broken_and_locked_videos_are_refused(client, tmp_path):  # noqa: F811
    subprocess.run(["ffmpeg", "-v", "error", "-f", "lavfi", "-i", "testsrc=size=64x64:rate=5:duration=1", str(tmp_path / "silent.mp4")], check=True)
    (tmp_path / "broken.mp4").write_bytes(b"no" * 500)
    locked = video(tmp_path / "locked.m4v").read_bytes()
    assert locked.count(b"mp4a") >= 1
    (tmp_path / "locked.m4v").write_bytes(locked.replace(b"mp4a", b"drms"))
    answers = {n: add(client, tmp_path / n) for n in ("silent.mp4", "broken.mp4", "locked.m4v")}
    assert {a.status_code for a in answers.values()} == {422}
    assert "copy-protected" in answers["locked.m4v"].json()["detail"]
    assert client.get("/api/songs").json() == []


@pytest.fixture
def navidrome(monkeypatch, tmp_path):
    song = {"id": "s1", "title": "Tagged by the server", "artist": "Ann", "duration": 4, "suffix": "wav"}
    seen = {"file": tone(tmp_path / "server.wav").read_bytes(), "type": "audio/wav", "asked": []}

    def answer(request):
        seen["asked"].append(str(request.url))
        what, sent = request.url.path.split("/")[-1], request.url.params
        if "t" not in sent:
            body = {"status": "failed", "error": {"code": 10}}
        elif sent["t"] != servers.hashlib.md5(("right" + sent["s"]).encode()).hexdigest():
            body = {"status": "failed", "error": {"code": 40}}
        elif what == "download.view":
            return httpx.Response(200, content=seen["file"], headers={"content-type": seen["type"]})
        else:
            body = {"status": "ok", "searchResult3": {"song": [song]}, "song": song}
        return httpx.Response(200, json={"subsonic-response": body})

    web = httpx.Client(transport=httpx.MockTransport(answer))
    monkeypatch.setattr(servers.httpx, "get", web.get)
    monkeypatch.setattr(servers.httpx, "stream", web.stream)
    return seen


def connect(client, password="right"):  # noqa: F811
    return client.put("/api/server", json={"address": "nas.local:4533", "user": "ann", "password": password})


def test_a_song_comes_from_the_users_server(client, library, navidrome):  # noqa: F811
    assert client.get("/api/server/songs", params={"q": "a"}).status_code == 422
    assert connect(client).json() == {"kind": "Subsonic", "url": "http://nas.local:4533", "user": "ann"}
    found = client.get("/api/server/songs", params={"q": "tagged"}).json()[0]
    song = client.post("/api/server/songs", json={"id": found["id"]}).json()
    assert (song["title"], song["artist"], song["source"]["kind"]) == ("Tagged by the server", "Ann", "server")
    assert library.audio(song["id"], "original").read_bytes() == navidrome["file"]


def test_the_password_is_never_sent_or_kept(client, library, navidrome):  # noqa: F811
    connect(client)
    kept = library.root / "server.json"
    assert "right" not in kept.read_text() + "".join(navidrome["asked"])
    # Windows keeps other users out of the home folder in another way.
    assert sys.platform == "win32" or kept.stat().st_mode & 0o077 == 0
    client.delete("/api/server")
    assert not kept.exists() and client.get("/api/server").json() is None


def test_a_wrong_password_connects_nothing(client, navidrome):  # noqa: F811
    assert connect(client, "wrong").status_code == 422
    assert client.get("/api/server").json() is None


def test_an_error_page_is_not_saved_as_a_song(client, navidrome):  # noqa: F811
    connect(client)
    navidrome["type"] = "application/json"
    assert client.post("/api/server/songs", json={"id": "s1"}).status_code == 422
    assert client.get("/api/songs").json() == []


@pytest.fixture
def disc(monkeypatch, tmp_path):
    volume = tmp_path / "Audio CD"
    volume.mkdir()
    for number in (1, 2, 10):
        tone(volume / f"{number} Audio Track.aiff", 200 + number, seconds=2)
    monkeypatch.setattr(discs, "_mounted", lambda: {"disk9": volume})
    return volume


def test_a_disc_gives_its_tracks_in_order(client, library, disc):  # noqa: F811
    found = client.get("/api/discs").json()[0]
    assert [t["number"] for t in found["tracks"]] == [1, 2, 10]
    for _ in range(2):
        song = client.post("/api/discs/disk9/tracks/2", json={"title": "江南", "artist": "JJ Lin"}).json()
    assert (song["title"], song["artist"], song["duration"], song["file"]) == ("江南", "JJ Lin", 2, "original.flac")
    assert len(library.all()) == 1
    assert client.post("/api/discs/disk9/tracks/3", json={"title": "x"}).status_code == 404
    assert client.post("/api/discs/disk1/tracks/1", json={"title": "x"}).status_code == 404


def test_a_disc_is_known_by_its_track_positions(disc):
    # The worked example in MusicBrainz's own description of disc IDs.
    starts = [150, 15363, 32314, 46592, 63414, 80489]
    assert discs.disc_id(starts, 95462) == "49HHV7Eb8UKF3aQiNmu1GR8vKTY-"
    for shift in (0, 150):
        tracks = [{"Point": n, "Start Block": s - shift, "Data": False} for n, s in enumerate(starts, 1)]
        (disc / ".TOC.plist").write_bytes(plistlib.dumps({"Sessions": [{"Leadout Block": 95462 - shift, "Track Array": tracks}]}))
        assert discs._contents(disc) == (starts, 95462)


@pytest.mark.skipif(sys.platform == "win32", reason="Discs are read on a Mac only")
def test_reads_the_mac_list_of_discs(monkeypatch):
    listing = "/dev/disk3s1s1 on / (apfs, sealed)\n/dev/disk9 on /Volumes/Audio CD (cddafs, local, nodev, noowners)\n"
    monkeypatch.setattr(discs.sys, "platform", "darwin")
    monkeypatch.setattr(discs.subprocess, "run", lambda *_, **__: type("Done", (), {"stdout": listing}))
    assert {k: str(v) for k, v in discs._mounted().items()} == {"disk9": "/Volumes/Audio CD"}


@pytest.mark.parametrize("found, exact", [({"id": "x"}, True), ({}, False)])
def test_names_say_if_they_are_only_a_near_match(disc, monkeypatch, found, exact):
    tracks = [{"title": t, "artist-credit": [{"name": "A", "joinphrase": " & "}, {"name": "B"}]} for t in ("One", "Two")]
    answers = [httpx.Response(503), httpx.Response(200, json=found | {"releases": [{"title": "Album", "media": [{"tracks": tracks}]}]})]
    monkeypatch.setattr(discs, "_contents", lambda _: ([150, 9000], 20000))
    monkeypatch.setattr(discs.time, "sleep", lambda _: None)
    monkeypatch.setattr(discs.httpx, "get", lambda url, **_: setattr(a := answers.pop(0), "request", httpx.Request("GET", url)) or a)
    names = discs.names("disk9")
    assert (names["album"], names["exact"], names["tracks"][1]) == ("Album", exact, {"title": "Two", "artist": "A & B"})
