"""Songs from a link to a file."""

import httpx
import pytest
from song_toolbox import weblinks
from test_app import client, library, tone  # noqa: F401


@pytest.fixture
def web(monkeypatch, tmp_path):
    sound = tone(tmp_path / "web.wav").read_bytes()
    answers = {
        "band.example/My%20Song.wav": httpx.Response(200, content=sound, headers={"content-type": "audio/wav"}),
        "band.example/get": httpx.Response(200, content=sound, headers={"content-type": "application/octet-stream", "content-disposition": "attachment; filename*=UTF-8''%E6%99%B4%E5%A4%A9.wav"}),
        "band.example/stream/7": httpx.Response(200, content=sound, headers={"content-type": "audio/wav"}),
        "band.example/moved": httpx.Response(302, headers={"location": "/My%20Song.wav"}),
        "band.example/escape": httpx.Response(200, content=sound, headers={"content-type": "audio/wav", "content-disposition": 'attachment; filename="../../../evil.wav"'}),
        "band.example/page": httpx.Response(200, text="<html>", headers={"content-type": "text/html; charset=utf-8"}),
        "band.example/live.m3u8": httpx.Response(200, text="#EXTM3U", headers={"content-type": "application/vnd.apple.mpegurl"}),
        "band.example/fake.mp3": httpx.Response(200, content=b"no" * 500, headers={"content-type": "audio/mpeg"}),
        "band.example/old.mp3": httpx.Response(403),
        "band.example/loop": httpx.Response(302, headers={"location": "/loop"}),
        "short.example/a": httpx.Response(302, headers={"location": "https://r4---sn-abc.googlevideo.com/videoplayback?id=1"}),
        "www.dropbox.com/s/k/demo.wav": httpx.Response(200, content=sound, headers={"content-type": "audio/wav"}),
    }
    asked = []

    def answer(request):
        asked.append(str(request.url))
        return answers.get(request.url.host + request.url.raw_path.decode().split("?")[0], httpx.Response(404))

    monkeypatch.setattr(weblinks.httpx, "stream", httpx.Client(transport=httpx.MockTransport(answer)).stream)
    return asked


def paste(client, link):  # noqa: F811
    return client.post("/api/songs/from-link", json={"link": link})


@pytest.mark.parametrize("link, title", [
    ("https://band.example/My%20Song.wav", "My Song"),
    (" band.example/My%20Song.wav ", "My Song"),
    ("https://band.example/moved", "My Song"),
    ("https://band.example/get", "晴天"),
    ("https://band.example/stream/7", "7"),
    ("https://band.example/escape", "evil"),
])
def test_a_link_to_a_file_becomes_a_song(client, web, link, title):  # noqa: F811
    song = paste(client, link).json()
    assert (song["title"], song["duration"], song["source"]["kind"]) == (title, 4.0, "link")
    assert client.get(f"/api/songs/{song['id']}/audio/original").status_code == 200


def test_the_private_part_of_a_link_is_not_kept(client, library, web):  # noqa: F811
    song = paste(client, "https://ann:pass@band.example/My%20Song.wav?key=secret").json()
    assert song["source"]["url"] == "https://band.example/My%20Song.wav"


def test_dropbox_is_asked_for_the_file(client, web):  # noqa: F811
    assert paste(client, "https://www.dropbox.com/s/k/demo.wav?rlkey=abc&dl=0").status_code == 200
    assert web == ["https://www.dropbox.com/s/k/demo.wav?rlkey=abc&dl=1"]


@pytest.mark.parametrize("link", [
    "https://www.youtube.com/watch?v=jNQXAC9IVRw", "https://youtu.be/jNQXAC9IVRw", "https://r1.googlevideo.com/videoplayback",
    "https://open.spotify.com/track/1", "https://p.scdn.co/mp3-preview/1", "https://music.apple.com/my/album/1",
    "https://vimeo.com/1", "https://www.dailymotion.com/video/x1", "https://cf-media.sndcdn.com/a.mp3", "https://YouTube.com./watch",
])
def test_streaming_services_are_refused_without_being_contacted(client, web, link):  # noqa: F811
    answer = paste(client, link)
    assert answer.status_code == 422 and "does not allow" in answer.json()["detail"]
    assert web == []


def test_a_short_link_to_a_streaming_service_is_refused(client, web):  # noqa: F811
    assert "YouTube does not allow" in paste(client, "https://short.example/a").json()["detail"]
    assert web == ["https://short.example/a"]


@pytest.mark.parametrize("link, why", [
    ("https://band.example/page", "opens a page"), ("https://band.example/live.m3u8", "stream"), ("https://band.example/fake.mp3", "could not be read"),
    ("https://band.example/old.mp3", "private or too old"), ("https://band.example/none.mp3", "No file"), ("https://band.example/loop", "keeps leading"),
    ("file:///etc/hosts", "not a web link"), ("https://[bad", "not a web link"), ("hello there", "not a web link"),
])
def test_anything_else_says_why(client, web, link, why):  # noqa: F811
    answer = paste(client, link)
    assert answer.status_code == 422 and why in answer.json()["detail"]
    assert client.get("/api/songs").json() == []


def test_a_name_that_only_looks_like_a_service_is_fine():
    assert weblinks.service("notyoutube.com") is None
