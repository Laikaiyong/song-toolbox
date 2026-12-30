"""Takes: the singer's voice, plus what is needed to put it back on the music."""

import json
import secrets
import shutil
import time
from pathlib import Path

import numpy as np
import soundfile as sf
from pydantic import BaseModel, Field

from . import render
from .library import Library, write_json

MAX_SECONDS = 30 * 60


class TakeIn(BaseModel):
    song_id: str = Field(pattern=r"^[0-9a-f]{16}$")
    singer: str = Field("", max_length=60)
    # Position in the song, in seconds at normal speed, where the voice begins.
    start: float = Field(ge=0, le=7200)
    rate: float = Field(ge=0.5, le=2)
    semitones: float = Field(ge=-12, le=12)


class Levels(BaseModel):
    voice: float = Field(1, ge=0, le=3)
    backing: float = Field(0.8, ge=0, le=1.5)
    vocals: float = Field(0, ge=0, le=1.5)
    nudge: float = Field(0, ge=-1, le=1)


class Recordings:
    def __init__(self, library: Library):
        self.library = library
        self.dir = library.root / "recordings"
        self.dir.mkdir(exist_ok=True)

    def folder(self, take_id: str) -> Path:
        folder = self.dir / take_id
        if not take_id.isalnum() or not (folder / "take.json").exists():
            raise KeyError(take_id)
        return folder

    def get(self, take_id: str) -> dict:
        return json.loads((self.folder(take_id) / "take.json").read_text())

    def all(self) -> list[dict]:
        takes = [json.loads(p.read_text()) for p in self.dir.glob("*/take.json")]
        return sorted(takes, key=lambda t: -t["created"])

    def add(self, voice: Path, details: TakeIn) -> dict:
        song = self.library.get(details.song_id)
        try:
            seconds = sf.info(voice).duration
        except sf.LibsndfileError:
            raise ValueError("The recording could not be read.")
        if not 0 < seconds <= MAX_SECONDS:
            raise ValueError("The recording is empty or longer than 30 minutes.")
        take_id = secrets.token_hex(8)
        folder = self.dir / take_id
        folder.mkdir()
        shutil.copyfile(voice, folder / "voice.wav")
        take = {
            "id": take_id,
            **details.model_dump(),
            "title": song["title"],
            "artist": song["artist"],
            "duration": round(seconds, 2),
            "created": time.time(),
            "levels": Levels().model_dump(),
        }
        write_json(folder / "take.json", take)
        return take

    def set_levels(self, take_id: str, levels: Levels) -> dict:
        take = self.get(take_id) | {"levels": levels.model_dump()}
        write_json(self.folder(take_id) / "take.json", take)
        return take

    def remove(self, take_id: str) -> None:
        shutil.rmtree(self.folder(take_id))

    def mixdown(self, take_id: str) -> np.ndarray:
        take, levels = self.get(take_id), Levels(**self.get(take_id)["levels"])
        music = render.render_track(
            render.Track(
                id=take["song_id"],
                semitones=take["semitones"],
                rate=take["rate"],
                vocals=levels.vocals,
                backing=levels.backing,
            ),
            self.library.audio(take["song_id"], "vocals"),
            self.library.audio(take["song_id"], "backing"),
        )
        voice = render.decode(self.folder(take_id) / "voice.wav") * levels.voice
        begin = round(take["start"] / take["rate"] * render.RATE)
        music = music[:, begin : begin + voice.shape[1]]
        shift = round(levels.nudge * render.RATE)
        voice = np.pad(voice, ((0, 0), (shift, 0))) if shift >= 0 else voice[:, -shift:]
        return render.mix([music, voice[:, : music.shape[1]]])
