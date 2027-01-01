"""The singing queue. Shared by this computer and any phones that joined."""

import json
import secrets
import threading
from pathlib import Path

from pydantic import BaseModel, Field, model_validator

from . import links
from .library import Library, write_json

LIMIT = 100


class QueueFull(ValueError):
    pass


class Pick(BaseModel):
    """What someone wants to sing: a song in the library, or a link to another service."""

    song_id: str | None = Field(None, pattern=r"^[0-9a-f]{16}$")
    link: str | None = Field(None, min_length=1, max_length=500)

    @model_validator(mode="after")
    def one_of_them(self):
        if (self.song_id is None) == (self.link is None):
            raise ValueError("Choose a song or paste a link.")
        return self


class SingerQueue:
    def __init__(self, library: Library):
        self.library = library
        self.path: Path = library.root / "queue.json"
        self._lock = threading.Lock()
        self._entries: list[dict] = json.loads(self.path.read_text(encoding="utf-8")) if self.path.exists() else []

    def _save(self) -> None:
        write_json(self.path, self._entries)

    def all(self) -> list[dict]:
        """Entries with their song names. Songs removed from the library drop out."""
        songs = {s["id"]: s for s in self.library.all()}
        with self._lock:
            return [
                entry | {k: source[k] for k in ("title", "artist")}
                for entry in self._entries
                if (source := entry.get("video") or songs.get(entry.get("song_id")))
            ]

    def add(self, pick: Pick, singer: str) -> None:
        if pick.link:
            wanted = {"video": links.look_up(pick.link)}
        elif self.library.get(pick.song_id)["status"] == "ready":
            wanted = {"song_id": pick.song_id}
        else:
            raise ValueError("That song has no karaoke version yet.")
        with self._lock:
            if len(self._entries) >= LIMIT:
                raise QueueFull("The queue is full. Sing a few songs first.")
            self._entries.append({"id": secrets.token_hex(6), "singer": singer.strip()} | wanted)
            self._save()

    def remove(self, entry_id: str) -> None:
        with self._lock:
            self._entries = [e for e in self._entries if e["id"] != entry_id]
            self._save()

    def move(self, entry_id: str, step: int) -> None:
        with self._lock:
            index = next((i for i, e in enumerate(self._entries) if e["id"] == entry_id), None)
            if index is None:
                return
            entry = self._entries.pop(index)
            self._entries.insert(max(index + step, 0), entry)
            self._save()
