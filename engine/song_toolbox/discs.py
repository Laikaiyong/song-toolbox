"""Audio CDs. A Mac shows each track as a sound file, so a song is read straight from the disc."""

import base64
import hashlib
import plistlib
import re
import subprocess
import sys
import time
from pathlib import Path

import httpx

from . import __version__
from .library import Library, NotPlayable

BYTES_PER_SECOND = 176_400
LEAD_IN = 150
MUSICBRAINZ = "https://musicbrainz.org/ws/2/discid"


def _mounted() -> dict[str, Path]:
    if sys.platform != "darwin":
        return {}
    listing = subprocess.run(["/sbin/mount"], capture_output=True, text=True).stdout
    return {found[1]: Path(found[2]) for found in re.finditer(r"^/dev/(\w+) on (.+) \(cddafs\b", listing, re.M)}


def _tracks(volume: Path) -> dict[int, Path]:
    numbered = ((re.match(r"\d+", p.name), p) for p in volume.glob("*.aif*") if not p.name.startswith("."))
    return dict(sorted((int(number[0]), path) for number, path in numbered if number))


def _track(disc_id: str, number: int) -> Path:
    volume = _mounted().get(disc_id)
    path = _tracks(volume).get(number) if volume else None
    if path is None:
        raise KeyError(disc_id)
    return path


def all_discs() -> list[dict]:
    return [
        {
            "id": disc_id,
            "name": volume.name,
            "tracks": [
                {"number": n, "title": re.sub(r"^\d+\s*", "", p.stem) or f"Track {n}", "seconds": p.stat().st_size / BYTES_PER_SECOND}
                for n, p in _tracks(volume).items()
            ],
        }
        for disc_id, volume in _mounted().items()
    ]


def _contents(volume: Path) -> tuple[list[int], int]:
    """Where each track starts, and where the last one ends."""
    session = plistlib.loads((volume / ".TOC.plist").read_bytes())["Sessions"][0]
    starts = [t["Start Block"] for t in session["Track Array"] if t["Point"] < 100 and not t.get("Data")]
    shift = LEAD_IN if starts[0] < LEAD_IN else 0
    return [s + shift for s in starts], session["Leadout Block"] + shift


def disc_id(starts: list[int], end: int) -> str:
    """MusicBrainz's name for a disc with these track positions."""
    places = [end, *starts, *[0] * (99 - len(starts))]
    text = f"{1:02X}{len(starts):02X}" + "".join(f"{p:08X}" for p in places)
    return base64.b64encode(hashlib.sha1(text.encode()).digest(), b"._").decode().replace("=", "-")


def names(mount_id: str) -> dict | None:
    """The song names from MusicBrainz, a free music encyclopedia. It is sent the track lengths and nothing else."""
    volume = _mounted().get(mount_id)
    if volume is None:
        raise KeyError(mount_id)
    try:
        starts, end = _contents(volume)
    except (OSError, KeyError, IndexError, plistlib.InvalidFileException):
        return None
    params = {"fmt": "json", "inc": "recordings artist-credits", "toc": " ".join(map(str, [1, len(starts), end, *starts]))}
    # It is run on donations and often answers "busy" for a moment.
    for wait in (2, 3, 4, 0):
        answer = httpx.get(f"{MUSICBRAINZ}/{disc_id(starts, end)}", params=params, headers={"User-Agent": f"song-toolbox/{__version__}"}, timeout=20)
        if answer.status_code != 503:
            break
        time.sleep(wait)
    if answer.status_code == 404:
        return None
    found = answer.raise_for_status().json()
    names = _pick(found.get("releases", []), len(starts))
    # Without this exact disc, MusicBrainz offers one with similar track lengths.
    return names and names | {"exact": "id" in found}


def _pick(releases: list[dict], count: int) -> dict | None:
    def credit(thing: dict) -> str:
        return "".join(c["name"] + c.get("joinphrase", "") for c in thing.get("artist-credit", []))

    for release in releases:
        for medium in release.get("media", []):
            tracks = medium.get("tracks", [])
            if len(tracks) == count:
                return {
                    "album": release["title"],
                    "tracks": [{"title": t["title"], "artist": credit(t) or credit(release)} for t in tracks],
                }
    return None


def add(library: Library, mount_id: str, number: int, title: str, artist: str, folder: Path) -> dict:
    """Reads the track once into a smaller, lossless file."""
    target = folder / "song.flac"
    tags = ["-metadata", f"title={title}", "-metadata", f"artist={artist}"]
    done = subprocess.run(
        ["ffmpeg", "-v", "error", "-nostdin", "-i", str(_track(mount_id, number)), "-map_metadata", "-1", *tags, "-bitexact", str(target)],
        capture_output=True, text=True,
    )
    if done.returncode:
        raise NotPlayable(f"Track {number} could not be read. Clean the disc, then try again.")
    return library.add(target, name=f"{title.replace('/', ' ')}.flac", source={"kind": "cd", "title": title, "artist": artist})
