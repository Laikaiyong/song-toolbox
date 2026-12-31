"""Playlists brought from other apps. Only song names are read, never music, and no other service is contacted."""

import csv
import io
import json
import re
import unicodedata
import zipfile
from functools import lru_cache
from pathlib import Path, PurePath

import opencc

MOST_SONGS = 10_000
MOST_BYTES = 50_000_000
TITLES = ("track name", "name", "title", "song", "track")
ARTISTS = ("artist name(s)", "artist name", "artist", "artists")


class BadList(ValueError):
    pass


def read_file(name: str, data: bytes) -> list[dict]:
    """The playlists in a file: Spotify's data download, a CSV, or a text list from Apple Music."""
    if zipfile.is_zipfile(io.BytesIO(data)):
        lists = _zip(data)
    else:
        lists = _one(PurePath(name), data)
    if not lists:
        raise BadList("No playlists were found in that file. From Spotify, choose the ZIP with your account data.")
    return lists


def read_text(text: str) -> list[dict]:
    return _checked([("My list", _lines(text))])


def _zip(data: bytes) -> list[dict]:
    found = []
    left = MOST_BYTES
    with zipfile.ZipFile(io.BytesIO(data)) as archive:
        for entry in archive.infolist():
            path = PurePath(entry.filename)
            spotify = re.fullmatch(r"playlist\d*\.json|yourlibrary\.json", path.name.lower())
            if not spotify and path.suffix.lower() != ".csv":
                continue
            left -= entry.file_size
            if left < 0:
                raise BadList("That file is too large to be a list of songs.")
            try:
                found += _one(path, archive.read(entry))
            except BadList:
                continue
            except (RuntimeError, NotImplementedError, zipfile.BadZipFile):
                raise BadList("That ZIP could not be opened. It may be damaged or have a password.")
    return found


def _one(path: PurePath, data: bytes) -> list[dict]:
    text = _decode(data)
    if path.suffix.lower() == ".json":
        return _checked(_spotify(text))
    table = _table(text)
    return _checked([(path.stem, _lines(text) if table is None else table)])


def _decode(data: bytes) -> str:
    if data[:2] in (b"\xff\xfe", b"\xfe\xff"):
        text = data.decode("utf-16", "replace")
    else:
        try:
            text = data.decode("utf-8-sig")
        except UnicodeDecodeError:
            text = data.decode("latin-1")
    return text.replace("\r\n", "\n").replace("\r", "\n")


def _spotify(text: str) -> list[tuple[str, list]]:
    try:
        data = json.loads(text)
        if "playlists" in data:
            return [
                (p.get("name"), [(t.get("trackName"), t.get("artistName")) for i in p.get("items") or [] if (t := i.get("track"))])
                for p in data["playlists"]
            ]
        return [("Liked songs", [(t.get("track"), t.get("artist")) for t in data["tracks"]])]
    except (ValueError, KeyError, TypeError, AttributeError):
        raise BadList("That file does not hold playlists.")


def _table(text: str) -> list | None:
    first = text.split("\n", 1)[0]
    rows = csv.reader(io.StringIO(text), delimiter="\t" if "\t" in first else ";" if first.count(";") > first.count(",") else ",")
    try:
        head = [cell.strip().lower() for cell in next(rows, [])]
        title = next((head.index(n) for n in TITLES if n in head), None)
        artist = next((head.index(n) for n in ARTISTS if n in head), None)
        if title is None or artist is None:
            return None
        # Exportify writes a comma inside a name as "\,".
        return [(r[title], r[artist].replace("\\,", ",")) for r in rows if len(r) > max(title, artist)]
    except csv.Error:
        return None


def _lines(text: str) -> list:
    songs = []
    for line in text.splitlines():
        line = re.sub(r"^\s*\d{1,4}[.)]\s+", "", line).strip()
        if re.match(r"(https?://|spotify:)", line):
            raise BadList("Those are links, and a link does not hold the song's name. Type the names, one song on each line.")
        first, _, second = (part.strip() for part in re.sub(r"\s+[-–—]\s+|\t+", "\0", line, count=1).partition("\0"))
        songs.append((second, first) if second else (first, ""))
    return songs


