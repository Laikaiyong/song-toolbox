"""Shared lyrics. Words are stored only when the sender has the right to share them.

Every other submission is stored as timings without words. See ../LEGAL.md.
"""

import json
import os
import secrets
import sqlite3
import time
from collections import defaultdict, deque
from contextlib import closing
from typing import Annotated, Literal

from fastapi import FastAPI, Header, HTTPException, Request
from pydantic import BaseModel, Field, StringConstraints, model_validator

SCHEMA = """
CREATE TABLE IF NOT EXISTS lyrics (
  id INTEGER PRIMARY KEY,
  title TEXT NOT NULL, artist TEXT NOT NULL, title_key TEXT NOT NULL, artist_key TEXT NOT NULL,
  duration REAL NOT NULL, language TEXT NOT NULL,
  rights TEXT NOT NULL, proof TEXT NOT NULL,
  lines TEXT, timing TEXT,
  created REAL NOT NULL, hidden INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS lyrics_song ON lyrics (title_key, artist_key);
CREATE TABLE IF NOT EXISTS reports (
  id INTEGER PRIMARY KEY, lyrics_id INTEGER NOT NULL REFERENCES lyrics (id),
  kind TEXT NOT NULL, contact TEXT NOT NULL, message TEXT NOT NULL, created REAL NOT NULL
);
"""
# Different releases of one recording differ slightly in length.
DURATION_SLACK = 2.5
WRITES_PER_HOUR = 30

Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=200)]
Seconds = Annotated[float, Field(ge=0, le=7200)]


class Word(BaseModel):
    text: str = Field(min_length=1, max_length=80)
    start: Seconds
    end: Seconds


class Line(BaseModel):
    words: list[Word] = Field(min_length=1, max_length=200)
    heard: bool = False


class Submission(BaseModel):
    title: Name
    artist: Name
    duration: float = Field(gt=0, le=7200)
    language: str = Field("", max_length=12)
    rights: Literal["mine", "open", "unsure"]
    proof: str = Field("", max_length=500)
    lines: list[Line] | None = Field(None, min_length=1, max_length=600)
    timing: list[Annotated[list[tuple[Seconds, Seconds]], Field(max_length=200)]] | None = Field(
        None, min_length=1, max_length=600
    )

    @model_validator(mode="after")
    def words_need_rights(self):
        if self.rights == "unsure" and (self.lines or not self.timing):
            raise ValueError("Without the right to share the words, send timings only.")
        if self.rights != "unsure" and (self.timing or not self.lines):
            raise ValueError("Send the lines.")
        if self.rights == "open" and not self.proof.startswith(("https://", "http://")):
            raise ValueError("Link to the page that shows the open licence.")
        return self


class Report(BaseModel):
    kind: Literal["copyright", "wrong"]
    contact: str = Field("", max_length=200)
    message: str = Field(min_length=1, max_length=2000)

    @model_validator(mode="after")
    def owner_can_be_reached(self):
        if self.kind == "copyright" and not self.contact.strip():
            raise ValueError("A copyright report needs a contact.")
        return self


def key(text: str) -> str:
    return "".join(ch for ch in text.casefold() if ch.isalnum())


