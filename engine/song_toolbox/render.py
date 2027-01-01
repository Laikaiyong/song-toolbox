"""Mix one or more tracks to a file, with key, speed and levels applied."""

import subprocess
from pathlib import Path

import numpy as np
from pydantic import BaseModel, Field

RATE = 44100
FORMATS = {
    "mp3": ["-b:a", "256k"],
    "m4a": ["-c:a", "aac", "-b:a", "256k"],
    "flac": [],
    "wav": [],
    "ogg": ["-c:a", "libopus", "-b:a", "160k"],
}


class Track(BaseModel):
    id: str = Field(pattern=r"^[0-9a-f]{16}$")
    semitones: float = Field(0, ge=-12, le=12)
    rate: float = Field(1, ge=0.5, le=2)
    offset: float = Field(0, ge=0, le=600)
    vocals: float = Field(1, ge=0, le=1.5)
    backing: float = Field(1, ge=0, le=1.5)
    reverb: float = Field(0, ge=0, le=1)
    echo: float = Field(0, ge=0, le=1)


def decode(path: Path) -> np.ndarray:
    raw = subprocess.run(
        ["ffmpeg", "-v", "error", "-i", str(path), "-f", "f32le", "-ac", "2", "-ar", str(RATE), "-"],
        capture_output=True,
        check=True,
    ).stdout
    return np.frombuffer(raw, np.float32).reshape(-1, 2).T


def render_track(track: Track, vocals: Path | None, backing: Path) -> np.ndarray:
    from pedalboard import time_stretch

    from . import effects

    audio = decode(backing) * track.backing
    if vocals:
        voice = decode(vocals) * track.vocals
        n = min(audio.shape[1], voice.shape[1])
        audio = audio[:, :n] + voice[:, :n]
    if track.rate != 1 or track.semitones:
        audio = time_stretch(
            audio.astype(np.float32), RATE, stretch_factor=track.rate, pitch_shift_in_semitones=track.semitones
        )
    audio = effects.add(audio, reverb=track.reverb, echo=track.echo)
    return np.pad(audio, ((0, 0), (round(track.offset * RATE), 0)))


def mix(parts: list[np.ndarray]) -> np.ndarray:
    out = np.zeros((2, max(p.shape[1] for p in parts)), np.float32)
    for part in parts:
        out[:, : part.shape[1]] += part
    peak = float(np.abs(out).max(initial=0))
    return out / peak * 0.98 if peak > 0.98 else out


def encode(audio: np.ndarray, target: Path, title: str) -> None:
    subprocess.run(
        ["ffmpeg", "-v", "error", "-y", "-f", "f32le", "-ac", "2", "-ar", str(RATE), "-i", "-"]
        + ["-metadata", f"title={title}", *FORMATS[target.suffix[1:]], str(target)],
        input=audio.T.astype(np.float32).tobytes(),
        check=True,
    )
