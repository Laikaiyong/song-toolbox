"""A karaoke video: the words light up over the song's cover, blurred. Drawn by FFmpeg."""

import re
import subprocess
from dataclasses import dataclass
from pathlib import Path
from typing import Literal

import numpy as np

from .latin import ANY, UNSPACED
from .lyrics import Line, Word
from .render import RATE

Shape = Literal["wide", "tall"]
SIZES: dict[Shape, tuple[int, int]] = {"wide": (1920, 1080), "tall": (1080, 1920)}
# Seconds a line shows before it is sung, and how long a break may be before the screen clears.
READ_AHEAD = 3.0
LONG_BREAK = 4.5
CREDIT_SECONDS = 5
# ASS colours are blue, green, red.
SUNG, WAITING, QUIET = "&H00526DFF", "&H00FFFFFF", "&H00B4B4B4"


@dataclass
class Card:
    title: str
    artist: str
    singer: str = ""
    licence: str = ""


@dataclass
class Shown:
    line: int
    begin: float
    end: float


def schedule(lines: list[Line], length: float) -> list[Shown]:
    """When each line is on screen. Lines follow each other directly, unless there is a long break."""
    shown: list[Shown] = []
    for i, line in enumerate(lines):
        start, end = line.words[0].start, line.words[-1].end
        following = lines[i + 1].words[0].start if i + 1 < len(lines) else None
        close = shown and lines[i - 1].words[-1].end + LONG_BREAK > start
        begin = shown[-1].end if close else max(start - READ_AHEAD, 0)
        if following is not None and following - end < LONG_BREAK:
            until = max(following - 0.35, min(end, following), begin + 0.05)
        else:
            until = end + 1
        shown.append(Shown(i, begin, min(until, length)))
    return [s for s in shown if s.end - s.begin >= 0.05]


def _clock(seconds: float) -> str:
    hundredths = round(max(seconds, 0) * 100)
    return f"{hundredths // 360000}:{hundredths // 6000 % 60:02d}:{hundredths // 100 % 60:02d}.{hundredths % 100:02d}"


def _plain(text: str) -> str:
    """Braces and backslashes are commands in this format."""
    return re.sub(r"\s+", " ", text.replace("\\", "⧵").replace("{", "(").replace("}", ")"))


def _wide(text: str) -> float:
    return sum(1.0 if ANY.match(c) or "\uff00" <= c <= "\uffef" else 0.52 for c in text)


def _gap(word: Word, following: Word | None) -> str:
    return "" if following is None or UNSPACED.match(word.text[-1:]) and UNSPACED.match(following.text) else " "


def _rows(words: list[Word], room: float, spaced: bool = False) -> list[list[tuple[Word, str]]]:
    """Breaks a line in rows of about the same length. FFmpeg cannot break Chinese by itself."""
    pairs = [(w, " " if spaced and i + 1 < len(words) else _gap(w, words[i + 1] if i + 1 < len(words) else None)) for i, w in enumerate(words)]
    total = sum(_wide(w.text + gap) for w, gap in pairs)
    count = max(int(np.ceil(total / room)), 1)
    rows: list[list[tuple[Word, str]]] = [[]]
    used = 0.0
    for pair in pairs:
        size = _wide(pair[0].text + pair[1])
        if rows[-1] and len(rows) < count and used + size / 2 > total / count * len(rows):
            rows.append([])
        rows[-1].append(pair)
        used += size
    return rows


def _swept(words: list[Word], begin: float, room: float, spaced: bool = False) -> str:
    at, rows = begin, []
    for row in _rows(words, room, spaced):
        text = ""
        for word, gap in row:
            start, end = max(word.start, at), max(word.end, at)
            text += f"{{\\k{round(start * 100) - round(at * 100)}}}{{\\kf{round(end * 100) - round(start * 100)}}}{_plain(word.text)}{gap}"
            at = end
        rows.append(text.rstrip())
    return "\\N".join(rows)


def _still(words: list[Word], room: float) -> str:
    return "\\N".join("".join(_plain(w.text) + gap for w, gap in row).rstrip() for row in _rows(words, room))


