import io
import json
import zipfile

import pytest

from song_toolbox import links, songlists
from song_toolbox.songlists import BadList, Shelf, read_file, read_text
from test_app import add, client, library, tone  # noqa: F401


def song(title, artist, song_id="x"):
    return {"id": song_id, "title": title, "artist": artist}


def spotify_zip():
    def track(title, artist):
        return {"track": {"trackName": title, "artistName": artist, "albumName": "", "trackUri": ""}, "episode": None, "localTrack": None}

    podcast = {"track": None, "episode": {"episodeName": "Talk"}, "localTrack": None}
    files = {
        "Playlist1.json": {"playlists": [
            {"name": "Road trip", "items": [track("Africa", "Toto"), podcast, track("Africa", "Toto"), track("晴天", "周杰倫")]},
            {"name": "Only talk", "items": [podcast]},
        ]},
        "YourLibrary.json": {"tracks": [{"artist": "Queen", "album": "", "track": "Bohemian Rhapsody", "uri": ""}], "albums": []},
        "Userdata.json": {"email": "someone@example.com"},
    }
    box = io.BytesIO()
    with zipfile.ZipFile(box, "w") as z:
        for name, data in files.items():
            z.writestr(f"Spotify Account Data/{name}", json.dumps(data))
    return box.getvalue()


def test_spotify_download_gives_playlists_and_liked_songs():
    assert read_file("my_spotify_data.zip", spotify_zip()) == [
        {"name": "Road trip", "songs": [{"title": "Africa", "artist": "Toto"}, {"title": "晴天", "artist": "周杰倫"}]},
        {"name": "Liked songs", "songs": [{"title": "Bohemian Rhapsody", "artist": "Queen"}]},
    ]


@pytest.mark.parametrize("name, data", [
    ("Mix.csv", '\ufeff"Track URI","Track Name","Artist Name(s)"\n"spotify:track:1","Hey, Jude","The Beatles"\n'.encode()),
    ("Mix.csv", "title;artist\nHey, Jude;The Beatles\n".encode()),
    ("Mix.txt", "Name\tArtist\tComposer\rHey, Jude\tThe Beatles\tPaul\r".encode("utf-16")),
    ("Mix.txt", b"1. The Beatles - Hey, Jude\n\n"),
])
def test_tables_and_plain_lists(name, data):
    assert read_file(name, data) == [{"name": "Mix", "songs": [{"title": "Hey, Jude", "artist": "The Beatles"}]}]


@pytest.mark.parametrize("name, data", [
    ("a.json", b"[1]"), ("a.json", b"{oops"), ("a.json", b'{"playlists": 5}'), ("a.zip", b""), ("a.txt", b"\n\n"),
])
def test_files_without_songs_are_refused(name, data):
    with pytest.raises(BadList):
        read_file(name, data)


def test_pasted_links_are_refused_with_a_reason():
    with pytest.raises(BadList, match="links"):
        read_text("https://open.spotify.com/track/4uLU6hMCjMI75M1A2tKUQC")


def test_a_zip_that_unpacks_too_large_is_refused(monkeypatch):
    monkeypatch.setattr(songlists, "MOST_BYTES", 100)
    with pytest.raises(BadList, match="too large"):
        read_file("a.zip", spotify_zip())


@pytest.mark.parametrize("wanted, have", [
    (("Dreams - 2004 Remaster", "Fleetwood Mac"), ("Dreams", "Fleetwood Mac")),
    (("Dreams - Remastered 2004", "Fleetwood Mac"), ("Dreams", "Fleetwood Mac")),
    (("Señorita", "Shawn Mendes, Camila Cabello"), ("Senorita (feat. Camila Cabello)", "Shawn Mendes")),
    (("Don't Stop Believin'", "Journey"), ("Don’t Stop Believin’", "journey")),
    (("Hey Jude", "The Beatles"), ("Hey Jude", "Beatles")),
    (("Africa", "Toto"), ("Toto - Africa", "Unknown artist")),
    (("Toto", "Africa"), ("Africa", "Toto")),
    (("晴天", "周杰倫"), ("晴天", "周杰倫")),
    (("晴天", "周杰倫"), ("晴天", "周杰伦")),
    (("晴天", "Jay Chou"), ("晴天", "周杰倫")),
    (("江南", "JJ Lin"), ("江南", "林俊傑")),
    (("醜八怪", "薛之謙"), ("丑八怪", "薛之谦")),
    (("演員", "Joker Xue"), ("演员", "薛之谦")),
    (("晴天", "Jay Chou"), ("周杰倫 - 晴天", "Unknown artist")),
    (("晴天", "Jay Chou"), ("晴天", "周杰倫 Jay Chou")),
])
def test_the_same_song_is_found(wanted, have):
    assert Shelf([song(*have)]).find(*wanted) == "x"


