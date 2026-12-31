import httpx
import pytest
from song_toolbox import stores
from test_app import add, client, library, tone  # noqa: F401


@pytest.fixture
def shop(monkeypatch):
    asked = []

    def answer(songs):
        def get(url, params, timeout):
            asked.append(params)
            return httpx.Response(200, json={"results": songs}, request=httpx.Request("GET", url))

        monkeypatch.setattr(stores.httpx, "get", get)
        return asked

    return answer


def song(title, artist, price=3.9):
    return {"trackName": title, "artistName": artist, "trackPrice": price, "currency": "MYR", "trackViewUrl": "https://music.apple.com/my/album/1?i=2"}


def test_finds_the_song_itself_in_the_chosen_country(client, shop):  # noqa: F811
    asked = shop([
        song("晴天 (Live)", "周杰伦"), song("晴天", "Someone Else"), song("晴天", "周杰伦", price=-1), song("晴天", "周杰伦"),
    ])
    client.put("/api/settings", json={"country": "MY"})
    found = client.get("/api/stores/find", params={"title": "晴天", "artist": "Jay Chou"}).json()
    assert asked[0]["country"] == "MY"
    assert (found["itunes"]["artist"], found["itunes"]["price"], found["itunes"]["currency"]) == ("周杰伦", 3.9, "MYR")
    assert found["itunes"]["url"] == "https://music.apple.com/my/album/1?i=2&app=itunes"


def test_says_so_when_only_other_versions_are_sold(client, shop):  # noqa: F811
    shop([song("Hello (Karaoke)", "Adele Tribute")])
    client.put("/api/settings", json={"country": "MY"})
    assert client.get("/api/stores/find", params={"title": "Hello", "artist": "Adele"}).json()["itunes"] is None


def test_a_translated_name_is_offered_as_a_guess(client, shop):  # noqa: F811
    shop([song("Someone's Song", "Someone Else"), song("Sunny Day", "Jay Chou"), song("Sunny Day (Live)", "Jay Chou")])
    client.put("/api/settings", json={"country": "MY"})
    found = client.get("/api/stores/find", params={"title": "晴天", "artist": "周杰倫"}).json()["itunes"]
    assert (found["title"], found["same_name"]) == ("Sunny Day", False)


def test_a_file_bought_under_another_name_fills_the_gap(client, library, tmp_path):  # noqa: F811
    client.post("/api/playlists/bring", json={"lists": [{"name": "A", "songs": [{"title": "晴天", "artist": "周杰倫"}]}]})
    made = client.get("/api/playlists").json()[0]
    song_id = add(client, tone(tmp_path / "a.wav")).json()["id"]
    client.patch(f"/api/songs/{song_id}", json={"title": "Sunny Day", "artist": "Jay Chou"})
    assert client.get("/api/playlists").json()[0]["songs"] == []
    client.put(f"/api/playlists/{made['id']}/wanted/{made['wanted'][0]['id']}/sold-as", json={"title": "Sunny Day", "artist": "Jay Chou"})
    after = client.get("/api/playlists").json()[0]
    assert (after["songs"], after["wanted"]) == ([song_id], [])


def test_a_country_without_the_store_is_not_asked(client, shop):  # noqa: F811
    asked = shop([song("Hello", "Adele")])
    client.put("/api/settings", json={"country": "CN"})
    assert client.get("/api/stores/find", params={"title": "Hello", "artist": "Adele"}).json()["itunes"] is None
    assert asked == []


@pytest.mark.parametrize("found, country", [("en_US@rg=myzzzz", "MY"), ("en_GB", "GB"), ("zh-Hant_TW", "TW"), ("zh-Hans_CN@calendar=gregorian", "CN"), ("", "US")])
def test_reads_the_region_not_the_language(monkeypatch, found, country):
    stores.home_country.cache_clear()
    monkeypatch.setattr(stores.sys, "platform", "darwin")
    monkeypatch.setattr(stores.subprocess, "run", lambda *_, **__: type("Done", (), {"stdout": found}))
    assert stores.home_country() == country
    stores.home_country.cache_clear()
