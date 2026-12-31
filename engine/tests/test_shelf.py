import httpx
import pytest
from song_toolbox import sources
from mutagen.flac import FLAC, Picture
from mutagen.id3 import APIC, ID3
from mutagen.mp4 import MP4, MP4Cover
from test_app import add, client, library, tone  # noqa: F401

PNG = b"\x89PNG\r\n\x1a\n" + b"\0" * 40


def test_cover_is_read_from_common_formats(client, tmp_path):  # noqa: F811
    def mp3(path):
        tags = ID3(path)
        tags.add(APIC(mime="image/png", type=3, data=PNG))
        tags.save()

    def m4a(path):
        file = MP4(path)
        file["covr"] = [MP4Cover(PNG, MP4Cover.FORMAT_PNG)]
        file.save()

    def flac(path):
        file, picture = FLAC(path), Picture()
        picture.data = PNG
        file.add_picture(picture)
        file.save()

    for hz, (name, tag) in enumerate({"mp3": mp3, "m4a": m4a, "flac": flac}.items(), start=300):
        path = tone(tmp_path / f"a.{name}", hz)
        tag(path)
        song = add(client, path).json()
        assert song["cover"], name
        response = client.get(f"/api/songs/{song['id']}/cover")
        assert (response.content, response.headers["content-type"]) == (PNG, "image/png")


def test_a_cover_that_is_not_a_picture_is_ignored(client, tmp_path):  # noqa: F811
    path = tone(tmp_path / "a.mp3")
    tags = ID3(path)
    tags.add(APIC(mime="image/png", type=3, data=b"<script>alert(1)</script>"))
    tags.save()
    song = add(client, path).json()
    assert not song["cover"]
    assert client.get(f"/api/songs/{song['id']}/cover").status_code == 404


def test_favourite_keeps_title(client, tmp_path):  # noqa: F811
    song = add(client, tone(tmp_path / "a.wav")).json()
    after = client.patch(f"/api/songs/{song['id']}", json={"favourite": True}).json()
    assert after == song | {"favourite": True}


def test_playlists(client, tmp_path):  # noqa: F811
    a, b = (add(client, tone(tmp_path / f"{hz}.wav", hz)).json()["id"] for hz in (300, 400))
    url = f"/api/playlists/{client.post('/api/playlists', json={'name': 'Friday'}).json()['id']}"
    for song in (a, b, a):
        client.put(f"{url}/songs/{song}")
    assert client.get("/api/playlists").json()[0]["songs"] == [a, b]
    assert client.put(f"{url}/songs/{'0' * 16}").status_code == 404
    assert client.put(f"/api/playlists/nope/songs/{a}").status_code == 404
    client.delete(f"/api/songs/{a}")
    assert client.get("/api/playlists").json()[0]["songs"] == [b]
    assert client.patch(url, json={"name": "Saturday"}).json()[0]["name"] == "Saturday"
    assert client.delete(url).json() == []


def test_copy_protected_files_say_so(client, tmp_path):  # noqa: F811
    path = tone(tmp_path / "a.m4a")
    data = path.read_bytes()
    at = data.index(b"stsd")
    path.write_bytes(data[:at] + data[at:].replace(b"mp4a", b"drms", 1))
    response = add(client, path)
    assert response.status_code == 422
    assert "copy-protected" in response.json()["detail"]
    (tmp_path / "b.m4p").write_bytes(b"x")
    assert "copy-protected" in add(client, tmp_path / "b.m4p").json()["detail"]


def test_one_quality_of_each_archive_track():
    files = [
        {"name": "a_64.mp3", "title": "A", "length": "100", "size": "10"},
        {"name": "a.mp3", "title": "A", "length": "100.4", "size": "90"},
        {"name": "b.mp3", "title": "B", "length": "50", "size": "30"},
    ]
    assert [f["name"] for f in sources._best(files)] == ["a.mp3", "b.mp3"]


def test_open_licence_claims_outside_label_releases_are_refused(monkeypatch):
    def answer(collection):
        meta = {"licenseurl": "https://creativecommons.org/licenses/by/4.0/", "collection": collection}
        monkeypatch.setattr(sources.httpx, "get", lambda *_, **__: httpx.Response(
            200, json={"metadata": meta, "files": []}, request=httpx.Request("GET", "https://archive.org")
        ))
        return sources.item("x")

    assert answer(["netlabels", "audio"])["tracks"] == []
    with pytest.raises(PermissionError):
        answer(["opensource_audio", "audio"])
