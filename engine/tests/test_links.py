import httpx
import pytest
from fastapi.testclient import TestClient
from test_app import client, library  # noqa: F401

from song_toolbox import links
from song_toolbox.party import create_party_app
from song_toolbox.singers import SingerQueue

VIDEO = "https://www.youtube.com/watch?v=M7lc1UVf-VE"


@pytest.mark.parametrize(
    "text",
    [
        "https://youtu.be/M7lc1UVf-VE?si=abc",
        "https://m.youtube.com/watch?list=PL1&v=M7lc1UVf-VE&t=9",
        "https://music.youtube.com/watch?v=M7lc1UVf-VE",
        "youtube.com/shorts/M7lc1UVf-VE",
    ],
)
def test_every_kind_of_youtube_link_is_the_same_video(text):
    assert links.parse(text) == ("youtube", VIDEO)


def test_vimeo_and_soundcloud_links():
    assert links.parse("https://vimeo.com/76979871/ab12?share=copy") == ("vimeo", "https://vimeo.com/76979871/ab12")
    assert links.parse("https://soundcloud.com/forss/flickermood?in=x") == ("soundcloud", "https://soundcloud.com/forss/flickermood")


@pytest.mark.parametrize(
    "text",
    [
        "https://open.spotify.com/track/1",
        "https://youtube.com.evil.example/watch?v=M7lc1UVf-VE",
        "https://evil.example/?u=youtube.com",
        "http://127.0.0.1:4870/api/songs",
        "https://www.youtube.com/@someone",
        "https://soundcloud.com/forss/sets",
        "javascript:alert(1)",
        "",
    ],
)
def test_other_links_are_refused(text):
    with pytest.raises(links.BadLink):
        links.parse(text)


@pytest.fixture
def service(monkeypatch):
    """Answers in place of the real services."""
    reply = {"status": 200, "json": {"title": "Song (Karaoke)", "author_name": "Channel"}}

    def get(url, **_):
        return httpx.Response(reply["status"], json=reply["json"], request=httpx.Request("GET", url))

    monkeypatch.setattr(links.httpx, "get", get)
    return reply


def test_link_joins_the_queue_and_survives_a_restart(client, library, service):  # noqa: F811
    entry = client.post("/api/queue", json={"link": "https://youtu.be/M7lc1UVf-VE", "singer": "Ann"}).json()[0]
    assert (entry["title"], entry["artist"], entry["video"]["url"]) == ("Song (Karaoke)", "Channel", VIDEO)
    assert SingerQueue(library).all() == [entry]


def test_video_that_may_not_be_embedded_is_explained(client, service):  # noqa: F811
    service["status"] = 401
    reply = client.post("/api/queue", json={"link": VIDEO})
    assert reply.status_code == 409 and "another version" in reply.json()["detail"]
    assert client.get("/api/queue").json() == []


def test_a_song_or_a_link_but_not_both_or_neither(client, service):  # noqa: F811
    assert client.post("/api/queue", json={"singer": "Ann"}).status_code == 422
    assert client.post("/api/queue", json={"song_id": "0" * 16, "link": VIDEO}).status_code == 422


def test_phones_can_send_links(library, service):  # noqa: F811
    queue = SingerQueue(library)
    phone = TestClient(create_party_app(library, queue, "secret"))
    assert phone.post("/secret/queue", json={"link": VIDEO, "singer": "Bo"}).status_code == 201
    assert phone.post("/secret/queue", json={"link": "https://example.com", "singer": "Bo"}).status_code == 409
    assert [e["singer"] for e in queue.all()] == ["Bo"]
