"""Free music that may be changed and shared: Internet Archive items with an open licence."""

import re
from pathlib import Path
from urllib.parse import quote

import httpx

API = "https://archive.org"
# Attribution, ShareAlike and public domain. NoDerivatives and NonCommercial are left out.
OPEN = re.compile(r"creativecommons\.org/(licenses/(by|by-sa)/|publicdomain/|licenses/publicdomain)", re.I)
QUERY = "mediatype:audio AND licenseurl:(*licenses\\/by\\/* OR *licenses\\/by-sa\\/* OR *publicdomain*)"
# Anyone can upload to the rest of the archive, and some label famous albums as open. Labels here publish their own music.
COLLECTION = "netlabels"
MAX_BYTES = 200_000_000


def is_open(licence: str | None) -> bool:
    return bool(licence and OPEN.search(licence))


def search(text: str) -> list[dict]:
    words = " ".join(re.findall(r"\w+", text))
    if not words:
        return []
    params = {
        "q": f"{QUERY} AND collection:{COLLECTION} AND ({words})",
        "fl[]": ["identifier", "title", "creator", "licenseurl"],
        "sort[]": "downloads desc",
        "rows": 24,
        "output": "json",
    }
    docs = httpx.get(f"{API}/advancedsearch.php", params=params, timeout=30).raise_for_status().json()
    return [d for d in docs["response"]["docs"] if is_open(d.get("licenseurl"))]


def _seconds(value: str) -> float:
    total = 0.0
    for part in value.split(":"):
        total = total * 60 + float(part or 0)
    return total


def _best(files: list[dict]) -> list[dict]:
    """The archive keeps several qualities of each track. Take the largest, in the album's order."""
    kept: dict = {}
    for f in files:
        key = f.get("title") or f["name"], round(_seconds(f.get("length") or "0") / 3)
        if key not in kept or int(f.get("size") or 0) > int(kept[key].get("size") or 0):
            kept[key] = f
    return list(kept.values())


def item(identifier: str) -> dict:
    data = httpx.get(f"{API}/metadata/{quote(identifier, safe='')}", timeout=30).raise_for_status().json()
    meta = data.get("metadata", {})
    if COLLECTION not in (meta.get("collection") or []):
        raise PermissionError("Only music that small labels publish themselves can be added from the archive.")
    if not is_open(meta.get("licenseurl")):
        raise PermissionError("This item does not have a licence that allows changes.")
    creator = meta.get("creator") or "Unknown artist"
    creator = ", ".join(creator) if isinstance(creator, list) else creator
    files = _best([f for f in data.get("files", []) if f["name"].lower().endswith(".mp3")])
    return {
        "identifier": identifier,
        "licence": meta["licenseurl"],
        "tracks": [
            {
                "name": f["name"],
                "title": f.get("title") or Path(f["name"]).stem,
                "artist": f.get("artist") or f.get("creator") or creator,
                "seconds": _seconds(f.get("length") or "0"),
            }
            for f in files
        ],
    }


def download(identifier: str, name: str, target: Path) -> dict:
    """Fetch one track. The licence is read again here, never taken from the caller."""
    found = item(identifier)
    track = next((t for t in found["tracks"] if t["name"] == name), None)
    if track is None:
        raise FileNotFoundError(name)
    url = f"{API}/download/{quote(identifier, safe='')}/{quote(name)}"
    size = 0
    with httpx.stream("GET", url, follow_redirects=True, timeout=60) as response, target.open("wb") as out:
        response.raise_for_status()
        for chunk in response.iter_bytes():
            size += len(chunk)
            if size > MAX_BYTES:
                raise ValueError("This track is too large.")
            out.write(chunk)
    return {
        "kind": "archive",
        "url": f"{API}/details/{quote(identifier, safe='')}",
        "licence": found["licence"],
        "title": track["title"],
        "artist": track["artist"],
    }
