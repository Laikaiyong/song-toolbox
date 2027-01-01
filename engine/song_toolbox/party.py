"""Song requests from phones on the same Wi-Fi.

This is a second, much smaller server. It is off until the user turns it on, and it can
only list karaoke songs and add songs or links to the queue. The main app stays closed to the network.
"""

import secrets
import socket
import threading
import time
from pathlib import Path

import httpx
import psutil
import segno
import uvicorn
from fastapi import FastAPI, HTTPException
from fastapi.responses import HTMLResponse
from pydantic import StringConstraints
from typing import Annotated

from .library import Library
from .singers import Pick, SingerQueue

PAGE = Path(__file__).with_name("party.html")
WORDS = Path(__file__).with_name("party_words.json")


class RequestIn(Pick):
    singer: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=40)]


def create_party_app(library: Library, queue: SingerQueue, code: str) -> FastAPI:
    app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)

    def check(given: str) -> None:
        if not secrets.compare_digest(given.encode(), code.encode()):
            raise HTTPException(404)

    @app.get("/{given}")
    def page(given: str):
        check(given)
        return HTMLResponse(PAGE.read_text(encoding="utf-8").replace("/*words*/{}", WORDS.read_text(encoding="utf-8")))

    @app.get("/{given}/songs")
    def songs(given: str):
        check(given)
        return [{k: s[k] for k in ("id", "title", "artist")} for s in library.all() if s["status"] == "ready"]

    @app.get("/{given}/queue")
    def waiting(given: str):
        check(given)
        return [{k: e[k] for k in ("singer", "title")} for e in queue.all()]

    @app.post("/{given}/queue", status_code=201)
    def ask(given: str, body: RequestIn):
        check(given)
        try:
            queue.add(body, body.singer)
        except KeyError:
            raise HTTPException(404, "That song is no longer available.")
        except ValueError as error:
            raise HTTPException(409, str(error))
        except httpx.HTTPError:
            raise HTTPException(502, "That service did not answer. Try again.")
        return {"ok": True}

    return app


VIRTUAL = ("bridge", "vmnet", "docker", "veth", "br-", "virbr", "awdl", "llw", "vEthernet")


def pick_address(interfaces: dict[str, list]) -> str | None:
    """This computer's Wi-Fi or cable address.

    The default route is no use here, because a VPN takes it over and phones cannot reach that.
    VPN links are point-to-point, so unlike real networks they have no broadcast address.
    """
    found = [
        entry.address
        for name, entries in sorted(interfaces.items())
        if not name.startswith(VIRTUAL)
        for entry in entries
        if entry.family == socket.AF_INET
        and entry.broadcast
        and not entry.ptp
        and not entry.address.startswith(("127.", "169.254."))
    ]
    return found[0] if found else None


class Party:
    def __init__(self, library: Library, queue: SingerQueue):
        self.library, self.queue = library, queue
        self._server: uvicorn.Server | None = None
        self._url = ""

    def state(self) -> dict:
        if self._server is None:
            return {"url": None, "qr": None}
        return {"url": self._url, "qr": segno.make(self._url, error="m").svg_data_uri(scale=6, border=2)}

    def start(self) -> dict:
        if self._server:
            return self.state()
        address = pick_address(psutil.net_if_addrs())
        if address is None:
            raise ConnectionError("This computer is not on a network. Join the Wi-Fi first.")
        code = secrets.token_urlsafe(6)
        sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
        sock.bind(("0.0.0.0", 0))
        config = uvicorn.Config(create_party_app(self.library, self.queue, code), log_level="warning")
        server = uvicorn.Server(config)
        threading.Thread(target=server.run, kwargs={"sockets": [sock]}, daemon=True).start()
        deadline = time.time() + 5
        while not server.started:
            if time.time() > deadline:
                server.should_exit = True
                raise ConnectionError("Phone requests could not be started. Try again.")
            time.sleep(0.02)
        self._server = server
        self._url = f"http://{address}:{sock.getsockname()[1]}/{code}"
        return self.state()

    def stop(self) -> dict:
        if self._server:
            self._server.should_exit = True
            self._server = None
        return self.state()
