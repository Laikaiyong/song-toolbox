"""The user's music folder. New songs in it join the library by themselves. The folder itself is only read."""

import json
import logging
import os
import subprocess
import sys
import threading
import time
from pathlib import Path

from .library import AUDIO, Library, Locked, NotPlayable, write_json
from .pipeline import Engine

log = logging.getLogger(__name__)
LOOK_EVERY = 4
# Each song takes a minute or more, so a whole collection is never prepared unasked.
MOST_AT_ONCE = 10
SAVE_EVERY = 25
# These are single projects or apps to the user, though they are folders with sounds in them.
PACKAGES = {".app", ".band", ".logicx", ".musiclibrary", ".photoslibrary", ".bundle"}


class BadFolder(ValueError):
    pass


def pick() -> str | None:
    """Asks with the Mac's own folder window. None means the user changed their mind."""
    script = ["activate", 'POSIX path of (choose folder with prompt "Choose the folder that holds your music")']
    done = subprocess.run(["osascript", *(part for line in script for part in ("-e", line))], capture_output=True, text=True)
    return done.stdout.strip() or None


def suggestion() -> str | None:
    """Where the Music app keeps songs bought from the iTunes Store and songs ripped from CDs."""
    for name in ("Media.localized", "Media"):
        path = Path.home() / "Music/Music" / name
        if sys.platform == "darwin" and path.is_dir():
            return str(path)
    return None


def can_open(path: str) -> bool:
    """False when its disk is not connected, or when macOS keeps this app out of it."""
    try:
        os.scandir(path).close()
        return True
    except OSError:
        return False


class MusicFolder:
    def __init__(self, library: Library, engine: Engine):
        self.library = library
        self.engine = engine
        self.file = library.root / "folder.json"
        self._lock = threading.Lock()
        self._changed = threading.Event()
        self._growing: dict[str, list[int]] = {}
        self._left = 0
        self._data = self._empty() | (json.loads(self.file.read_text(encoding="utf-8")) if self.file.exists() else {})

    @staticmethod
    def _empty() -> dict:
        # `files` remembers every file already dealt with, so a song the user removed does not come back.
        return {"path": None, "prepare": True, "caught_up": False, "files": {}}

    def start(self) -> None:
        threading.Thread(target=self._run, daemon=True).start()

    def state(self) -> dict:
        with self._lock:
            path, results = self._data["path"], [f["result"] for f in self._data["files"].values()]
            state = {"path": path, "prepare": self._data["prepare"], "left": self._left}
        return {
            **state,
            "open": path is None or can_open(path),
            **{kind: results.count(kind) for kind in ("added", "locked", "unreadable")},
            "suggestion": suggestion(),
            "picker": sys.platform == "darwin",
        }

    def choose(self, path: str, prepare: bool) -> None:
        folder = Path(path).expanduser()
        if not folder.is_absolute() or not folder.is_dir():
            raise BadFolder("That folder was not found.")
        folder = folder.resolve()
        if folder == folder.parent or folder in (Path.home().resolve(), *Path.home().resolve().parents) or folder.is_relative_to(self.library.root.resolve()):
            raise BadFolder("Choose the folder that holds your music, not a whole disk or home folder.")
        with self._lock:
            if self._data["path"] != str(folder):
                self._data = self._empty() | {"path": str(folder)}
                self._growing, self._left = {}, 0
            self._data["prepare"] = prepare
            self._save()
        self._changed.set()

    def forget(self) -> None:
        with self._lock:
            self._data = self._empty()
            self._growing, self._left = {}, 0
            self._save()

    def _save(self) -> None:
        write_json(self.file, self._data)

    def _run(self) -> None:
        while True:
            self._changed.clear()
            began = time.monotonic()
            try:
                self.look()
            except Exception:
                log.exception("Could not look through the music folder")
            # Large folders on slow disks are looked at less often, so the watching never costs much.
            self._changed.wait(max(LOOK_EVERY, 20 * (time.monotonic() - began)))

    def look(self) -> None:
        """One pass. A file is added once two passes find it the same size, so a half-copied song is left alone."""
        data = self._data
        if data["path"] is None or not can_open(data["path"]):
            return
        seen = {str(p.relative_to(data["path"])): stamp for p, stamp in self._walk(Path(data["path"]))}
        known = data["files"]
        new = {name: stamp for name, stamp in seen.items() if name not in known or known[name]["result"] != "added" and known[name]["stamp"] != stamp}
        ready = [name for name, stamp in new.items() if self._growing.get(name) == stamp]
        self._growing = new
        self._left = len(new)
        prepare = data["caught_up"] and len(ready) <= MOST_AT_ONCE
        for number, name in enumerate(ready, 1):
            result, song = self._add(Path(data["path"]) / name)
            with self._lock:
                if self._data is not data:
                    return
                if result:
                    known[name] = {"result": result, "stamp": new[name]}
                self._left -= 1
                if number % SAVE_EVERY == 0:
                    self._save()
                wanted = prepare and data["prepare"]
            if wanted and song and song["status"] == "added":
                self.engine.submit(song["id"])
        with self._lock:
            if self._data is data and (ready or not new and not data["caught_up"]):
                data["caught_up"] = data["caught_up"] or len(ready) == len(new)
                self._save()

    def _add(self, path: Path) -> tuple[str | None, dict | None]:
        try:
            return "added", self.library.add(path)
        except Locked:
            return "locked", None
        except NotPlayable:
            return "unreadable", None
        except OSError as error:
            log.warning("Could not read a file in the music folder: %s", error.strerror)
            return None, None

    def _walk(self, root: Path):
        own = self.library.root.resolve()
        for folder, folders, files in os.walk(root):
            folders[:] = [f for f in folders if not f.startswith(".") and Path(f).suffix.lower() not in PACKAGES and Path(folder, f) != own]
            for name in files:
                path = Path(folder, name)
                if name.startswith(".") or path.suffix.lower() not in AUDIO | {".m4p"}:
                    continue
                try:
                    info = path.stat()
                except OSError:
                    continue
                if info.st_size:
                    yield path, [info.st_size, info.st_mtime_ns]