def create_app(database: str, admin_token: str | None) -> FastAPI:
    app = FastAPI(title="Song Toolbox lyrics")
    recent: dict[str, deque[float]] = defaultdict(deque)

    def connect():
        db = sqlite3.connect(database, timeout=10)
        db.row_factory = sqlite3.Row
        return closing(db)

    with connect() as db, db:
        db.executescript(SCHEMA)

    def limit(request: Request) -> None:
        now, seen = time.time(), recent[request.client.host if request.client else ""]
        while seen and seen[0] < now - 3600:
            seen.popleft()
        if len(seen) >= WRITES_PER_HOUR:
            raise HTTPException(429, "Too many submissions. Try again later.")
        seen.append(now)

    def public(row: sqlite3.Row) -> dict:
        return {
            **{k: row[k] for k in ("id", "title", "artist", "duration", "language", "rights", "proof", "created")},
            "lines": json.loads(row["lines"]) if row["lines"] else None,
            "timing": json.loads(row["timing"]) if row["timing"] else None,
        }

    @app.get("/lyrics")
    def find(title: str, artist: str, duration: float):
        with connect() as db:
            rows = db.execute(
                "SELECT * FROM lyrics WHERE title_key = ? AND artist_key = ? AND abs(duration - ?) <= ?"
                " AND NOT hidden ORDER BY lines IS NULL, created DESC, id DESC LIMIT 20",
                (key(title), key(artist), duration, DURATION_SLACK),
            ).fetchall()
        return [public(r) for r in rows]

    @app.get("/lyrics/{entry_id}")
    def read(entry_id: int):
        with connect() as db:
            row = db.execute("SELECT * FROM lyrics WHERE id = ? AND NOT hidden", (entry_id,)).fetchone()
        if row is None:
            raise HTTPException(404, "Not found.")
        return public(row)

    @app.post("/lyrics", status_code=201)
    def submit(body: Submission, request: Request):
        """A correction is a new entry. Older versions stay, so a bad edit never destroys a good one."""
        limit(request)
        lines = json.dumps([ln.model_dump() for ln in body.lines], ensure_ascii=False) if body.lines else None
        timing = json.dumps(body.timing) if body.timing else None
        with connect() as db, db:
            same = db.execute(
                "SELECT id FROM lyrics WHERE title_key = ? AND artist_key = ? AND lines IS ? AND timing IS ? AND NOT hidden",
                (key(body.title), key(body.artist), lines, timing),
            ).fetchone()
            if same:
                return {"id": same["id"]}
            cursor = db.execute(
                "INSERT INTO lyrics (title, artist, title_key, artist_key, duration, language, rights, proof, lines,"
                " timing, created) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
                (body.title, body.artist, key(body.title), key(body.artist), body.duration, body.language)
                + (body.rights, body.proof, lines, timing, time.time()),
            )
            return {"id": cursor.lastrowid}

    @app.post("/lyrics/{entry_id}/reports", status_code=201)
    def report(entry_id: int, body: Report, request: Request):
        """A copyright report hides the entry at once. The operator reviews it afterwards."""
        limit(request)
        with connect() as db, db:
            if db.execute("SELECT 1 FROM lyrics WHERE id = ?", (entry_id,)).fetchone() is None:
                raise HTTPException(404, "Not found.")
            db.execute(
                "INSERT INTO reports (lyrics_id, kind, contact, message, created) VALUES (?, ?, ?, ?, ?)",
                (entry_id, body.kind, body.contact, body.message, time.time()),
            )
            if body.kind == "copyright":
                db.execute("UPDATE lyrics SET hidden = 1 WHERE id = ?", (entry_id,))
        return {"hidden": body.kind == "copyright"}

    def require_admin(token: str) -> None:
        if not admin_token or not secrets.compare_digest(token.encode(), admin_token.encode()):
            raise HTTPException(403, "Not allowed.")

    @app.get("/admin/reports")
    def reports(x_admin_token: Annotated[str, Header()] = ""):
        require_admin(x_admin_token)
        with connect() as db:
            return [dict(r) for r in db.execute("SELECT * FROM reports ORDER BY id DESC LIMIT 200")]

    @app.put("/admin/lyrics/{entry_id}/hidden")
    def set_hidden(entry_id: int, hidden: bool, x_admin_token: Annotated[str, Header()] = ""):
        require_admin(x_admin_token)
        with connect() as db, db:
            db.execute("UPDATE lyrics SET hidden = ? WHERE id = ?", (hidden, entry_id))
        return {"hidden": hidden}

    return app


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(
        create_app(os.environ.get("LYRICS_DB", "lyrics.db"), os.environ.get("ADMIN_TOKEN")),
        host=os.environ.get("HOST", "127.0.0.1"),
        port=int(os.environ.get("PORT", "4871")),
    )
