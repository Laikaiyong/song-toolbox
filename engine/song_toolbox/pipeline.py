"""Turn a song into karaoke: split the voice, hear the words, measure key and range."""

import logging
import os
import platform
import queue
import subprocess
import threading
from pathlib import Path

from . import lyrics as ly
from . import music
from .library import Library, write_json

log = logging.getLogger("song_toolbox")
# MIT-licensed weights. Demucs weights are research-only, so do not switch to them.
SEPARATOR = "vocals_mel_band_roformer.ckpt"
WHISPER = os.environ.get("SONG_TOOLBOX_WHISPER", "large-v3-turbo")
# Size of both downloads, for the progress shown on first use.
MODEL_BYTES = 2_534_803_303
BUSY = ("queued", "downloading", "splitting", "listening", "measuring")


# What Whisper can be told to listen for.
LANGUAGES = frozenset(
    "af am ar as az ba be bg bn bo br bs ca cs cy da de el en es et eu fa fi fo fr gl gu ha haw he hi hr ht hu hy id is it ja jw ka kk km kn ko "
    "la lb ln lo lt lv mg mi mk ml mn mr ms mt my ne nl nn no oc pa pl ps pt ro ru sa sd si sk sl sn so sq sr su sv sw ta te tg th tk tl tr tt "
    "uk ur uz vi yi yo zh yue".split()
)


class Engine:
    """Runs one song at a time, because each step can use the whole machine."""

    def __init__(self, library: Library):
        self.library = library
        self.jobs: queue.Queue[str] = queue.Queue()
        self._separator = None
        self._whisper = None
        for song in library.all():
            if song["status"] in BUSY:
                self.submit(song["id"])

    def start(self) -> None:
        threading.Thread(target=self._run, daemon=True).start()

    def submit(self, song_id: str, **changes) -> dict:
        song = self.library.update(song_id, status="queued", error=None, **changes)
        self.jobs.put(song_id)
        return song

    def _run(self) -> None:
        while True:
            song_id = self.jobs.get()
            try:
                self.process(song_id)
            except KeyError:
                log.info("Song %s was removed before it was processed", song_id)
            except Exception as error:
                log.exception("Could not process %s", song_id)
                try:
                    self.library.update(song_id, status="failed", error=str(error)[:300] or type(error).__name__)
                except KeyError:
                    pass

    def process(self, song_id: str) -> None:
        folder = self.library.folder(song_id)
        self._prepare(song_id)
        if not (folder / "backing.flac").exists():
            self.library.update(song_id, status="splitting")
            self._split(folder, self.library.audio(song_id, "original"))
        again = self.library.get(song_id).get("listen_again")
        if again or not (folder / "heard.json").exists():
            self.library.update(song_id, status="listening")
            language, lines = self._listen(folder / "vocals.flac", again["language"] if again else None)
            write_json(folder / "heard.json", {"language": language, "lines": ly.to_json(lines)})
            if again or self.library.lyrics(song_id) is None:
                self.library.save_lyrics(song_id, lines, language, "transcribed")
            if again:
                return self.library.update(song_id, status="ready", listen_again=None)
        self.library.update(song_id, status="measuring")
        analysis = music.analyse(str(folder / "backing.flac"), str(folder / "vocals.flac"))
        write_json(folder / "melody.json", music.melody(str(folder / "vocals.flac")))
        self.library.update(song_id, status="ready", analysis=analysis)

    def _prepare(self, song_id: str) -> None:
        if self._separator and self._whisper:
            return
        models = self.library.root / "models"
        missing = not (models / SEPARATOR).exists() or not any(models.glob("models--*/snapshots/*/model.bin"))
        if not missing:
            return
        self.library.update(song_id, status="downloading")
        try:
            self._separator = self._separator or self._load_separator()
            self._whisper = self._whisper or self._load_whisper()
        except Exception as error:
            raise RuntimeError(
                "The one-time download did not finish. Check your internet connection and free disk space, then try again."
            ) from error

    def _load_separator(self):
        from audio_separator.separator import Separator

        separator = Separator(
            output_dir=str(self.library.root),
            model_file_dir=str(self.library.root / "models"),
            output_format="FLAC",
            log_level=logging.WARNING,
        )
        separator.load_model(SEPARATOR)
        return separator

    def _split(self, folder: Path, original: Path) -> None:
        wav = folder / "input.wav"
        subprocess.run(
            ["ffmpeg", "-v", "error", "-y", "-i", str(original), "-ac", "2", "-ar", "44100", str(wav)], check=True
        )
        self._separator = self._separator or self._load_separator()
        self._separator.output_dir = self._separator.model_instance.output_dir = str(folder)
        self._separator.separate(str(wav), {"Vocals": "vocals", "Other": "backing.part", "other": "backing.part"})
        wav.unlink()
        # Written last under its final name, so a crash half way is retried from the start.
        (folder / "backing.part.flac").rename(folder / "backing.flac")

    def _load_whisper(self):
        from faster_whisper import WhisperModel

        options = {"cpu_threads": os.cpu_count() or 4, "download_root": str(self.library.root / "models")}
        if platform.system() == "Darwin" and platform.machine() == "arm64":
            try:
                # Ten times faster than the CPU on an M2 Max, but still marked experimental.
                return WhisperModel(WHISPER, device="mps", compute_type="default", **options)
            except (RuntimeError, ValueError):
                log.warning("Apple GPU not available for transcription, using the CPU")
                return WhisperModel(WHISPER, device="cpu", compute_type="int8", **options)
        return WhisperModel(WHISPER, compute_type="int8", **options)

    def _listen(self, vocals: Path, language: str | None = None) -> tuple[str, list[ly.Line]]:
        self._whisper = self._whisper or self._load_whisper()
        segments, info = self._whisper.transcribe(
            str(vocals), word_timestamps=True, vad_filter=True, condition_on_previous_text=False, language=language
        )
        lines = []
        loud = music.voice_heard(str(vocals))
        for segment in segments:
            words = [
                part
                for w in segment.words or []
                if (texts := ly.split_words(w.word))
                for part in ly.spread(texts, float(w.start), float(w.end))
            ]
            lines += ly.break_at_pauses(ly.start_with_voice(words, loud, music.VOICE_STEP))
        return info.language, lines
