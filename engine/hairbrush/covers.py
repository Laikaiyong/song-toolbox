"""Cover pictures stored inside music files."""

import base64
from pathlib import Path

import mutagen
from mutagen.flac import Picture

TYPES = {b"\xff\xd8\xff": "image/jpeg", b"\x89PNG": "image/png"}
MAX_BYTES = 10_000_000


def kind(data: bytes) -> str | None:
    """Only real pictures are kept, whatever the file says they are."""
    return next((mime for start, mime in TYPES.items() if data.startswith(start)), None)


def find(path: Path) -> bytes | None:
    try:
        file = mutagen.File(path)
    except mutagen.MutagenError:
        return None
    tags = getattr(file, "tags", None) or {}
    found = [p.data for p in getattr(file, "pictures", [])]
    if hasattr(tags, "getall"):
        found += [frame.data for frame in tags.getall("APIC")]
    elif "covr" in tags:
        found += [bytes(cover) for cover in tags["covr"]]
    elif "metadata_block_picture" in tags:
        for text in tags["metadata_block_picture"]:
            try:
                found.append(Picture(base64.b64decode(text)).data)
            except (ValueError, mutagen.MutagenError):
                continue
    return next((data for data in found if kind(data) and len(data) <= MAX_BYTES), None)
