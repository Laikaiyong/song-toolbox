"""Local web app. It listens on this computer only."""

import json
import logging
import os
import re
import shutil
import sys
import tempfile
import threading
import webbrowser
from dataclasses import asdict
from pathlib import Path
from typing import Literal

import httpx
from fastapi import FastAPI, Form, HTTPException, Query, Request, UploadFile
from fastapi.responses import FileResponse, JSONResponse, PlainTextResponse, Response
from fastapi.staticfiles import StaticFiles
import psutil
from pydantic import BaseModel, Field, ValidationError, field_validator

from . import lyrics as ly
from . import __version__, covers, discs, effects, folder, latin, links, music, render, songlists, sources, stores, video, weblinks
from .library import Library, NotPlayable, write_json
from .party import Party
from .pipeline import LANGUAGES, MODEL_BYTES, Engine
from .playlists import Playlists
from .recordings import Levels, Recordings, TakeIn
from .servers import MusicServer, ServerProblem
from .singers import Pick, SingerQueue
from .updates import Updates

PORT = int(os.environ.get("SONG_TOOLBOX_PORT", "4870"))
HOSTS = {f"127.0.0.1:{PORT}", f"localhost:{PORT}"}
WEB = Path(__file__).resolve().parents[2] / "web" / "dist"


class ArchiveIn(BaseModel):
    identifier: str = Field(pattern=r"^[\w.-]+$")
    name: str


class DetailsIn(BaseModel):
    title: str | None = Field(None, min_length=1, max_length=200)
    artist: str | None = Field(None, min_length=1, max_length=200)
    favourite: bool | None = None


class PlaylistIn(BaseModel):
    name: str = Field(min_length=1, max_length=100)


