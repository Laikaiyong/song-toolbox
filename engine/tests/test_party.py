import io
import json
import socket
from types import SimpleNamespace

import numpy as np
import pytest
import soundfile as sf
from fastapi.testclient import TestClient
from test_app import add, client, library, tone  # noqa: F401

from song_toolbox.party import create_party_app, pick_address
from song_toolbox.recordings import Recordings
from song_toolbox.render import RATE
from song_toolbox.singers import SingerQueue


@pytest.fixture
def song(client, library, tmp_path):  # noqa: F811
    song_id = add(client, tone(tmp_path / "a.wav", hz=440, seconds=6)).json()["id"]
    folder = library.folder(song_id)
    tone(folder / "backing.flac", hz=440, seconds=6)
    tone(folder / "vocals.flac", hz=1500, seconds=6)
    library.update(song_id, status="ready")
    return song_id


def singers(client):  # noqa: F811
    return [e["singer"] for e in client.get("/api/queue").json()]


def test_queue_order_can_change_and_survives_a_restart(client, library, song):  # noqa: F811
    for name in ("Ann", "Bo", "Cy"):
        client.post("/api/queue", json={"song_id": song, "singer": name})
    last = client.get("/api/queue").json()[-1]["id"]
    client.post(f"/api/queue/{last}/move", json={"step": -1})
    assert singers(client) == ["Ann", "Cy", "Bo"]
    client.delete(f"/api/queue/{last}")
    assert [e["singer"] for e in SingerQueue(library).all()] == ["Ann", "Bo"]


def test_removed_song_leaves_the_queue(client, song):  # noqa: F811
    client.post("/api/queue", json={"song_id": song, "singer": "Ann"})
    client.delete(f"/api/songs/{song}")
    assert singers(client) == []


def test_song_without_karaoke_cannot_be_queued(client, library, song):  # noqa: F811
    library.update(song, status="added")
    assert client.post("/api/queue", json={"song_id": song}).status_code == 409


def test_phones_need_the_code_and_reach_nothing_else(library, song):  # noqa: F811
    queue = SingerQueue(library)
    phone = TestClient(create_party_app(library, queue, "secret"))
    body = {"song_id": song, "singer": "Ann"}
    assert phone.get("/wrong/songs").status_code == 404
    assert phone.post("/wrong/queue", json=body).status_code == 404
    assert phone.get("/api/songs").status_code == 404
    assert phone.post("/secret/queue", json=body | {"singer": "  "}).status_code == 422
    assert phone.post("/secret/queue", json=body).status_code == 201
    assert [e["singer"] for e in queue.all()] == ["Ann"]


def record(client, song, voice, **details):  # noqa: F811
    wav = io.BytesIO()
    sf.write(wav, voice, RATE, format="WAV")
    details = {"song_id": song, "start": 0, "rate": 1, "semitones": 0} | details
    return client.post("/api/recordings", files={"file": ("v.wav", wav.getvalue())}, data={"details": json.dumps(details)})


def test_voice_lands_on_the_music_where_it_was_sung(client, library, song):  # noqa: F811
    click = np.zeros(2 * RATE, np.float32)
    click[RATE] = 1
    take = record(client, song, click, start=2, rate=2).json()
    url = f"/api/recordings/{take['id']}"
    levels = {"voice": 0.9, "backing": 0, "vocals": 0, "nudge": 0.25}
    client.put(f"{url}/levels", json=levels)
    mix = Recordings(library).mixdown(take["id"])
    # The song runs 6 s, so 3 s at double speed. Starting 1 s in leaves 2 s for the take.
    assert mix.shape[1] == pytest.approx(2 * RATE, abs=RATE * 0.05)
    assert np.abs(mix[0]).argmax() == pytest.approx(1.25 * RATE, abs=20)
    assert client.post(f"{url}/export", json={"format": "mp3"}).status_code == 200


VIDEO = {"link": "https://youtu.be/dQw4w9WgXcQ", "title": "A song", "artist": "A channel"}


def test_a_take_sung_to_a_video_is_the_voice_alone(client, library, song):  # noqa: F811
    click = np.zeros(2 * RATE, np.float32)
    click[RATE] = 0.5
    take = record(client, None, click, start=90, rate=0.75, video=VIDEO, singer="Ann").json()
    assert (take["title"], take["video"]) == ("A song", {"service": "youtube", "url": "https://www.youtube.com/watch?v=dQw4w9WgXcQ"})
    voice = Recordings(library).mixdown(take["id"])
    assert voice.shape[1] == 2 * RATE and np.abs(voice[0]).argmax() == pytest.approx(RATE, abs=20)
    assert client.post(f"/api/recordings/{take['id']}/export", json={"format": "mp3"}).status_code == 200


def test_a_take_belongs_to_one_song_or_one_video(client, song):  # noqa: F811
    voice = np.ones(RATE, np.float32)
    for bad in ({"video": VIDEO}, {"song_id": None}, {"song_id": None, "video": VIDEO | {"link": "https://evil.example/a"}}):
        assert record(client, song, voice, **bad).status_code == 422


def test_the_voice_outlives_its_song(client, library, song):  # noqa: F811
    take = record(client, song, np.ones(RATE, np.float32)).json()
    client.delete(f"/api/songs/{song}")
    assert Recordings(library).mixdown(take["id"]).shape[1] == RATE


def test_unreadable_or_empty_recording_is_refused(client, song):  # noqa: F811
    assert record(client, song, np.zeros(0, np.float32)).status_code == 422
    assert record(client, song, np.zeros(100, np.float32), rate=9).status_code == 422
    assert client.get("/api/recordings").json() == []


def test_phone_link_uses_the_wifi_address_even_with_a_vpn():
    def entry(address, broadcast=None, ptp=None):
        return [SimpleNamespace(family=socket.AF_INET, address=address, broadcast=broadcast, ptp=ptp)]

    vpn = {"utun4": entry("10.5.0.2", ptp="10.5.0.2"), "lo0": entry("127.0.0.1")}
    assert pick_address(vpn) is None
    assert pick_address(vpn | {"en0": entry("192.168.1.7", "192.168.1.255")}) == "192.168.1.7"
