"""Songs on disk: one folder per song, named by the hash of its audio file."""

import ctypes
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import threading
import time
from pathlib import Path

from . import covers
from . import lyrics as ly

AUDIO = {".mp3", ".m4a", ".aac", ".flac", ".wav", ".ogg", ".opus", ".aiff", ".aif", ".wma"}
VIDEO = {".mp4", ".m4v", ".mov", ".webm", ".mkv", ".avi"}


class NotPlayable(ValueError):
    pass


class Locked(NotPlayable):
    def __init__(self, name: str):
        super().__init__(f"{name} is copy-protected, so only the app it came from can play it.")


def write_json(path: Path, data) -> None:
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
    os.replace(tmp, path)


def copy(source: Path, target: Path) -> None:
    """On a Mac the copy shares the original's space on disk until one of them changes."""
    if sys.platform == "darwin" and not ctypes.CDLL(None).clonefile(os.fsencode(source), os.fsencode(target), 0):
        os.chflags(target, 0)
        target.chmod(0o644)
        return
    shutil.copyfile(source, target)


def sound_of(video: Path, name: str, folder: Path) -> Path:
    """The sound of a video file as its own file. A locked video is refused, never opened."""
    streams = subprocess.run(["ffmpeg", "-hide_banner", "-nostdin", "-i", str(video)], capture_output=True, text=True, errors="replace").stderr
    if re.search(r"\b(drms|drmi|drmt|enca|encv|encrypted)\b", streams, re.I):
        raise Locked(name)
    found = re.search(r"Stream #.*Audio: (\w+)", streams)
    if not found:
        raise NotPlayable(f"{name} has no sound that could be read.")
    target = folder / "sound.m4a"
    codec = ["copy"] if found[1] == "aac" else ["aac", "-b:a", "256k"]
    done = subprocess.run(["ffmpeg", "-v", "error", "-nostdin", "-i", str(video), "-vn", "-sn", "-dn", "-map", "0:a:0", "-c:a", *codec, str(target)], capture_output=True)
    if done.returncode:
        raise NotPlayable(f"{name} could not be read. It may be damaged or copy-protected.")
    return target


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
        return json.loads((self.folder(song_id) / "song.json").read_text(encoding="utf-8"))

    def all(self) -> list[dict]:
        songs = [json.loads(p.read_text(encoding="utf-8")) for p in self.songs_dir.glob("*/song.json")]
        return sorted(songs, key=lambda s: (s["artist"].lower(), s["title"].lower()))

    def update(self, song_id: str, **changes) -> dict:
        with self._lock:
            song = self.get(song_id) | changes
            write_json(self.folder(song_id) / "song.json", song)
            return song

    def add(self, path: Path, name: str | None = None, source: dict | None = None) -> dict:
        name = name or path.name
        suffix = Path(name).suffix.lower()
        if suffix == ".m4p":
            raise Locked(name)
        if suffix not in AUDIO | VIDEO:
            raise NotPlayable(f"{name} is not a file Song Toolbox can open.")
        with path.open("rb") as f:
            song_id = hashlib.file_digest(f, "sha256").hexdigest()[:16]
        try:
            return self.get(song_id)
        except KeyError:
            pass
        if suffix in AUDIO:
            return self._keep(song_id, path, name, source)
        with tempfile.TemporaryDirectory() as folder:
            return self._keep(song_id, sound_of(path, name, Path(folder)), name, source)

    def _keep(self, song_id: str, path: Path, name: str, source: dict | None) -> dict:
        import mutagen

        # A video keeps its name, though only its sound is stored.
        suffix = path.suffix.lower() if Path(name).suffix.lower() in VIDEO else Path(name).suffix.lower()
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
        return json.loads(path.read_text(encoding="utf-8")) if path.exists() else None

    def save_lyrics(self, song_id: str, lines: list[ly.Line], language: str, origin: str) -> dict:
        data = {"language": language, "origin": origin, "lines": ly.to_json(lines)}
        write_json(self.folder(song_id) / "lyrics.json", data)
        return data
