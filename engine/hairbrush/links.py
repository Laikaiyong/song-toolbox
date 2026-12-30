"""Links to songs on other services. They play in that service's own player, unchanged. Nothing is downloaded."""

import re
from urllib.parse import parse_qs, urlsplit

import httpx

# Only these addresses are ever contacted, so a pasted link cannot make the app call anything else.
OEMBED = {
    "youtube": "https://www.youtube.com/oembed",
    "vimeo": "https://vimeo.com/api/oembed.json",
    "soundcloud": "https://soundcloud.com/oembed",
}
NAMES = {"youtube": "YouTube", "vimeo": "Vimeo", "soundcloud": "SoundCloud"}


class BadLink(ValueError):
    pass


def parse(text: str) -> tuple[str, str]:
    """The service, and the one standard address for the song."""
    text = text.strip()
    parts = urlsplit(text if "://" in text else f"https://{text}")
    host = (parts.hostname or "").removeprefix("www.").removeprefix("m.").removeprefix("music.")
    path = parts.path.strip("/")
    if host in ("youtube.com", "youtube-nocookie.com", "youtu.be"):
        found = re.match(r"(?:shorts/|embed/|live/)([\w-]{11})(?:/|$)", path)
        video = path[:11] if host == "youtu.be" else found[1] if found else parse_qs(parts.query).get("v", [""])[0]
        if re.fullmatch(r"[\w-]{11}", video):
            return "youtube", f"https://www.youtube.com/watch?v={video}"
        raise BadLink("That YouTube link does not point to one video.")
    if host in ("vimeo.com", "player.vimeo.com"):
        if found := re.search(r"(?:^|/)(\d+)(?:/([0-9a-f]+))?$", path):
            return "vimeo", "https://vimeo.com/" + "/".join(filter(None, found.groups()))
        raise BadLink("That Vimeo link does not point to one video.")
    if host == "soundcloud.com":
        if re.fullmatch(r"[\w-]+/[\w-]+", path) and path.split("/")[1] not in ("sets", "tracks", "likes", "reposts", "albums"):
            return "soundcloud", f"https://soundcloud.com/{path}"
        raise BadLink("That SoundCloud link does not point to one track.")
    if host == "on.soundcloud.com":
        raise BadLink("Open that short SoundCloud link first, then copy the full address.")
    raise BadLink("Paste a link from YouTube, Vimeo or SoundCloud.")


def look_up(text: str) -> dict:
    service, url = parse(text)
    response = httpx.get(OEMBED[service], params={"url": url, "format": "json"}, timeout=15)
    if response.status_code in (401, 403):
        raise BadLink(f"The owner only lets this play on {NAMES[service]} itself. Try another version of the song.")
    if response.status_code in (400, 404):
        raise BadLink("That link was not found. It may be private or removed.")
    data = response.raise_for_status().json()
    artist = data.get("author_name") or NAMES[service]
    title = (data.get("title") or "Untitled").removesuffix(f" by {artist}")
    return {"service": service, "url": url, "title": title[:200], "artist": artist[:200]}
