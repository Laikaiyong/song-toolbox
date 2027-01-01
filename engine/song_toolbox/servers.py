"""The user's own music server: Navidrome and others that speak Subsonic, or Jellyfin.

The password is used once and never kept. What is kept only opens that server.
Plex is left out: its terms ask for a licence to the whole app that the AGPL does not allow us to give.
"""

import hashlib
import json
import os
import re
import secrets
from pathlib import Path, PurePath
from typing import Protocol
from urllib.parse import urlsplit

import httpx

from .library import Library, write_json

MAX_BYTES = 1_000_000_000
MOST_FOUND = 50


class ServerProblem(Exception):
    pass


class Server(Protocol):
    def search(self, text: str) -> list[dict]: ...
    def song(self, song_id: str) -> dict: ...
    def stream(self, song_id: str): ...


def _json(response: httpx.Response) -> dict:
    if response.status_code in (401, 403):
        raise ServerProblem("Your server did not accept the sign-in. Disconnect it in Settings, then connect it again.")
    try:
        data = response.raise_for_status().json()
    except (httpx.HTTPStatusError, ValueError):
        raise ServerProblem("Your server gave an answer that could not be read.")
    return data if isinstance(data, dict) else {}


class Subsonic:
    KIND = "Subsonic"

    def __init__(self, url: str, login: dict):
        self.url, self.login = url, login

    @staticmethod
    def there(url: str) -> str | None:
        """The server's address after any redirect, or None if it is something else. No password is sent."""
        answer = httpx.get(f"{url}/rest/ping.view", params={"f": "json", "v": "1.16.1", "c": "song-toolbox"}, timeout=15, follow_redirects=True)
        return str(answer.url).split("/rest/ping")[0] if "subsonic-response" in answer.text[:2000] else None

    @classmethod
    def sign_in(cls, url: str, user: str, password: str) -> dict:
        salt = secrets.token_hex(8)
        login = {"u": user, "s": salt, "t": hashlib.md5((password + salt).encode()).hexdigest()}
        cls(url, login)._ask("ping")
        return login

    def _params(self, **more) -> dict:
        return {**self.login, "v": "1.16.1", "c": "song-toolbox", "f": "json", **more}

    def _ask(self, what: str, **more) -> dict:
        data = _json(httpx.get(f"{self.url}/rest/{what}.view", params=self._params(**more), timeout=20)).get("subsonic-response", {})
        if data.get("status") != "ok":
            self._refuse(data.get("error") or {})
        return data

    @staticmethod
    def _refuse(error: dict):
        code = error.get("code")
        if code == 40:
            raise ServerProblem("The user name or password is wrong.")
        if code == 50:
            raise ServerProblem("Your server does not let this user download songs.")
        if code == 70:
            raise KeyError("song")
        raise ServerProblem(f"Your server said: {error.get('message') or 'something went wrong'}")

    @staticmethod
    def _track(song: dict) -> dict:
        return {
            "id": str(song["id"]),
            "title": song.get("title") or "Untitled",
            "artist": song.get("artist") or "Unknown artist",
            "seconds": song.get("duration") or 0,
            "suffix": str(song.get("suffix") or "").lower(),
        }

    def search(self, text: str) -> list[dict]:
        found = self._ask("search3", query=text, songCount=MOST_FOUND, artistCount=0, albumCount=0)
        return [self._track(s) for s in found.get("searchResult3", {}).get("song", [])]

    def song(self, song_id: str) -> dict:
        return self._track(self._ask("getSong", id=song_id)["song"])

    def stream(self, song_id: str):
        return httpx.stream("GET", f"{self.url}/rest/download.view", params=self._params(id=song_id), timeout=60)

    def sign_out(self) -> None:
        pass