def words_file(lines: list[Line], latin: list[list[Word]] | None, card: Card, shape: Shape, length: float) -> str:
    width, height = SIZES[shape]
    size = 92 if shape == "wide" else 88
    margin = 120 if shape == "wide" else 70
    room = (width - 2 * margin) / size

    def style(name: str, size: int, colour: str, align: int, bold: int = -1) -> str:
        return f"Style: {name},Arial,{size},{colour},{WAITING},&H64000000,&H64000000,{bold},0,0,0,100,100,0,0,1,0,2,{align},{margin},{margin},0,1"

    def event(begin: float, end: float, name: str, text: str, y: float, layer: int = 0) -> str:
        return f"Dialogue: {layer},{_clock(begin)},{_clock(end)},{name},,0,0,0,,{{\\pos({width // 2},{round(y)})}}{text}"

    sheet = [
        "[Script Info]", "ScriptType: v4.00+", f"PlayResX: {width}", f"PlayResY: {height}", "WrapStyle: 2", "ScaledBorderAndShadow: yes", "",
        "[V4+ Styles]",
        "Format: Name,Fontname,Fontsize,PrimaryColour,SecondaryColour,OutlineColour,BackColour,Bold,Italic,Underline,StrikeOut,ScaleX,ScaleY,Spacing,Angle,BorderStyle,Outline,Shadow,Alignment,MarginL,MarginR,MarginV,Encoding",
        style("Now", size, SUNG, 2), style("Latin", round(size * 0.5), SUNG, 8), style("Next", round(size * 0.6), QUIET, 8, 0),
        style("Title", round(size * 0.52), WAITING, 8), style("Small", round(size * 0.36), QUIET, 8, 0), style("Foot", round(size * 0.34), QUIET, 2, 0), "",
        "[Events]", "Format: Layer,Start,End,Style,Name,MarginL,MarginR,MarginV,Effect,Text",
    ]
    top = height * (0.06 if shape == "wide" else 0.1)
    sheet.append(event(0, length, "Title", _plain(card.title), top))
    by = ", ".join(filter(None, [card.artist if card.artist != "Unknown artist" else "", card.singer and f"sung by {card.singer}"]))
    sheet.append(event(0, length, "Small", _plain(by), top + size * 0.68))
    foot = height * (0.96 if shape == "wide" else 0.9)
    if card.licence:
        sheet.append(event(0, length, "Foot", _plain(card.licence), foot))
    sheet.append(event(0, min(CREDIT_SECONDS, length), "Foot", "Made with Song Toolbox", foot - (size * 0.5 if card.licence else 0)))

    middle = height * 0.56
    for shown in schedule(lines, length):
        line = lines[shown.line]
        sheet.append(event(shown.begin, shown.end, "Now", _swept(line.words, shown.begin, room), middle, 1))
        below = middle + size * 0.16
        if latin and latin[shown.line]:
            small = room / 0.5
            sheet.append(event(shown.begin, shown.end, "Latin", _swept(latin[shown.line], shown.begin, small, spaced=True), below, 1))
            below += size * 0.58 * len(_rows(latin[shown.line], small, True))
        if shown.line + 1 < len(lines) and lines[shown.line + 1].words[0].start - line.words[-1].end < LONG_BREAK:
            sheet.append(event(shown.begin, shown.end, "Next", _still(lines[shown.line + 1].words, room / 0.6), below + size * 0.35))
    return "\n".join(sheet) + "\n"


def moved(words: list[Word], start: float, rate: float) -> list[Word]:
    """From the song's own clock to the video's."""
    return [Word(w.text, (w.start - start) / rate, (w.end - start) / rate) for w in words]


def fit(lines: list[Line], latin: list[list[Word]] | None, start: float, rate: float, length: float) -> tuple[list[Line], list[list[Word]] | None]:
    """The lines sung while the video runs."""
    kept = [i for i, line in enumerate(lines) if line.words and line.words[-1].end > start and (line.words[0].start - start) / rate < length]
    return [Line(moved(lines[i].words, start, rate)) for i in kept], latin and [moved(latin[i], start, rate) for i in kept]


def make(audio: np.ndarray, lines: list[Line], latin: list[list[Word]] | None, card: Card, cover: bytes | None, shape: Shape, folder: Path) -> Path:
    width, height = SIZES[shape]
    length = audio.shape[1] / RATE
    (folder / "words.ass").write_text(words_file(lines, latin, card, shape, length), encoding="utf-8")
    plain = ["-f", "lavfi", "-i", f"color=c=0x141414:s={width}x{height}:r=30"]
    still, hold = plain, ""
    if cover:
        (folder / "cover").write_bytes(cover)
        look = f"scale={width // 8}:{height // 8}:force_original_aspect_ratio=increase,crop={width // 8}:{height // 8},gblur=sigma=12,hue=s=0.55,colorchannelmixer=rr=0.38:gg=0.38:bb=0.38,scale={width}:{height}:flags=bicubic"
        drawn = subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", "cover", "-vf", look, "-frames:v", "1", "back.png"], cwd=folder, capture_output=True)
        # A damaged cover is no reason to refuse the video.
        if not drawn.returncode:
            still, hold = ["-framerate", "30", "-i", "back.png"], "format=yuv420p,loop=-1:1:0,"
    subprocess.run(
        ["ffmpeg", "-v", "error", "-y", *still, "-f", "f32le", "-ac", "2", "-ar", str(RATE), "-i", "-"]
        # Run inside the folder, because a Windows path cannot be written in a filter.
        + ["-vf", f"{hold}ass=words.ass,format=yuv420p", "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-c:a", "aac", "-b:a", "256k"]
        + ["-t", f"{length:.3f}", "-movflags", "+faststart", "-metadata", f"title={card.title}", "video.mp4"],
        cwd=folder, input=audio.T.astype(np.float32).tobytes(), check=True,
    )
    return folder / "video.mp4"