class NamedSong(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    artist: str = Field("", max_length=200)


class NamedList(PlaylistIn):
    songs: list[NamedSong] = Field(min_length=1, max_length=songlists.MOST_SONGS)


class BringIn(BaseModel):
    lists: list[NamedList] = Field(min_length=1, max_length=2000)


class LinkIn(BaseModel):
    link: str = Field(min_length=1, max_length=500)


class WebLinkIn(BaseModel):
    # Links to shared files carry long keys.
    link: str = Field(min_length=1, max_length=4000)


class SheetIn(BaseModel):
    text: str = Field(max_length=50_000)


class EditIn(BaseModel):
    text: str | None = Field(None, max_length=1000)
    shift: float = Field(0, ge=-30, le=30)
    all_lines: bool = False


class ShareIn(BaseModel):
    rights: Literal["mine", "open", "unsure"]
    proof: str = Field("", max_length=500)


class ExportIn(BaseModel):
    tracks: list[render.Track] = Field(min_length=1, max_length=3)
    format: Literal["mp3", "m4a", "flac", "wav", "ogg"]
    title: str = Field(min_length=1, max_length=120)


class QueueIn(Pick):
    singer: str = Field("", max_length=40)


class MoveIn(BaseModel):
    step: Literal[-1, 1]


class FormatIn(BaseModel):
    format: Literal["mp3", "m4a", "flac", "wav", "ogg"]


class ListenIn(BaseModel):
    # Empty lets the computer work out the language.
    language: str = ""

    @field_validator("language")
    @classmethod
    def known(cls, language: str) -> str:
        if language and language not in LANGUAGES:
            raise ValueError("That language is not one it can listen for.")
        return language


class VideoIn(BaseModel):
    shape: video.Shape = "wide"
    latin: bool = False


class SongVideoIn(VideoIn):
    semitones: float = Field(0, ge=-12, le=12)
    rate: float = Field(1, ge=0.5, le=2)
    vocals: float = Field(0, ge=0, le=1.5)
    reverb: float = Field(0, ge=0, le=1)
    echo: float = Field(0, ge=0, le=1)


class FolderIn(BaseModel):
    path: str = Field(min_length=1, max_length=2000)
    prepare: bool = True


class ServerIn(BaseModel):
    address: str = Field(min_length=1, max_length=300)
    user: str = Field(min_length=1, max_length=200)
    password: str = Field(max_length=500)


class ServerSongIn(BaseModel):
    id: str = Field(max_length=80)


class DiscSongIn(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    artist: str = Field("", max_length=200)


class SettingsIn(BaseModel):
    voice_low: float | None = Field(None, ge=24, le=100)
    voice_high: float | None = Field(None, ge=24, le=100)
    server: str = Field("", max_length=300)
    # Where the user buys music. Empty means the region set on this computer.
    country: str = Field("", pattern=r"^([A-Z]{2})?$")
    updates: bool = True


def keep_upload(file: UploadFile, target: Path) -> Path:
    with target.open("wb") as out:
        shutil.copyfileobj(file.file, out, 1 << 20)
    return target


def create_app(library: Library, engine: Engine, watch: bool = False) -> FastAPI:
    app = FastAPI(title="Song Toolbox", docs_url=None, redoc_url=None, openapi_url=None)
    settings_file = library.root / "settings.json"
    singers = SingerQueue(library)
    party = Party(library, singers)
    recordings = Recordings(library)
    playlists = Playlists(library)
    music_folder = folder.MusicFolder(library, engine)
    music_server = MusicServer(library)
    updates = Updates()
    if watch:
        music_folder.start()

    @app.middleware("http")
    async def local_only(request: Request, call_next):
        # Stops other websites, open in the same browser, from driving this app.
        origin = request.headers.get("origin")
        allowed = request.headers.get("host") in HOSTS and (
            origin is None or origin.removeprefix("http://") in HOSTS
        )
        if not allowed:
            return JSONResponse({"detail": "Song Toolbox only answers this computer."}, 403)
        return await call_next(request)

    @app.exception_handler(KeyError)
    async def missing(_, __):
        return JSONResponse({"detail": "That is no longer in the library."}, 404)

    @app.exception_handler(NotPlayable)
    async def unplayable(_, error):
        return JSONResponse({"detail": str(error)}, 422)

    @app.exception_handler(ServerProblem)
    async def server_problem(_, error):
        return JSONResponse({"detail": str(error)}, 422)

    @app.exception_handler(httpx.HTTPError)
    async def offline(_, __):
        return JSONResponse({"detail": "The online service did not answer. Check your connection and try again."}, 502)

    def settings() -> dict:
        saved = json.loads(settings_file.read_text(encoding="utf-8")) if settings_file.exists() else {}
        return SettingsIn(**saved).model_dump()

    def current(song_id: str) -> tuple[dict, list[ly.Line]]:
        data = library.lyrics(song_id)
        if data is None:
            raise HTTPException(409, "Make the karaoke version first.")
        return data, ly.from_json(data["lines"])

    def server() -> str:
        url = settings()["server"].rstrip("/")
        if not url:
            raise HTTPException(409, "Add a lyrics server in Settings first.")
        return url

    @app.get("/api/settings")
    def read_settings():
        return settings()

    @app.put("/api/settings")
    def save_settings(body: SettingsIn):
        if body.server and not re.match(r"^https?://", body.server):
            raise HTTPException(422, "The server address must start with http:// or https://.")
        write_json(settings_file, body.model_dump())
        return body

    @app.get("/api/update")
    def look_for_update():
        return {"version": __version__, "newer": updates.newer() if settings()["updates"] else None}

    @app.get("/api/languages")
    def languages():
        return sorted(LANGUAGES)

    @app.get("/api/effects/{name}.wav")
    def effect(name: Literal["reverb", "echo"]):
        return Response(effects.as_wav(name), media_type="audio/wav")

    @app.get("/api/folder")
    def read_folder():
        return music_folder.state()

    @app.put("/api/folder")
    def choose_folder(body: FolderIn):
        try:
            music_folder.choose(body.path, body.prepare)
        except folder.BadFolder as error:
            raise HTTPException(422, str(error))
        return music_folder.state()

    @app.delete("/api/folder")
    def forget_folder():
        music_folder.forget()
        return music_folder.state()

    @app.post("/api/folder/pick")
    def pick_folder():
        return {"path": folder.pick()}

    @app.get("/api/server")
    def read_server():
        return music_server.state()

    @app.put("/api/server")
    def connect_server(body: ServerIn):
        music_server.connect(body.address, body.user, body.password)
        return music_server.state()

    @app.delete("/api/server", status_code=204)
    def disconnect_server():
        music_server.disconnect()

    @app.get("/api/server/songs")
    def search_server(q: str = Query(min_length=1, max_length=200)):
        return music_server.search(q)

    @app.post("/api/server/songs")
    def add_from_server(body: ServerSongIn):
        with tempfile.TemporaryDirectory() as tmp:
            return music_server.add(body.id, Path(tmp))

    @app.get("/api/discs")
    def list_discs():
        return discs.all_discs()

    @app.get("/api/discs/{disc}/names")
    def disc_names(disc: str):
        return discs.names(disc)

    @app.post("/api/discs/{disc}/tracks/{number}")
    def add_from_disc(disc: str, number: int, body: DiscSongIn):
        with tempfile.TemporaryDirectory() as tmp:
            return discs.add(library, disc, number, body.title, body.artist, Path(tmp))

    @app.get("/api/stores")
    def list_stores():
        return {"home": stores.home_country(), "countries": sorted(stores.COUNTRIES)}

    @app.get("/api/stores/find")
    def find_in_stores(title: str = Query(max_length=200), artist: str = Query("", max_length=200)):
        country = settings()["country"] or stores.home_country()
        return {"country": country, "itunes": stores.itunes(title, artist, country), "bandcamp": stores.bandcamp(title, artist)}

    @app.get("/api/songs")
    def songs():
        return library.all()

    @app.post("/api/songs")
    def upload(file: UploadFile):
        name = Path(file.filename or "song").name
        with tempfile.TemporaryDirectory() as tmp:
            return library.add(keep_upload(file, Path(tmp) / f"song{Path(name).suffix}"), name=name)

    @app.post("/api/songs/from-link")
    def add_from_link(body: WebLinkIn):
        with tempfile.TemporaryDirectory() as tmp:
            try:
                return weblinks.add(library, body.link, Path(tmp))
            except weblinks.BadWebLink as error:
                raise HTTPException(422, str(error))

    @app.get("/api/archive")
    def archive_search(q: str):
        return sources.search(q)

    @app.get("/api/archive/{identifier}")
    def archive_item(identifier: str):
        try:
            return sources.item(identifier)
        except PermissionError as error:
            raise HTTPException(403, str(error))

    @app.post("/api/archive")
    def archive_add(body: ArchiveIn):
        with tempfile.TemporaryDirectory() as tmp:
            target = Path(tmp) / f"song{Path(body.name).suffix}"
            try:
                source = sources.download(body.identifier, body.name, target)
            except PermissionError as error:
                raise HTTPException(403, str(error))
            except FileNotFoundError:
                raise HTTPException(404, "That track is no longer available.")
            return library.add(target, name=body.name, source=source)

    @app.patch("/api/songs/{song_id}")
    def rename(song_id: str, body: DetailsIn):
        return library.update(song_id, **body.model_dump(exclude_none=True))

    @app.delete("/api/songs/{song_id}", status_code=204)
    def remove(song_id: str):
        library.remove(song_id)

    @app.post("/api/songs/{song_id}/karaoke")
    def make_karaoke(song_id: str):
        song = library.get(song_id)
        return engine.submit(song_id) if song["status"] in ("added", "failed") else song

    @app.post("/api/songs/{song_id}/listen")
    def listen_again(song_id: str, body: ListenIn):
        if library.get(song_id)["status"] != "ready":
            raise HTTPException(409, "Make the karaoke version first.")
        return engine.submit(song_id, listen_again={"language": body.language or None})

    @app.get("/api/songs/{song_id}/latin")
    def lyrics_in_latin(song_id: str):
        data, lines = current(song_id)
        spelled = latin.spell(lines, data["language"])
        return spelled and {"kind": spelled["kind"], "lines": [[asdict(w) for w in line] for line in spelled["lines"]]}

    @app.get("/api/songs/{song_id}/melody")
    def melody(song_id: str):
        file = library.folder(song_id) / "melody.json"
        if not file.exists():
            vocals = library.audio(song_id, "vocals")
            if not vocals.exists():
                raise HTTPException(409, "Make the karaoke version first.")
            write_json(file, music.melody(str(vocals)))
        return json.loads(file.read_text(encoding="utf-8"))

    @app.get("/api/songs/{song_id}/audio/{part}")
    def audio(song_id: str, part: Literal["original", "vocals", "backing"]):
        path = library.audio(song_id, part)
        if not path.exists():
            raise HTTPException(404, "This part is not ready yet.")
        return FileResponse(path)

    @app.get("/api/songs/{song_id}/cover")
    def cover(song_id: str):
        data = library.cover(song_id)
        if data is None:
            raise HTTPException(404, "This song has no cover picture.")
        return Response(data, media_type=covers.kind(data), headers={"Cache-Control": "max-age=86400"})

    @app.get("/api/songs/{song_id}/lyrics")
    def read_lyrics(song_id: str):
        library.get(song_id)
        return library.lyrics(song_id)

    @app.put("/api/songs/{song_id}/lyrics")
    def paste_lyrics(song_id: str, body: SheetIn):
        """Lyrics the user supplies. LRC keeps its own line times, plain text is timed by the recording."""
        lines = ly.parse_lrc(body.text)
        heard = library.lyrics(song_id, "heard")
        language = heard["language"] if heard else ""
        if not lines:
            if heard is None:
                raise HTTPException(409, "Make the karaoke version first, so there is something to time against.")
            lines = ly.time_sheet(ly.parse_sheet(body.text), ly.from_json(heard["lines"]))
        if not lines:
            raise HTTPException(422, "No lyrics were found in that text.")
        return library.save_lyrics(song_id, lines, language, "supplied")

    @app.patch("/api/songs/{song_id}/lyrics/{index}")
    def edit_lyrics(song_id: str, index: int, body: EditIn):
        data, lines = current(song_id)
        if not 0 <= index < len(lines):
            raise HTTPException(404, "That line no longer exists.")
        if body.text is not None:
            lines[index] = ly.edit_line(lines[index], body.text)
        for line in lines if body.all_lines else [lines[index]]:
            for word in line.words:
                word.start, word.end = max(word.start + body.shift, 0), max(word.end + body.shift, 0)
        lines = sorted((ln for ln in lines if ln.words), key=lambda ln: ln.words[0].start)
        return library.save_lyrics(song_id, lines, data["language"], data["origin"])

    @app.delete("/api/songs/{song_id}/lyrics")
    def restore_transcript(song_id: str):
        heard = library.lyrics(song_id, "heard")
        if heard is None:
            raise HTTPException(409, "Make the karaoke version first.")
        return library.save_lyrics(song_id, ly.from_json(heard["lines"]), heard["language"], "transcribed")

    @app.get("/api/songs/{song_id}/lyrics.lrc")
    def export_lrc(song_id: str):
        _, lines = current(song_id)
        return PlainTextResponse(
            ly.to_lrc(lines), headers={"Content-Disposition": f'attachment; filename="{song_id}.lrc"'}
        )

    @app.get("/api/songs/{song_id}/shared")
    def find_shared(song_id: str):
        song = library.get(song_id)
        query = {k: song[k] for k in ("title", "artist", "duration")}
        return httpx.get(f"{server()}/lyrics", params=query, timeout=20).raise_for_status().json()

    @app.post("/api/songs/{song_id}/shared/{entry_id}")
    def use_shared(song_id: str, entry_id: int):
        entry = httpx.get(f"{server()}/lyrics/{entry_id}", timeout=20).raise_for_status().json()
        if entry["lines"]:
            lines = ly.from_json(entry["lines"])
        else:
            _, mine = current(song_id)
            lines = ly.apply_timing([[w.text for w in ln.words] for ln in mine], entry["timing"])
            if lines is None:
                raise HTTPException(409, "These shared timings are for a different number of words than your lyrics.")
        library.get(song_id)
        return library.save_lyrics(song_id, lines, entry["language"], "shared") | {"shared_id": entry_id}

    @app.post("/api/songs/{song_id}/share")
    def share(song_id: str, body: ShareIn):
        song = library.get(song_id)
        data, lines = current(song_id)
        words_allowed = body.rights != "unsure"
        payload = {
            **{k: song[k] for k in ("title", "artist", "duration")},
            "language": data["language"],
            "rights": body.rights,
            "proof": body.proof,
            "lines": ly.to_json(lines) if words_allowed else None,
            "timing": None if words_allowed else ly.timing_only(lines),
        }
        response = httpx.post(f"{server()}/lyrics", json=payload, timeout=20)
        if response.status_code == 422:
            raise HTTPException(422, "The server did not accept this. Add a link that shows the open licence.")
        return response.raise_for_status().json()

    @app.get("/api/songs/{song_id}/fit")
    def fit(song_id: str):
        song, voice = library.get(song_id), settings()
        analysis = song["analysis"]
        if not analysis or analysis["low"] is None or voice["voice_low"] is None or voice["voice_high"] is None:
            return {"semitones": None}
        return {
            "semitones": music.shift_for_voice(
                (analysis["low"], analysis["high"]), (voice["voice_low"], voice["voice_high"])
            )
        }

    @app.get("/api/match")
    def match(lead: str, other: str):
        a, b = library.get(lead)["analysis"], library.get(other)["analysis"]
        if not a or not b or not a["bpm"] or not b["bpm"]:
            raise HTTPException(409, "Make the karaoke version of both songs first.")
        return music.match_track(a, b)

    @app.post("/api/export")
    def export(body: ExportIn):
        parts = []
        for track in body.tracks:
            split = library.audio(track.id, "backing").exists()
            backing = library.audio(track.id, "backing" if split else "original")
            vocals = library.audio(track.id, "vocals") if split else None
            parts.append(render.render_track(track, vocals, backing))
        return save_file(render.mix(parts), body.title, body.format)

    def save_file(audio, title: str, kind: str) -> FileResponse:
        target = export_path(title, kind)
        render.encode(audio, target, title)
        return FileResponse(target, filename=target.name)

    def export_path(title: str, kind: str) -> Path:
        name = re.sub(r"[^\w -]", "", title).strip() or "Song Toolbox"
        folder = library.root / "exports"
        folder.mkdir(exist_ok=True)
        return folder / f"{name}.{kind}"

    def save_video(audio, song: dict, singer: str, start: float, rate: float, body: VideoIn) -> FileResponse:
        data, lines = current(song["id"])
        spelled = latin.spell(lines, data["language"]) if body.latin else None
        lines, spelled = video.fit(lines, spelled and spelled["lines"], start, rate, audio.shape[1] / render.RATE)
        licence = song["source"].get("licence", "")
        card = video.Card(song["title"], song["artist"], singer, licence and f"{song['title']} by {song['artist']}, {licence}, changed")
        title = f"{song['title']} sung by {singer}" if singer else f"{song['title']} karaoke"
        with tempfile.TemporaryDirectory() as tmp:
            made = video.make(audio, lines, spelled, card, library.cover(song["id"]), body.shape, Path(tmp))
            target = export_path(title, "mp4")
            shutil.move(made, target)
        return FileResponse(target, filename=target.name)

    @app.post("/api/songs/{song_id}/video")
    def song_video(song_id: str, body: SongVideoIn):
        song = library.get(song_id)
        current(song_id)
        track = render.Track(id=song_id, semitones=body.semitones, rate=body.rate, vocals=body.vocals, reverb=body.reverb, echo=body.echo)
        sound = render.render_track(track, library.audio(song_id, "vocals"), library.audio(song_id, "backing"))
        return save_video(render.mix([sound]), song, "", 0, body.rate, body)

    @app.post("/api/recordings/{take_id}/video")
    def recording_video(take_id: str, body: VideoIn):
        take = recordings.get(take_id)
        try:
            song = library.get(take["song_id"] or "")
        except KeyError:
            raise HTTPException(409, "The song was removed, so there are no words to show.")
        return save_video(recordings.mixdown(take_id), song, take["singer"], take["start"], take["rate"], body)

    @app.get("/api/models")
    def models():
        files = (p for p in (library.root / "models").rglob("*") if p.is_file() and not p.is_symlink())
        return {"done": sum(p.stat().st_size for p in files), "total": MODEL_BYTES}

    @app.get("/api/queue")
    def queue():
        return singers.all()

    @app.post("/api/queue", status_code=201)
    def join_queue(body: QueueIn):
        try:
            singers.add(body, body.singer)
        except ValueError as error:
            raise HTTPException(409, str(error))
        return singers.all()

    @app.post("/api/queue/{entry_id}/move")
    def move_in_queue(entry_id: str, body: MoveIn):
        singers.move(entry_id, body.step)
        return singers.all()

    @app.delete("/api/queue/{entry_id}")
    def leave_queue(entry_id: str):
        singers.remove(entry_id)
        return singers.all()

    @app.get("/api/playlists")
    def list_playlists():
        return playlists.all()

    @app.post("/api/playlists", status_code=201)
    def create_playlist(body: PlaylistIn):
        return playlists.create(body.name)

    @app.post("/api/playlists/read")
    def read_lists(file: UploadFile | None = None, text: str = Form("", max_length=1_000_000)):
        """Shows what is in a list from another app, before anything is kept."""
        try:
            if file:
                data = file.file.read(songlists.MOST_BYTES + 1)
                if len(data) > songlists.MOST_BYTES:
                    raise songlists.BadList("That file is too large to be a list of songs.")
                found = songlists.read_file(file.filename or "Playlist.txt", data)
            else:
                found = songlists.read_text(text)
        except songlists.BadList as error:
            raise HTTPException(422, str(error))
        shelf = songlists.Shelf(library.all())
        return [item | {"here": sum(shelf.find(**song) is not None for song in item["songs"])} for item in found]

    @app.post("/api/playlists/bring", status_code=201)
    def bring_lists(body: BringIn):
        added = playlists.bring([item.model_dump() for item in body.lists])
        return {"added": added, "playlists": playlists.all()}

    @app.put("/api/playlists/{playlist_id}/wanted/{wanted_id}")
    def link_wanted(playlist_id: str, wanted_id: str, body: LinkIn):
        try:
            playlists.link_wanted(playlist_id, wanted_id, body.link)
        except links.BadLink as error:
            raise HTTPException(422, str(error))
        return playlists.all()

    @app.put("/api/playlists/{playlist_id}/wanted/{wanted_id}/sold-as", status_code=204)
    def wanted_sold_as(playlist_id: str, wanted_id: str, body: NamedSong):
        playlists.sold_as(playlist_id, wanted_id, body.title, body.artist)

    @app.delete("/api/playlists/{playlist_id}/wanted/{wanted_id}")
    def drop_wanted(playlist_id: str, wanted_id: str):
        playlists.drop_wanted(playlist_id, wanted_id)
        return playlists.all()

    @app.patch("/api/playlists/{playlist_id}")
    def rename_playlist(playlist_id: str, body: PlaylistIn):
        playlists.rename(playlist_id, body.name)
        return playlists.all()

    @app.delete("/api/playlists/{playlist_id}")
    def remove_playlist(playlist_id: str):
        playlists.remove(playlist_id)
        return playlists.all()

    @app.put("/api/playlists/{playlist_id}/songs/{song_id}")
    def add_to_playlist(playlist_id: str, song_id: str):
        playlists.add(playlist_id, song_id)
        return playlists.all()

    @app.delete("/api/playlists/{playlist_id}/songs/{song_id}")
    def take_out_of_playlist(playlist_id: str, song_id: str):
        playlists.take_out(playlist_id, song_id)
        return playlists.all()

    @app.get("/api/party")
    def party_state():
        return party.state()

    @app.post("/api/party")
    def open_party():
        try:
            return party.start()
        except OSError as error:
            raise HTTPException(409, str(error))

    @app.delete("/api/party")
    def close_party():
        return party.stop()

    @app.get("/api/recordings")
    def list_recordings():
        return recordings.all()

    @app.post("/api/recordings", status_code=201)
    def add_recording(file: UploadFile, details: str = Form()):
        with tempfile.TemporaryDirectory() as tmp:
            try:
                return recordings.add(keep_upload(file, Path(tmp) / "voice.wav"), TakeIn.model_validate_json(details))
            except ValidationError:
                raise HTTPException(422, "The recording details were not complete.")
            except ValueError as error:
                raise HTTPException(422, str(error))

    @app.get("/api/recordings/{take_id}/voice")
    def recording_voice(take_id: str):
        return FileResponse(recordings.folder(take_id) / "voice.wav")

    @app.put("/api/recordings/{take_id}/levels")
    def recording_levels(take_id: str, body: Levels):
        return recordings.set_levels(take_id, body)

    @app.delete("/api/recordings/{take_id}", status_code=204)
    def remove_recording(take_id: str):
        recordings.remove(take_id)

    @app.post("/api/recordings/{take_id}/export")
    def export_recording(take_id: str, body: FormatIn):
        take = recordings.get(take_id)
        title = f"{take['title']} sung by {take['singer']}" if take["singer"] else f"{take['title']} {'voice' if take.get('video') else 'karaoke'}"
        return save_file(recordings.mixdown(take_id), title, body.format)

    if WEB.is_dir():
        app.mount("/", StaticFiles(directory=WEB, html=True))
    return app


def stop_with_parent() -> None:
    """The desktop app holds our input open. When it quits or crashes, that closes and so do we."""
    if sys.platform == "win32":
        # There, a thread waiting for input freezes every library that looks at the input while it loads.
        psutil.Process(os.getppid()).wait()
    else:
        sys.stdin.buffer.read()
    os._exit(0)


def main() -> None:
    import uvicorn

    if os.environ.get("SONG_TOOLBOX_CHILD"):
        threading.Thread(target=stop_with_parent, daemon=True).start()

    logging.basicConfig(level=logging.INFO)
    # It logs whole addresses, and some hold keys to the user's files or server.
    logging.getLogger("httpx").setLevel(logging.WARNING)
    library = Library(Path(os.environ.get("SONG_TOOLBOX_HOME", "~/Song Toolbox")).expanduser())
    engine = Engine(library)
    engine.start()
    if not os.environ.get("SONG_TOOLBOX_NO_BROWSER"):
        threading.Timer(1.5, webbrowser.open, [f"http://127.0.0.1:{PORT}"]).start()
    uvicorn.run(create_app(library, engine, watch=True), host="127.0.0.1", port=PORT, log_level="warning")
