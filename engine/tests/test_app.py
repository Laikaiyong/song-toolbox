import math
import subprocess

import pytest
from fastapi.testclient import TestClient

from song_toolbox import lyrics as ly
from song_toolbox.app import PORT, create_app
from song_toolbox.library import Library, write_json
from song_toolbox.pipeline import Engine


@pytest.fixture
def library(tmp_path):
    return Library(tmp_path / "home")


@pytest.fixture
def client(library):
    return TestClient(create_app(library, Engine(library)), base_url=f"http://127.0.0.1:{PORT}")


def tone(path, hz=440, seconds=4):
    subprocess.run(
        ["ffmpeg", "-v", "error", "-y", "-f", "lavfi", "-i", f"sine={hz}:duration={seconds}:sample_rate=44100", str(path)],
        check=True,
    )
    return path


def add(client, path):
    return client.post("/api/songs", files={"file": (path.name, path.read_bytes())})


def test_same_file_twice_is_one_song(client, tmp_path):
    path = tone(tmp_path / "a.wav")
    assert add(client, path).json()["id"] == add(client, path).json()["id"]
    assert len(client.get("/api/songs").json()) == 1


def test_broken_file_is_refused_and_leaves_nothing(client, tmp_path):
    (tmp_path / "bad.mp3").write_bytes(b"not audio" * 100)
    assert add(client, tmp_path / "bad.mp3").status_code == 422
    assert client.get("/api/songs").json() == []


def test_other_websites_cannot_drive_the_app(client):
    assert client.get("/api/songs", headers={"origin": "https://evil.example"}).status_code == 403
    assert client.get("/api/songs", headers={"host": "evil.example"}).status_code == 403


def test_paste_edit_and_restore_lyrics(client, library, tmp_path):
    song = add(client, tone(tmp_path / "a.wav")).json()["id"]
    url = f"/api/songs/{song}/lyrics"
    assert client.put(url, json={"text": "hello"}).status_code == 409
    line = ly.Line([ly.Word("hollow", 1, 1.5), ly.Word("world", 1.5, 2)])
    write_json(library.folder(song) / "heard.json", {"language": "en", "lines": ly.to_json([line])})

    assert client.put(url, json={"text": "hello world"}).json()["lines"][0]["words"][0] == {
        "text": "hello", "start": 1, "end": 1.5,
    }
    moved = client.patch(f"{url}/0", json={"shift": 0.5}).json()
    assert moved["lines"][0]["words"][0]["start"] == 1.5
    assert client.delete(url).json()["lines"][0]["words"][0]["text"] == "hollow"


def test_export_changes_pitch_and_length(client, tmp_path):
    import numpy as np

    from song_toolbox.render import RATE, decode

    song = add(client, tone(tmp_path / "a.wav", hz=440, seconds=4)).json()["id"]
    body = {"title": "Up", "format": "flac", "tracks": [{"id": song, "semitones": 12, "rate": 2, "offset": 1}]}
    response = client.post("/api/export", json=body)
    assert response.status_code == 200
    out = tmp_path / "out.flac"
    out.write_bytes(response.content)
    audio = decode(out)[0]
    assert math.isclose(len(audio) / RATE, 3, abs_tol=0.05)
    middle = audio[int(1.5 * RATE) : int(2.5 * RATE)]
    assert abs(np.abs(np.fft.rfft(middle)).argmax() - 880) < 5
