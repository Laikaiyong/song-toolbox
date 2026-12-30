"""The singing queue. Shared by this computer and any phones that joined."""

import json
import secrets
import threading
from pathlib import Path

from .library import Library, write_json

LIMIT = 100


class QueueFull(ValueError):
    pass


class SingerQueue:
    def __init__(self, library: Library):
        self.library = library
        self.path: Path = library.root / "queue.json"
        self._lock = threading.Lock()
        self._entries: list[dict] = json.loads(self.path.read_text()) if self.path.exists() else []

    def _save(self) -> None:
        write_json(self.path, self._entries)

    def all(self) -> list[dict]:
        """Entries with their song names. Songs removed from the library drop out."""
        songs = {s["id"]: s for s in self.library.all()}
        with self._lock:
            return [
                entry | {k: songs[entry["song_id"]][k] for k in ("title", "artist")}
                for entry in self._entries
                if entry["song_id"] in songs
            ]

    def add(self, song_id: str, singer: str) -> None:
        if self.library.get(song_id)["status"] != "ready":
            raise ValueError("That song has no karaoke version yet.")
        with self._lock:
            if len(self._entries) >= LIMIT:
                raise QueueFull("The queue is full. Sing a few songs first.")
            self._entries.append({"id": secrets.token_hex(6), "song_id": song_id, "singer": singer.strip()})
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
