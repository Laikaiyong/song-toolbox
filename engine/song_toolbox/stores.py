"""Where a song can be bought as a file. Only its name and the country are sent, and only when the user asks."""

import ctypes
import json
import locale
import re
import subprocess
import sys
from functools import lru_cache
from pathlib import Path
from urllib.parse import urlencode

import httpx

from .songlists import artist_keys, title_key

SEARCH = "https://itunes.apple.com/search"
COUNTRIES = frozenset(json.loads((Path(__file__).parent / "stores.json").read_text(encoding="utf-8")))


@lru_cache(maxsize=1)
def home_country() -> str:
    """The region set on this computer. "en_US@rg=myzzzz" means English words and the region Malaysia."""
    if sys.platform == "darwin":
        found = subprocess.run(["defaults", "read", "-g", "AppleLocale"], capture_output=True, text=True).stdout
    elif sys.platform == "win32":
        name = ctypes.create_unicode_buffer(8)
        ctypes.windll.kernel32.GetUserDefaultGeoName(name, len(name))
        found = f"_{name.value}"
    else:
        found = locale.getlocale()[0] or ""
    region = re.search(r"rg=([a-z]{2})", found, re.I) or re.search(r"[_-]([A-Z]{2})\b", found)
    return region[1].upper() if region else "US"


def itunes(title: str, artist: str, country: str) -> dict | None:
    """The song in that country's iTunes Store, which sells it as an unlocked file."""
    if country not in COUNTRIES:
        return None
    query = {"term": f"{artist} {title}".strip(), "entity": "song", "country": country, "limit": 50}
    found = httpx.get(SEARCH, params=query, timeout=15).raise_for_status().json()["results"]
    # A song sold only with its whole album has the price -1.
    songs = [s for s in found if s.get("trackPrice", -1) > 0 and (not artist or artist_keys(artist) & artist_keys(s["artistName"]))]
    song = next((s for s in songs if title_key(s["trackName"]) == title_key(title)), None)
    same = song is not None
    if song is None and artist and not re.search(r"[a-z]", title, re.I):
        # Many countries' stores only have a translated name: 晴天 is "Sunny Day" in Malaysia. The best answer comes first.
        song = next((s for s in songs if s["trackName"].isascii()), None)
    if song is None:
        return None
    link = song["trackViewUrl"]
    return {
        "title": song["trackName"],
        "artist": song["artistName"],
        "same_name": same,
        "price": song["trackPrice"],
        "currency": song["currency"],
        "url": f"{link}{'&' if '?' in link else '?'}app=itunes",
    }


def bandcamp(title: str, artist: str) -> str:
    return "https://bandcamp.com/search?" + urlencode({"q": f"{artist} {title}".strip(), "item_type": "t"})
