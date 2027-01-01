"""Key, tempo and vocal range. Pure functions over arrays and numbers."""

import math

import numpy as np

NOTES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"]
# Krumhansl-Kessler key profiles.
MAJOR = np.array([6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88])
MINOR = np.array([6.33, 2.68, 3.52, 5.38, 2.60, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17])


def detect_key(chroma: np.ndarray) -> tuple[int, str]:
    scores = [
        (float(np.corrcoef(np.roll(profile, tonic), chroma)[0, 1]), tonic, mode)
        for mode, profile in (("major", MAJOR), ("minor", MINOR))
        for tonic in range(12)
    ]
    _, tonic, mode = max(scores)
    return tonic, mode


def nearest(shift: int) -> int:
    """The same pitch class, moved as little as possible (-5 to +6)."""
    return (shift + 5) % 12 - 5


def shift_for_voice(song: tuple[float, float], voice: tuple[float, float]) -> int:
    """Semitones that centre the song's vocal range on the singer's, as MIDI notes."""
    gap = sum(voice) / 2 - sum(song) / 2
    # An octave apart is the same key, so singers can take the tune in their own octave.
    return nearest(round(gap))


def _major_tonic(analysis: dict) -> int:
    return (analysis["key"] + (3 if analysis["mode"] == "minor" else 0)) % 12


def match_track(lead: dict, other: dict) -> dict:
    """Rate, key shift and offset that make `other` play along with `lead`."""
    ratio = lead["bpm"] / other["bpm"]
    # Half time and double time also line up, so take the smallest stretch.
    rate = min((ratio * f for f in (0.5, 1, 2)), key=lambda r: abs(math.log2(r)))
    return {
        "rate": round(rate, 4),
        "semitones": nearest(_major_tonic(lead) - _major_tonic(other)),
        "offset": round((lead["first_beat"] - other["first_beat"] / rate) % (60 / lead["bpm"]), 3),
    }


def find_pulse(onsets: np.ndarray, fps: float, rough: float) -> tuple[float, float]:
    """Tempo and first beat of the one steady pulse that best fits the whole song.

    Averaging detected beats was up to 3 bpm off, which makes two songs drift apart in a mix.
    """
    times = np.arange(len(onsets)) / fps
    level = onsets - onsets.mean()
    grid = np.concatenate([np.arange(rough * m * 0.94, rough * m * 1.06, 0.02) for m in (0.5, 1, 2)])
    grid = grid[(grid >= 70) & (grid <= 180)]
    waves = np.array([np.sum(level * np.exp(-2j * np.pi * times * bpm / 60)) for bpm in grid])
    best = int(np.abs(waves).argmax())
    bpm = float(grid[best])
    return bpm, float(-np.angle(waves[best]) / (2 * np.pi) % 1 * 60 / bpm)


VOICE_STEP = 0.01


def voice_heard(path_vocals: str) -> list[bool]:
    """Whether someone is singing, every `VOICE_STEP` seconds."""
    import librosa

    v, sr = librosa.load(path_vocals, sr=16000, mono=True)
    level = librosa.feature.rms(y=v, frame_length=640, hop_length=round(sr * VOICE_STEP))[0]
    # Measured against the singing alone, so a song that is mostly instrumental is judged the same way.
    sung = level[level > 1e-4]
    return (level > 0.08 * np.percentile(sung, 95)).tolist() if len(sung) else [False] * len(level)


def analyse(path_mix: str, path_vocals: str) -> dict:
    import librosa

    y, sr = librosa.load(path_mix, sr=22050, mono=True)
    tonic, mode = detect_key(librosa.feature.chroma_cqt(y=y, sr=sr).mean(axis=1))
    onsets = librosa.onset.onset_strength(y=y, sr=sr, hop_length=256)
    rough = float(np.atleast_1d(librosa.feature.tempo(onset_envelope=onsets, sr=sr, hop_length=256))[0])
    bpm, first_beat = find_pulse(onsets, sr / 256, rough)

    v, sr = librosa.load(path_vocals, sr=16000, mono=True)
    f0 = librosa.yin(v, fmin=65, fmax=1000, sr=sr, frame_length=2048, hop_length=512)
    level = librosa.feature.rms(y=v, frame_length=2048, hop_length=512)[0][: len(f0)]
    sung = librosa.hz_to_midi(f0[: len(level)][level > 0.15 * np.percentile(level, 98)])
    low, high = np.percentile(sung, [8, 92]) if len(sung) > 50 else (None, None)
    return {
        "key": tonic,
        "mode": mode,
        "bpm": round(bpm, 2),
        "first_beat": round(first_beat, 3),
        "low": None if low is None else round(float(low), 1),
        "high": None if high is None else round(float(high), 1),
    }


MELODY_STEP = 0.05
SHORTEST_NOTE = 0.12


def notes_in(pitches: list[float | None], step: float) -> list[tuple[float, float, int]]:
    """Joins readings into sung notes: start, end and MIDI note."""
    notes: list[tuple[float, float, int]] = []
    held: list[float] = []
    for i, pitch in enumerate([*pitches, None]):
        if held and (pitch is None or abs(pitch - float(np.median(held))) > 0.7):
            if len(held) * step >= SHORTEST_NOTE:
                notes.append((round((i - len(held)) * step, 3), round(i * step, 3), round(float(np.median(held)))))
            held = []
        if pitch is not None:
            held.append(pitch)
    return notes


def melody(path_vocals: str) -> list[tuple[float, float, int]]:
    """The tune the singer sang."""
    import librosa
    from scipy.signal import medfilt

    v, sr = librosa.load(path_vocals, sr=16000, mono=True)
    hop = round(sr * MELODY_STEP)
    pitch = librosa.hz_to_midi(librosa.yin(v, fmin=65, fmax=1000, sr=sr, frame_length=2048, hop_length=hop))
    level = librosa.feature.rms(y=v, frame_length=2048, hop_length=hop)[0][: len(pitch)]
    pitch = medfilt(pitch[: len(level)], 5)
    sung = level > 0.1 * np.percentile(level, 98)
    if sung.sum() < 20:
        return []
    middle = float(np.median(pitch[sung]))
    # The detector sometimes reports a note an octave off, and no tune leaps that far from its middle.
    pitch = np.where(pitch - middle > 14, pitch - 12, np.where(middle - pitch > 14, pitch + 12, pitch))
    return notes_in([float(p) if on else None for p, on in zip(pitch, sung)], MELODY_STEP)
