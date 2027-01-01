"""One audio or video file from a link the user has, such as a band's download or a shared folder.

Streaming services are refused, with the servers that hold their sound. So are pages and live streams.
"""

import re
from pathlib import Path, PurePosixPath
from urllib.parse import parse_qsl, unquote, urlencode, urlsplit, urlunsplit

import httpx

from .library import AUDIO, VIDEO, Library

MAX_BYTES = 1_000_000_000
MOST_REDIRECTS = 8

# The second address of a pair is where the service keeps its sound, which ripping sites hand out.
STREAMING = {
    "YouTube": ("youtube.com", "youtu.be", "youtube-nocookie.com", "googlevideo.com"),
    "Spotify": ("spotify.com", "spotify.link", "scdn.co", "spotifycdn.com"),
    "Apple Music": ("music.apple.com", "itunes.apple.com", "mzstatic.com"),
    "Vimeo": ("vimeo.com", "vimeocdn.com"),
    "Dailymotion": ("dailymotion.com", "dai.ly", "dmcdn.net"),
    "SoundCloud": ("soundcloud.com", "sndcdn.com"),
    "Deezer": ("deezer.com", "dzcdn.net"),
    "TIDAL": ("tidal.com",),
    "Amazon Music": ("music.amazon.com",),
    "TikTok": ("tiktok.com", "tiktokcdn.com"),
    "Bilibili": ("bilibili.com", "bilivideo.com"),
    "NetEase Music": ("music.163.com", "music.126.net"),
    "QQ Music": ("y.qq.com", "qqmusic.qq.com"),
    "Audius": ("audius.co",),
    "Jamendo": ("jamendo.com",),
    "ccMixter": ("ccmixter.org",),
}
QUEUED = ("YouTube", "Vimeo", "SoundCloud")
TYPES = {
    "audio/mpeg": ".mp3", "audio/mp3": ".mp3", "audio/mp4": ".m4a", "audio/x-m4a": ".m4a", "audio/m4a": ".m4a", "audio/aac": ".aac",
    "audio/flac": ".flac", "audio/x-flac": ".flac", "audio/wav": ".wav", "audio/x-wav": ".wav", "audio/wave": ".wav",
    "audio/ogg": ".ogg", "application/ogg": ".ogg", "audio/opus": ".opus", "audio/aiff": ".aiff", "audio/x-aiff": ".aiff",
    "video/mp4": ".mp4", "video/quicktime": ".mov", "video/webm": ".webm", "audio/webm": ".webm", "video/x-matroska": ".mkv",
}


class BadWebLink(ValueError):
    pass


def service(host: str) -> str | None:
    return next((name for name, sites in STREAMING.items() if any(host == s or host.endswith(f".{s}") for s in sites)), None)


def check(url: str) -> str:
    try:
        parts = urlsplit(url)
        host = (parts.hostname or "").rstrip(".").lower()
    except ValueError:
        host = ""
    if not re.fullmatch(r"[^\s%]+", host) or parts.scheme not in ("http", "https"):
        raise BadWebLink("That is not a web link. It should start with https:// and end in a file such as song.mp3.")
    if name := service(host):
        more = " You can add the link to your queue and sing along in its own player." if name in QUEUED else ""
        raise BadWebLink(f"{name} does not allow its songs to be downloaded.{more}")
    if host.endswith("dropbox.com"):
        # Dropbox shows a page unless the link asks for the file.
        query = [(k, v) for k, v in parse_qsl(parts.query) if k not in ("dl", "raw")] + [("dl", "1")]
        return urlunsplit(parts._replace(query=urlencode(query)))
    return url


def file_name(response: httpx.Response) -> str:
    sent = response.headers.get("content-disposition", "")
    kind = response.headers.get("content-type", "").split(";")[0].strip().lower()
    if re.search("html|mpegurl|dash", kind):
        raise BadWebLink("That link opens a page or a stream, not a file. If the page has a download button, save the file and choose it here.")
    if found := re.search(r"filename\*=(?:UTF-8|utf-8)''([^;]+)", sent):
        name = unquote(found[1])
    elif found := re.search(r'filename="([^"]+)"|filename=([^;]+)', sent):
        name = found[1] or found[2]
    else:
        name = unquote(urlsplit(str(response.url)).path)
    name = PurePosixPath(name.strip().replace("\\", "/")).name or "Song"
    if PurePosixPath(name).suffix.lower() in AUDIO | VIDEO | {".m4p"}:
        return name
    if kind not in TYPES:
        raise BadWebLink("That link does not lead to a music or video file.")
    return name + TYPES[kind]


def add(library: Library, link: str, folder: Path) -> dict:
    link = link.strip()
    url = link if "://" in link else f"https://{link}"
    given = urlsplit(check(url))
    for _ in range(MOST_REDIRECTS):
        try:
            with httpx.stream("GET", check(url), headers={"User-Agent": "song-toolbox"}, timeout=30) as response:
                if response.next_request:
                    url = str(response.next_request.url)
                    continue
                if response.status_code in (401, 403):
                    raise BadWebLink("That site did not let the file be downloaded. The link may be private or too old.")
                if response.status_code != 200:
                    raise BadWebLink("No file was found at that link.")
                name = file_name(response)
                # The name comes from the site, so it is never used as a path.
                target = folder / f"song{PurePosixPath(name).suffix.lower()}"
                size = 0
                with target.open("wb") as out:
                    for chunk in response.iter_bytes():
                        size += len(chunk)
                        if size > MAX_BYTES:
                            raise BadWebLink("That file is too large.")
                        out.write(chunk)
        except httpx.InvalidURL:
            raise BadWebLink("That is not a web link.")
        # What follows the question mark can be a private key to the file.
        source = {"kind": "link", "url": urlunsplit((given.scheme, given.netloc.rpartition("@")[2], given.path, "", ""))}
        return library.add(target, name=name, source=source)
    raise BadWebLink("That link keeps leading to other links.")
