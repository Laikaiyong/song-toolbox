"""Asks GitHub for the newest version. Nothing about the user or their music is sent."""

import logging
import re
import time

import httpx

from . import __version__

LATEST = "https://api.github.com/repos/Laikaiyong/song-toolbox/releases/latest"
ASK_EVERY = 12 * 60 * 60
RETRY_AFTER = 30 * 60
log = logging.getLogger(__name__)


def _number(version: str) -> tuple[int, ...]:
    return tuple(int(n) for n in re.findall(r"\d+", version))


class Updates:
    def __init__(self):
        self._newest: dict | None = None
        self._ask_after = 0.0

    def newer(self) -> dict | None:
        if time.monotonic() >= self._ask_after:
            try:
                found = httpx.get(LATEST, headers={"User-Agent": "song-toolbox"}, timeout=10, follow_redirects=True).raise_for_status().json()
                self._newest = {"version": found["tag_name"].removeprefix("v"), "url": found["html_url"]}
                self._ask_after = time.monotonic() + ASK_EVERY
            except (httpx.HTTPError, ValueError, KeyError):
                log.info("Could not look for a new version")
                self._ask_after = time.monotonic() + RETRY_AFTER
        newest = self._newest
        return newest if newest and _number(newest["version"]) > _number(__version__) else None
