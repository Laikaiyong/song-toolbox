"""Listening again, effects, the tune, videos and news of a new version."""

import io
import subprocess
import tomllib
from pathlib import Path

import httpx
import json
import numpy as np
import pytest
import soundfile as sf
from song_toolbox import __version__, effects, music, updates, video
from song_toolbox import lyrics as ly
from song_toolbox.lyrics import Line, Word
from song_toolbox.pipeline import LANGUAGES, Engine
from song_toolbox.render import RATE
from test_app import add, client, library, tone  # noqa: F401
from test_party import record, song  # noqa: F401

ROOT = Path(__file__).parents[2]


def test_the_version_is_the_same_everywhere():
    package = json.loads((ROOT / "web/package.json").read_text())
    project = tomllib.loads((ROOT / "engine/pyproject.toml").read_text())
    assert package["version"] == project["project"]["version"] == __version__


def test_the_languages_are_the_ones_whisper_knows():
    from faster_whisper.tokenizer import _LANGUAGE_CODES

    assert LANGUAGES == set(_LANGUAGE_CODES)


def lines(*texts, every=3.0):
    return [Line([Word(w, i * every + n * 0.4 + 1, i * every + n * 0.4 + 1.4) for n, w in enumerate(ly.split_words(t))]) for i, t in enumerate(texts)]


def test_listening_again_replaces_the_words_and_keeps_the_rest(client, library, song, monkeypatch):  # noqa: F811
    asked = []
    engine = Engine(library)
    monkeypatch.setattr(engine, "_prepare", lambda _: None)
    monkeypatch.setattr(engine, "_listen", lambda vocals, language: (asked.append(language), ("ja", lines("新しい歌")))[1])
    library.update(song, analysis={"key": 3})
    assert client.post(f"/api/songs/{song}/listen", json={"language": "xx"}).status_code == 422
    assert client.post(f"/api/songs/{song}/listen", json={"language": "ja"}).json()["status"] == "queued"
    assert client.post(f"/api/songs/{song}/listen", json={}).status_code == 409
    engine.process(song)
    kept, words = library.get(song), library.lyrics(song)
    assert (asked, kept["status"], kept["analysis"], kept["listen_again"]) == (["ja"], "ready", {"key": 3}, None)
    assert words["language"] == "ja" and ly.from_json(words["lines"])[0].text == "新しい歌"


def test_old_words_stay_when_listening_again_fails(client, library, song, monkeypatch):  # noqa: F811
    library.save_lyrics(song, lines("the old words"), "en", "supplied")
    engine = Engine(library)

    def fail(*_):
        raise RuntimeError("no memory")

    monkeypatch.setattr(engine, "_prepare", lambda _: None)
    monkeypatch.setattr(engine, "_listen", fail)
    client.post(f"/api/songs/{song}/listen", json={})
    with pytest.raises(RuntimeError):
        engine.process(song)
    assert ly.from_json(library.lyrics(song)["lines"])[0].text == "the old words"


def test_effects_ring_after_the_voice_and_leave_it_alone_when_off():
    click = np.zeros((2, RATE), np.float32)
    click[:, 1000] = 0.5
    assert np.array_equal(effects.add(click, reverb=0, echo=0), click)
    wet = effects.add(click, reverb=0, echo=0.5)
    late = 1000 + round(effects.ECHO_GAP * RATE)
    assert wet.shape == click.shape and wet[0, late] == pytest.approx(wet[0, 1000] / 2, abs=1e-3)
    room = effects.add(click, reverb=1, echo=0)
    assert np.abs(room[:, 3000:20000]).max() > 10 * np.abs(click[:, 3000:20000]).max()


def test_the_browser_gets_the_same_effect_as_a_saved_file(client):  # noqa: F811
    import io

    sound, rate = sf.read(io.BytesIO(client.get("/api/effects/echo.wav").content), dtype="float32")
    assert rate == RATE and np.array_equal(sound.T, effects.echo())
    assert client.get("/api/effects/other.wav").status_code == 422


def test_old_takes_stay_dry_and_new_ones_get_a_little_reverb(client, library, song):  # noqa: F811
    take = record(client, song, np.ones(RATE, np.float32) * 0.1).json()
    assert take["levels"]["reverb"] == 0.2
    file = library.root / "recordings" / take["id"] / "take.json"
    old = json.loads(file.read_text())
    del old["levels"]["reverb"], old["levels"]["echo"]
    file.write_text(json.dumps(old))
    assert client.get("/api/recordings").json()[0]["levels"]["reverb"] == 0