def _checked(lists: list) -> list[dict]:
    kept = []
    for name, songs in lists:
        unique = {}
        for title, artist in songs:
            title, artist = (str(value or "").strip()[:200] for value in (title, artist))
            if title:
                unique.setdefault((title, artist), {"title": title, "artist": artist})
        if len(unique) > MOST_SONGS:
            raise BadList(f"One list can hold up to {MOST_SONGS:,} songs.")
        if unique:
            kept.append({"name": str(name or "").strip()[:100] or "Playlist", "songs": list(unique.values())})
    return kept


# A remaster is the same song. A live, acoustic or remixed version is not.
SAME_SONG = r"(?:\d{4}\s+)?(?:digital(?:ly)?\s+)?remaster(?:ed)?(?:\s+\d{4})?(?:\s+version)?|(?:album|single)\s+version|radio\s+edit|mono|stereo|explicit"


@lru_cache(maxsize=1)
def _simplified() -> opencc.OpenCC:
    return opencc.OpenCC("t2s")


@lru_cache(maxsize=1)
def _known_artists() -> dict[str, set[str]]:
    """Which artists a name can mean. Singers with a Chinese name are often listed under an English one."""
    known: dict[str, set[str]] = {}
    lines = (Path(__file__).parent / "artists.txt").read_text(encoding="utf-8").splitlines()
    for number, names in enumerate(lines):
        for name in names.split("\t"):
            known.setdefault(key(name), set()).add(f"#{number}")
    return known


@lru_cache(maxsize=100_000)
def key(text: str) -> str:
    """A name without case, accents or punctuation, and in simplified Chinese, so two spellings of it compare equal."""
    plain = "".join(c for c in unicodedata.normalize("NFKD", _simplified().convert(text.casefold())) if not unicodedata.combining(c))
    return "".join(c for c in plain if c.isalnum()) or text.casefold().strip()


@lru_cache(maxsize=100_000)
def title_key(title: str) -> str:
    title = re.sub(rf"\s*[(\[](?:feat\.?|ft\.?|featuring|with)\s[^)\]]*[)\]]|\s*[(\[](?:{SAME_SONG})[)\]]", "", title, flags=re.I)
    return key(re.sub(rf"\s+-\s+(?:{SAME_SONG})\s*$|\s+(?:feat\.?|ft\.?)\s.*$", "", title, flags=re.I))


@lru_cache(maxsize=100_000)
def artist_keys(artist: str) -> frozenset[str]:
    names = re.split(r"\s*[,;&/]\s*|\s+(?:and|feat\.?|ft\.?|featuring|x)\s+", artist, flags=re.I)
    keys = {key(re.sub(r"^the\s+", "", n, flags=re.I)) for n in names if n.strip()}
    for name in names:
        # "周杰倫 Jay Chou" is one artist with both names.
        chinese, other = "".join(re.findall(r"[\u4e00-\u9fff]+", name)), re.sub(r"[\u4e00-\u9fff]+", " ", name)
        if len(chinese) > 1 and sum(c.isalnum() for c in other) > 1:
            keys |= {key(chinese), key(other)}
    return frozenset(keys.union(*(_known_artists().get(k, ()) for k in keys)))


class Shelf:
    """The library's songs, arranged so a song can be found by its name."""

    def __init__(self, songs: list[dict]):
        self.by_title: dict[str, list[dict]] = {}
        self.untagged: dict[str, list[tuple[str, str]]] = {}
        for song in songs:
            self.by_title.setdefault(title_key(song["title"]), []).append(song)
            # Files without tags are often called "artist - song".
            if song["artist"] == "Unknown artist" and " - " in song["title"]:
                first, second = song["title"].split(" - ", 1)
                self.untagged.setdefault(title_key(second), []).append((first, song["id"]))
                self.untagged.setdefault(title_key(first), []).append((second, song["id"]))

    def find(self, title: str, artist: str) -> str | None:
        """The song's id. Typed lists come as "artist - song" or "song - artist", so both ways are tried."""
        return self._find(title, artist) or (self._find(artist, title) if artist else None)

    def _find(self, title: str, artist: str) -> str | None:
        for song in self.by_title.get(title_key(title), []):
            if not artist or artist_keys(artist) & artist_keys(song["artist"]):
                return song["id"]
        for name, song_id in self.untagged.get(title_key(title), []) if artist else ():
            if artist_keys(artist) & artist_keys(name):
                return song_id
        for name in (f"{artist} {title}", f"{title} {artist}") if artist else ():
            for song in self.by_title.get(title_key(name), []):
                if song["artist"] == "Unknown artist":
                    return song["id"]
        return None
