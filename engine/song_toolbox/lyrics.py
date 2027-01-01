"""Lyrics as timed words. Pure functions, no audio or files."""

import re
from dataclasses import asdict, dataclass, field
from difflib import SequenceMatcher

MARKER = re.compile(
    r"^\W*(pre-?chorus|chorus|verse|bridge|intro|outro|hook|refrain|interlude|instrumental|solo)"
    r"(\s*\d+)?(\s*[x×]\s*\d+)?\W*$",
    re.I,
)
LRC_TIME = re.compile(r"\[(\d+):(\d+(?:\.\d+)?)\]")
# Shorter unmatched runs are usually ad-libs or misheard words, not a chorus the sheet left out.
MIN_HEARD_RUN = 4
# Seconds of silence that no singer leaves inside one line.
LONGEST_PAUSE = 5
SHORTEST_WORD = 0.05


@dataclass
class Word:
    text: str
    start: float
    end: float


@dataclass
class Line:
    words: list[Word] = field(default_factory=list)
    # Sung in the recording but missing from the lyrics the user supplied.
    heard: bool = False

    @property
    def text(self) -> str:
        text = ""
        for word in self.words:
            close = text and _is_cjk(word.text[0]) and any(map(_is_cjk, text.rsplit(" ", 1)[-1]))
            text += word.text if close or not text else f" {word.text}"
        return text


def to_json(lines: list[Line]) -> list[dict]:
    return [asdict(line) for line in lines]


def from_json(data: list[dict]) -> list[Line]:
    return [Line([Word(**w) for w in d["words"]], d.get("heard", False)) for d in data]


def _key(word: str) -> str:
    return re.sub(r"[^\w]", "", word.lower())


def _is_cjk(ch: str) -> bool:
    return "\u3040" <= ch <= "\u30ff" or "\u3400" <= ch <= "\u9fff"


def split_words(text: str) -> list[str]:
    """Split on spaces, and split Chinese and Japanese per character."""
    words: list[str] = []
    for chunk in text.split():
        run = ""
        for ch in chunk:
            if _is_cjk(ch):
                if run:
                    words.append(run)
                words.append(ch)
                run = ""
            else:
                run += ch
        if run:
            if words and not _key(run):
                words[-1] += run
            else:
                words.append(run)
    return words


def break_at_pauses(words: list[Word]) -> list[Line]:
    """Whisper sometimes puts the words before and after a solo in one line."""
    lines: list[Line] = []
    for word in words:
        if not lines or word.start - lines[-1].words[-1].end > LONGEST_PAUSE:
            lines.append(Line())
        lines[-1].words.append(word)
    return lines


def start_with_voice(words: list[Word], loud: list[bool], step: float) -> list[Word]:
    """Whisper starts a word up to 0.7 s early when silence comes before it. `loud` has one value every `step` seconds."""
    settled = []
    for word in words:
        first, last = int(word.start / step), int((word.end - SHORTEST_WORD) / step)
        start = word.start
        if not any(loud[max(first - 3, 0) : first + 4]):
            start = next((i * step for i in range(first, min(last, len(loud))) if loud[i]), start)
        settled.append(Word(word.text, start, word.end))
    return settled


def parse_sheet(text: str) -> list[list[str]]:
    lines = (LRC_TIME.sub("", raw).strip() for raw in text.splitlines())
    return [split_words(line) for line in lines if line and not MARKER.match(line)]


def spread(texts: list[str], start: float, end: float) -> list[Word]:
    step = max(end - start, 0.05 * len(texts)) / len(texts)
    return [Word(t, start + i * step, start + (i + 1) * step) for i, t in enumerate(texts)]


def time_sheet(sheet: list[list[str]], heard: list[Line]) -> list[Line]:
    """Put the user's words on the timings of the words that were heard.

    Runs that were sung but are not on the sheet are kept as `heard` lines, because
    lyric sheets often write "Chorus" instead of repeating the words.
    """
    said = [w for line in heard for w in line.words]
    line_of = [i for i, line in enumerate(heard) for _ in line.words]
    flat = [(n, w) for n, line in enumerate(sheet) for w in line]
    if not said or not flat:
        return []

    matcher = SequenceMatcher(
        None, [_key(w) for _, w in flat], [_key(w.text) for w in said], autojunk=False
    )
    timed: list[Word | None] = [None] * len(flat)
    extra: list[int] = []
    for op, a, b, x, y in matcher.get_opcodes():
        if op == "equal":
            for i in range(b - a):
                timed[a + i] = Word(flat[a + i][1], said[x + i].start, said[x + i].end)
        elif op == "insert":
            extra += range(x, y) if y - x >= MIN_HEARD_RUN else []
        else:
            before = said[x - 1].end if x else max(said[0].start - 1, 0)
            after = said[y].start if y < len(said) else said[-1].end + 1
            count = b - a
            if y - x >= count + MIN_HEARD_RUN:
                # The sheet's words sit at one end of a longer sung run. Keep the rest.
                extra += range(x + count, y)
                y = x + count
            start, end = (said[x].start, said[y - 1].end) if y > x else (before, after)
            timed[a:b] = spread([w for _, w in flat[a:b]], start, end)

    lines = [Line() for _ in sheet]
    for (n, _), word in zip(flat, timed):
        lines[n].words.append(word)
    groups: dict[tuple[int, int], Line] = {}
    run = 0
    for i, index in enumerate(extra):
        if i and extra[i - 1] != index - 1:
            run += 1
        groups.setdefault((run, line_of[index]), Line(heard=True)).words.append(said[index])
    return sorted([ln for ln in [*lines, *groups.values()] if ln.words], key=lambda ln: ln.words[0].start)


def parse_lrc(text: str) -> list[Line]:
    """Read line-timed LRC. Words are spread evenly inside each line."""
    rows: list[tuple[float, str]] = []
    for raw in text.splitlines():
        stamps = LRC_TIME.findall(raw)
        body = re.sub(r"<[^>]*>", "", LRC_TIME.sub("", raw)).strip()
        rows += [(int(m) * 60 + float(s), body) for m, s in stamps]
    rows.sort()
    lines = []
    for i, (start, body) in enumerate(rows):
        words = split_words(body)
        if words:
            following = rows[i + 1][0] if i + 1 < len(rows) else start + 5
            lines.append(Line(spread(words, start, min(following, start + 0.6 * len(words) + 1))))
    return lines


def to_lrc(lines: list[Line]) -> str:
    def stamp(seconds: float) -> str:
        hundredths = round(seconds * 100)
        return f"{hundredths // 6000:02d}:{hundredths % 6000 // 100:02d}.{hundredths % 100:02d}"

    return "\n".join(f"[{stamp(ln.words[0].start)}]{ln.text}" for ln in lines if ln.words) + "\n"


def edit_line(line: Line, text: str) -> Line:
    """Replace a line's words and keep the timing of every word that did not change."""
    words = split_words(text)
    if not words:
        return Line()
    fixed = time_sheet([words], [line]) if line.words else []
    kept = [w for ln in fixed if not ln.heard for w in ln.words]
    return Line(kept)


def timing_only(lines: list[Line]) -> list[list[list[float]]]:
    return [[[round(w.start, 2), round(w.end, 2)] for w in ln.words] for ln in lines]


def apply_timing(sheet: list[list[str]], timing: list[list[list[float]]]) -> list[Line] | None:
    """Join a user's own words to shared timings. None when the word counts differ."""
    spans = [span for line in timing for span in line]
    if len(spans) != sum(len(line) for line in sheet):
        return None
    times = iter(spans)
    return [Line([Word(w, *next(times)) for w in line]) for line in sheet]
