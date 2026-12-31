import numpy as np
import pytest

from song_toolbox import music


@pytest.mark.parametrize("notes, expected", [([9, 11, 1, 2, 4, 6, 8], (9, "major")), ([0, 2, 3, 5, 7, 8, 10], (0, "minor"))])
def test_detect_key_from_a_weighted_scale(notes, expected):
    chroma = np.zeros(12)
    chroma[notes] = 1
    chroma[[notes[0], notes[2], notes[4]]] += 1
    assert music.detect_key(chroma) == expected


def test_low_voice_gets_a_lower_key():
    assert music.shift_for_voice((55, 71), (51, 67)) == -4


def test_singer_an_octave_away_keeps_the_original_key():
    assert music.shift_for_voice((60, 72), (48, 60)) == 0


def test_half_time_song_is_not_stretched_to_double():
    lead = {"key": 0, "mode": "major", "bpm": 140, "first_beat": 0.5}
    other = {"key": 9, "mode": "minor", "bpm": 72, "first_beat": 0.2}
    assert music.match_track(lead, other) == {"rate": pytest.approx(0.9722), "semitones": 0, "offset": pytest.approx(0.294)}


def test_pulse_is_exact_enough_that_a_four_minute_mix_does_not_drift():
    fps, bpm, first = 86.13, 127.3, 0.21
    onsets = np.random.default_rng(1).random(int(240 * fps)) * 0.3
    beats = np.arange(first, 240, 60 / bpm)
    onsets[np.round(beats[beats < 239] * fps).astype(int)] += 1
    found, offset = music.find_pulse(onsets, fps, rough=125)
    assert abs(found - bpm) < 0.05
    assert abs(offset - first) < 0.03
