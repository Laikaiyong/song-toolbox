"""Playlists, kept in one file next to the songs."""

import json
import secrets
import threading

from .library import Library, write_json


class Playlists:
    def __init__(self, library: Library):
        self.library = library
        self.file = library.root / "playlists.json"
        self._lock = threading.Lock()

    def _read(self) -> list[dict]:
        return json.loads(self.file.read_text()) if self.file.exists() else []

    def all(self) -> list[dict]:
        have = {song["id"] for song in self.library.all()}
        return [p | {"songs": [s for s in p["songs"] if s in have]} for p in self._read()]

    def create(self, name: str) -> dict:
        with self._lock:
            playlist = {"id": secrets.token_hex(6), "name": name, "songs": []}
            write_json(self.file, [*self._read(), playlist])
            return playlist

    def _change(self, playlist_id: str, change) -> None:
        with self._lock:
            lists = self._read()
            change(next((p for p in lists if p["id"] == playlist_id), None) or self._missing(playlist_id))
            write_json(self.file, lists)

    @staticmethod
    def _missing(playlist_id: str):
        raise KeyError(playlist_id)

    def rename(self, playlist_id: str, name: str) -> None:
        self._change(playlist_id, lambda p: p.update(name=name))

    def add(self, playlist_id: str, song_id: str) -> None:
        self.library.get(song_id)
        self._change(playlist_id, lambda p: song_id in p["songs"] or p["songs"].append(song_id))

    def take_out(self, playlist_id: str, song_id: str) -> None:
        self._change(playlist_id, lambda p: p.update(songs=[s for s in p["songs"] if s != song_id]))

    def remove(self, playlist_id: str) -> None:
        with self._lock:
            write_json(self.file, [p for p in self._read() if p["id"] != playlist_id])