@pytest.mark.parametrize("wanted, have", [
    (("Hello", "Adele"), ("Hello", "Lionel Richie")),
    (("Dreams - Live", "Fleetwood Mac"), ("Dreams", "Fleetwood Mac")),
    (("Africa", "Toto"), ("Africa", "Unknown artist")),
    (("???", "A"), ("!!!", "A")),
    (("晴天", "Jay Chou"), ("晴天", "林俊傑")),
    (("Toto", ""), ("Toto - Africa", "Unknown artist")),
])
def test_a_different_song_is_not(wanted, have):
    assert Shelf([song(*have)]).find(*wanted) is None


def bring(client, text):  # noqa: F811
    lists = client.post("/api/playlists/read", data={"text": text}).json()
    return client.post("/api/playlists/bring", json={"lists": lists}).json()["playlists"]


def test_a_playlist_fills_in_when_the_file_is_added(client, tmp_path):  # noqa: F811
    made = bring(client, "Toto - Africa\nQueen - Innuendo")[0]
    assert (made["name"], made["songs"], [w["title"] for w in made["wanted"]]) == ("My list", [], ["Africa", "Innuendo"])

    song_id = add(client, tone(tmp_path / "Toto - Africa.wav")).json()["id"]
    after = client.get("/api/playlists").json()[0]
    assert (after["songs"], [w["title"] for w in after["wanted"]]) == ([song_id], ["Innuendo"])

    client.delete(f"/api/playlists/{made['id']}/songs/{song_id}")
    assert client.get("/api/playlists").json()[0]["songs"] == []


def test_bringing_a_playlist_again_adds_only_what_is_new(client):  # noqa: F811
    bring(client, "Toto - Africa")
    lists = bring(client, "Toto - Africa\nQueen - Innuendo")
    assert len(lists) == 1 and [w["title"] for w in lists[0]["wanted"]] == ["Africa", "Innuendo"]


def test_an_own_playlist_with_the_same_name_is_left_alone(client):  # noqa: F811
    client.post("/api/playlists", json={"name": "My list"})
    assert [len(p["wanted"]) for p in bring(client, "Toto - Africa")] == [0, 1]


def test_a_video_is_kept_with_a_wanted_song(client, monkeypatch):  # noqa: F811
    video = {"service": "youtube", "url": "https://www.youtube.com/watch?v=jNQXAC9IVRw"}
    monkeypatch.setattr(links, "look_up", lambda _: video | {"title": "Africa karaoke", "artist": "Someone"})
    made = bring(client, "Toto - Africa")[0]
    url = f"/api/playlists/{made['id']}/wanted/{made['wanted'][0]['id']}"
    assert client.put(url, json={"link": "x"}).json()[0]["wanted"][0]["video"] == video
    assert client.delete(url).json()[0]["wanted"] == []
    assert client.put(url, json={"link": "x"}).status_code == 404


def test_the_preview_counts_songs_that_are_here(client, tmp_path):  # noqa: F811
    add(client, tone(tmp_path / "Toto - Africa.wav"))
    files = {"file": ("my_spotify_data.zip", spotify_zip())}
    assert [(p["name"], p["here"]) for p in client.post("/api/playlists/read", files=files).json()] == [("Road trip", 1), ("Liked songs", 0)]
    assert client.get("/api/playlists").json() == []