class Jellyfin:
    KIND = "Jellyfin"

    def __init__(self, url: str, login: dict):
        self.url, self.login = url, login

    @staticmethod
    def there(url: str) -> str | None:
        answer = httpx.get(f"{url}/System/Info/Public", timeout=15, follow_redirects=True)
        return str(answer.url).split("/System/Info")[0] if "Jellyfin" in answer.text[:2000] else None

    @classmethod
    def sign_in(cls, url: str, user: str, password: str) -> dict:
        device = secrets.token_hex(8)
        answer = httpx.post(
            f"{url}/Users/AuthenticateByName", json={"Username": user, "Pw": password},
            headers=cls(url, {"device": device})._headers(), timeout=20,
        )
        if answer.status_code in (400, 401, 403):
            raise ServerProblem("The user name or password is wrong.")
        data = _json(answer)
        return {"device": device, "token": data["AccessToken"], "user": data["User"]["Id"]}

    def _headers(self) -> dict:
        parts = {"Client": "Song Toolbox", "Device": "Computer", "DeviceId": self.login["device"], "Version": "1", "Token": self.login.get("token")}
        return {"Authorization": "MediaBrowser " + ", ".join(f'{k}="{v}"' for k, v in parts.items() if v)}

    def _items(self, path: str, **params) -> list[dict]:
        params = {"userId": self.login["user"], "recursive": "true", "limit": MOST_FOUND} | params
        return _json(httpx.get(f"{self.url}/{path}", params=params, headers=self._headers(), timeout=20)).get("Items", [])

    @staticmethod
    def _track(item: dict) -> dict:
        container = str(item.get("Container") or "").lower()
        return {
            "id": item["Id"],
            "title": item.get("Name") or "Untitled",
            "artist": ", ".join(item.get("Artists") or []) or item.get("AlbumArtist") or "Unknown artist",
            "seconds": (item.get("RunTimeTicks") or 0) / 10_000_000,
            "suffix": "m4a" if "mp4" in container or "m4a" in container else container.split(",")[0],
        }

    def search(self, text: str) -> list[dict]:
        found = self._items("Items", searchTerm=text, includeItemTypes="Audio")
        # Jellyfin only looks at song titles, so the artist's songs are asked for as well.
        artists = self._items("Artists", searchTerm=text, limit=3)
        if artists:
            found += self._items("Items", artistIds=",".join(a["Id"] for a in artists), includeItemTypes="Audio")
        return [self._track(i) for i in {i["Id"]: i for i in found}.values()][:MOST_FOUND]

    def song(self, song_id: str) -> dict:
        # Jellyfin ignores an id it cannot read, and answers with any song.
        found = [i for i in self._items("Items", ids=song_id, includeItemTypes="Audio") if i["Id"] == song_id]
        if not found:
            raise KeyError(song_id)
        return self._track(found[0])

    def stream(self, song_id: str):
        return httpx.stream("GET", f"{self.url}/Items/{song_id}/Download", headers=self._headers(), timeout=60)

    def sign_out(self) -> None:
        httpx.post(f"{self.url}/Sessions/Logout", headers=self._headers(), timeout=5)


KINDS = {kind.KIND: kind for kind in (Subsonic, Jellyfin)}


class MusicServer:
    """The one server the user has connected, if any."""

    def __init__(self, library: Library):
        self.library = library
        self.file = library.root / "server.json"

    def _read(self) -> dict | None:
        return json.loads(self.file.read_text(encoding="utf-8")) if self.file.exists() else None

    def _open(self) -> Server:
        saved = self._read()
        if saved is None:
            raise ServerProblem("Connect your music server in Settings first.")
        return KINDS[saved["kind"]](saved["url"], saved["login"])

    def state(self) -> dict | None:
        saved = self._read()
        return saved and {"kind": saved["kind"], "url": saved["url"], "user": saved["user"]}

    def connect(self, address: str, user: str, password: str) -> None:
        address = address.strip().rstrip("/")
        url = address if "://" in address else f"http://{address}"
        parts = urlsplit(url)
        if parts.scheme not in ("http", "https") or not parts.hostname or parts.username:
            raise ServerProblem("That is not a server address. It looks like http://192.168.1.5:4533.")
        try:
            kind, url = next(((k, found) for k in KINDS.values() if (found := k.there(url))), (None, url))
        except (httpx.HTTPError, httpx.InvalidURL):
            raise ServerProblem("No server answered at that address. Check that it is running and that the port is right.")
        if kind is None:
            raise ServerProblem("That is not a Navidrome, Subsonic or Jellyfin server.")
        login = kind.sign_in(url, user, password)
        write_json(self.file, {"kind": kind.KIND, "url": url, "user": user, "login": login})
        os.chmod(self.file, 0o600)

    def disconnect(self) -> None:
        try:
            self._open().sign_out()
        except (ServerProblem, httpx.HTTPError):
            pass
        self.file.unlink(missing_ok=True)

    def search(self, text: str) -> list[dict]:
        return self._open().search(text)

    def add(self, song_id: str, folder: Path) -> dict:
        """Copies the original file. A locked one is refused by the library, like any other file."""
        if not re.fullmatch(r"[\w-]{1,80}", song_id):
            raise KeyError(song_id)
        server = self._open()
        track = server.song(song_id)
        target = folder / PurePath(f"song.{re.sub('[^a-z0-9]', '', track['suffix']) or 'mp3'}")
        size = 0
        with server.stream(song_id) as answer, target.open("wb") as out:
            if answer.status_code in (401, 403):
                raise ServerProblem("Your server does not let this user download songs.")
            if answer.status_code != 200 or re.search("json|xml|html", answer.headers.get("content-type", "")):
                raise ServerProblem("Your server did not send the song.")
            for chunk in answer.iter_bytes():
                size += len(chunk)
                if size > MAX_BYTES:
                    raise ServerProblem("This song is too large.")
                out.write(chunk)
        source = {"kind": "server", "title": track["title"], "artist": track["artist"]}
        return self.library.add(target, name=f"{track['title'].replace('/', ' ')}{target.suffix}", source=source)
