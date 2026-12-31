"""Songs on disk: one folder per song, named by the hash of its audio file."""

import ctypes
import hashlib
import json
import os
import shutil
import sys
import threading
import time
from pathlib import Path

from . import covers
from . import lyrics as ly

AUDIO = {".mp3", ".m4a", ".aac", ".flac", ".wav", ".ogg", ".opus", ".aiff", ".aif", ".wma"}


class NotPlayable(ValueError):
    pass


class Locked(NotPlayable):
    def __init__(self, name: str):
        super().__init__(f"{name} is copy-protected, so only the app it came from can play it.")


def write_json(path: Path, data) -> None:
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(data, ensure_ascii=False))
    os.replace(tmp, path)


def copy(source: Path, target: Path) -> None:
    """On a Mac the copy shares the original's space on disk until one of them changes."""
    if sys.platform == "darwin" and not ctypes.CDLL(None).clonefile(os.fsencode(source), os.fsencode(target), 0):
        os.chflags(target, 0)
        target.chmod(0o644)
        return
    shutil.copyfile(source, target)


class Library:
    def __init__(self, root: Path):
        self.root = root
        self.songs_dir = root / "songs"
        self.songs_dir.mkdir(parents=True, exist_ok=True)
        self._lock = threading.Lock()

    def folder(self, song_id: str) -> Path:
        folder = self.songs_dir / song_id
        if not song_id.isalnum() or not (folder / "song.json").exists():
            raise KeyError(song_id)
        return folder

    def get(self, song_id: str) -> dict:
        return json.loads((self.folder(song_id) / "song.json").read_text())

    def all(self) -> list[dict]:
        songs = [json.loads(p.read_text()) for p in self.songs_dir.glob("*/song.json")]
        return sorted(songs, key=lambda s: (s["artist"].lower(), s["title"].lower()))

    def update(self, song_id: str, **changes) -> dict:
        with self._lock:
            song = self.get(song_id) | changes
            write_json(self.folder(song_id) / "song.json", song)
            return song

    def add(self, path: Path, name: str | None = None, source: dict | None = None) -> dict:
        import mutagen

        name = name or path.name
        suffix = Path(name).suffix.lower()
        if suffix == ".m4p":
            raise Locked(name)
        if suffix not in AUDIO:
            raise NotPlayable(f"{name} is not an audio file Song Toolbox can open.")
        with path.open("rb") as f:
            song_id = hashlib.file_digest(f, "sha256").hexdigest()[:16]
        try:
            return self.get(song_id)
        except KeyError:
            pass
        try:
            tags = mutagen.File(path, easy=True)
        except mutagen.MutagenError:
            tags = None
        if tags is None or not getattr(tags.info, "length", 0):
            raise NotPlayable(f"{name} could not be read. It may be damaged or copy-protected.")

        if getattr(tags.info, "codec", "") == "drms":
            raise Locked(name)

        def tag(key: str) -> str:
            try:
                return str((tags.get(key) or [""])[0]).strip()
            except (KeyError, ValueError):
                return ""

        source = source or {"kind": "file"}
        folder = self.songs_dir / song_id
        folder.mkdir(exist_ok=True)
        copy(path, folder / f"original{suffix}")
        cover = covers.find(path)
        if cover:
            (folder / "cover").write_bytes(cover)
        song = {
            "id": song_id,
            "added": time.time(),
            "favourite": False,
            "cover": cover is not None,
            "title": tag("title") or source.get("title") or Path(name).stem,
            "artist": tag("artist") or source.get("artist") or "Unknown artist",
            "duration": round(tags.info.length, 1),
            "file": f"original{suffix}",
            "source": source,
            "status": "added",
            "error": None,
            "analysis": None,
        }
        write_json(folder / "song.json", song)
        return song

    def remove(self, song_id: str) -> None:
        shutil.rmtree(self.folder(song_id))

    def audio(self, song_id: str, part: str) -> Path:
        folder = self.folder(song_id)
        return folder / (self.get(song_id)["file"] if part == "original" else f"{part}.flac")

    def cover(self, song_id: str) -> bytes | None:
        path = self.folder(song_id) / "cover"
        return path.read_bytes() if path.exists() else None

    def lyrics(self, song_id: str, name: str = "lyrics") -> dict | None:
        path = self.folder(song_id) / f"{name}.json"
        return json.loads(path.read_text()) if path.exists() else None

    def save_lyrics(self, song_id: str, lines: list[ly.Line], language: str, origin: str) -> dict:
        data = {"language": language, "origin": origin, "lines": ly.to_json(lines)}
        write_json(self.folder(song_id) / "lyrics.json", data)
        return data
