"""Playlists, kept in one file next to the songs.

"wanted" holds songs named in a playlist from another app that have no file here. When the file is added,
the song moves to "songs". Only playlists from another app have it.
"""

import json
import secrets
import threading

from . import links
from .library import Library, write_json
from .songlists import Shelf


class Playlists:
    def __init__(self, library: Library):
        self.library = library
        self.file = library.root / "playlists.json"
        self._lock = threading.Lock()

    def _read(self) -> list[dict]:
        return json.loads(self.file.read_text(encoding="utf-8")) if self.file.exists() else []

    def all(self) -> list[dict]:
        songs = self.library.all()
        have = {song["id"] for song in songs}
        with self._lock:
            lists = self._read()
            shelf = Shelf(songs)
            if any([_fill(p, shelf) for p in lists if p.get("wanted")]):
                write_json(self.file, lists)
        return [{"wanted": []} | p | {"songs": [s for s in p["songs"] if s in have]} for p in lists]

    def create(self, name: str) -> dict:
        with self._lock:
            playlist = {"id": secrets.token_hex(6), "name": name, "songs": []}
            write_json(self.file, [*self._read(), playlist])
            return playlist | {"wanted": []}

    def bring(self, found: list[dict]) -> list[str]:
        """Adds playlists from another app. Bringing the same one again only adds what is new in it."""
        shelf = Shelf(self.library.all())
        ids = []
        with self._lock:
            lists = self._read()
            for item in found:
                playlist = next((p for p in lists if "wanted" in p and p["name"] == item["name"]), None)
                if playlist is None:
                    playlist = {"id": secrets.token_hex(6), "name": item["name"], "songs": [], "wanted": []}
                    lists.append(playlist)
                known = {(w["title"], w["artist"]) for w in playlist["wanted"]}
                playlist["wanted"] += [
                    {"id": secrets.token_hex(6), "title": s["title"], "artist": s["artist"], "video": None}
                    for s in item["songs"] if (s["title"], s["artist"]) not in known
                ]
                _fill(playlist, shelf)
                ids.append(playlist["id"])
            write_json(self.file, lists)
        return ids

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

    def link_wanted(self, playlist_id: str, wanted_id: str, link: str) -> None:
        """Remembers a karaoke video for a song that has no file here."""
        video = links.look_up(link)

        def change(playlist: dict) -> None:
            item = next((w for w in playlist.get("wanted", []) if w["id"] == wanted_id), None) or self._missing(wanted_id)
            item["video"] = {"service": video["service"], "url": video["url"]}

        self._change(playlist_id, change)

    def sold_as(self, playlist_id: str, wanted_id: str, title: str, artist: str) -> None:
        """Remembers the name the shop uses, because the file bought there carries it."""

        def change(playlist: dict) -> None:
            item = next((w for w in playlist.get("wanted", []) if w["id"] == wanted_id), None) or self._missing(wanted_id)
            item["sold_as"] = {"title": title, "artist": artist}

        self._change(playlist_id, change)

    def drop_wanted(self, playlist_id: str, wanted_id: str) -> None:
        self._change(playlist_id, lambda p: p.update(wanted=[w for w in p.get("wanted", []) if w["id"] != wanted_id]))

    def remove(self, playlist_id: str) -> None:
        with self._lock:
            write_json(self.file, [p for p in self._read() if p["id"] != playlist_id])


def _fill(playlist: dict, shelf: Shelf) -> bool:
    """Moves the wanted songs that now have a file. True if any did."""
    still = []
    for item in playlist["wanted"]:
        song_id = shelf.find(item["title"], item["artist"]) or ("sold_as" in item and shelf.find(**item["sold_as"])) or None
        if song_id is None:
            still.append(item)
        elif song_id not in playlist["songs"]:
            playlist["songs"].append(song_id)
    moved = len(still) < len(playlist["wanted"])
    playlist["wanted"] = still
    return moved