def test_the_tune_of_a_voice(tmp_path):
    parts = [0.5 * np.sin(2 * np.pi * hz * np.arange(RATE) / RATE) for hz in (220, 261.63, 0, 329.63)]
    sf.write(tmp_path / "v.wav", np.concatenate(parts), RATE)
    notes = music.melody(str(tmp_path / "v.wav"))
    assert [n[2] for n in notes] == [57, 60, 64]
    assert [n[0] for n in notes] == pytest.approx([0, 1, 3], abs=0.12)
    sf.write(tmp_path / "silent.wav", np.zeros(RATE), RATE)
    assert music.melody(str(tmp_path / "silent.wav")) == []


def test_lines_never_share_the_screen_and_show_before_they_are_sung():
    sung = lines("one two", "three four", "five six") + [Line([Word("late", 40, 41)])]
    shown = video.schedule(sung, 60)
    assert [s.line for s in shown] == [0, 1, 2, 3]
    assert all(a.end <= b.begin for a, b in zip(shown, shown[1:]))
    assert all(s.begin <= sung[s.line].words[0].start and s.end >= sung[s.line].words[-1].end for s in shown)
    assert shown[3].begin == 37


def test_song_names_cannot_put_commands_in_a_video():
    sheet = video.words_file(lines("a {\\b1}b"), None, video.Card("{\\pos(1,1)}x\nDialogue: y", ""), "wide", 9)
    assert "{\\pos(1,1)}" not in sheet and "{\\b1}" not in sheet and "\nDialogue: y" not in sheet


@pytest.mark.parametrize("shape, size", [("wide", "1920x1080"), ("tall", "1080x1920")])
def test_a_take_becomes_a_video(client, library, song, tmp_path, shape, size):  # noqa: F811
    library.save_lyrics(song, lines("故事的小黄花"), "zh", "transcribed")
    take = record(client, song, np.ones(2 * RATE, np.float32) * 0.1, singer="Ann").json()
    answer = client.post(f"/api/recordings/{take['id']}/video", json={"shape": shape, "latin": True})
    assert answer.status_code == 200 and "sung%20by%20Ann.mp4" in answer.headers["content-disposition"]
    (tmp_path / "v.mp4").write_bytes(answer.content)
    about = subprocess.run(["ffmpeg", "-hide_banner", "-i", str(tmp_path / "v.mp4")], capture_output=True, text=True).stderr
    assert size in about and "h264" in about and "aac" in about and "00:00:02" in about


def test_a_new_version_is_noticed(client, monkeypatch):  # noqa: F811
    asked = []

    def answer(request):
        asked.append(request)
        return httpx.Response(200, json={"tag_name": "v99.0.1", "html_url": "https://example.com/new"})

    monkeypatch.setattr(updates.httpx, "get", httpx.Client(transport=httpx.MockTransport(answer)).get)
    for _ in range(2):
        assert client.get("/api/update").json()["newer"] == {"version": "99.0.1", "url": "https://example.com/new"}
    assert len(asked) == 1
    client.put("/api/settings", json={"updates": False})
    assert client.get("/api/update").json()["newer"] is None


@pytest.mark.parametrize("answer", [httpx.Response(200, json={"tag_name": "v0.0.9", "html_url": "x"}), httpx.Response(403), httpx.Response(200, text="no")])
def test_no_news_is_not_an_error(client, monkeypatch, answer):  # noqa: F811
    monkeypatch.setattr(updates.httpx, "get", httpx.Client(transport=httpx.MockTransport(lambda _: answer)).get)
    assert client.get("/api/update").json()["newer"] is None


def test_a_whole_song_can_be_saved_with_reverb(client, tmp_path):  # noqa: F811
    song = add(client, tone(tmp_path / "a.wav")).json()["id"]

    def saved(**effects):
        body = {"tracks": [{"id": song, **effects}], "format": "wav", "title": "x"}
        data, _ = sf.read(io.BytesIO(client.post("/api/export", json=body).content))
        return data

    dry, wet = saved(), saved(reverb=0.5)
    assert dry.shape == wet.shape
    assert np.abs(dry - wet).max() > 0.01
    assert client.post("/api/export", json={"tracks": [{"id": song, "reverb": 2}], "format": "wav", "title": "x"}).status_code == 422


def test_reverb_and_echo_do_not_make_a_song_louder():
    noise = np.random.default_rng(1).standard_normal((2, 4 * RATE))
    song = np.cumsum(noise, axis=1)
    song = (song - np.stack([np.convolve(s, np.ones(441) / 441, "same") for s in song])).astype(np.float32)
    for amounts in ({"reverb": 0.5}, {"reverb": 1}, {"echo": 1}, {"reverb": 1, "echo": 1}):
        assert np.sqrt((effects.add(song, **amounts) ** 2).mean() / (song**2).mean()) < 1.15, amounts
