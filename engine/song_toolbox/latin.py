"""Chinese, Japanese and Korean lyrics written in Latin letters, with the timing of the original words."""

import functools
import re

from .lyrics import Line, Word

HAN = re.compile(r"[\u3400-\u9fff\u3005]")
KANA = re.compile(r"[\u3040-\u30ff]")
HANGUL = re.compile(r"[\uac00-\ud7a3]")
UNSPACED = re.compile(f"{HAN.pattern}|{KANA.pattern}")
ANY = re.compile(f"{HAN.pattern}|{KANA.pattern}|{HANGUL.pattern}")

KANA_ROWS = {
    "": "アイウエオ", "k": "カキクケコ", "s": "サシスセソ", "t": "タチツテト", "n": "ナニヌネノ", "h": "ハヒフヘホ", "m": "マミムメモ",
    "r": "ラリルレロ", "g": "ガギグゲゴ", "z": "ザジズゼゾ", "d": "ダヂヅデド", "b": "バビブベボ", "p": "パピプペポ",
}
ROMAJI = {kana: row + vowel for row, kanas in KANA_ROWS.items() for kana, vowel in zip(kanas, "aiueo")} | {
    "シ": "shi", "チ": "chi", "ツ": "tsu", "フ": "fu", "ジ": "ji", "ヂ": "ji", "ヅ": "zu", "ヴ": "vu", "ヤ": "ya", "ユ": "yu", "ヨ": "yo",
    "ワ": "wa", "ヲ": "o", "ン": "n",
}
SMALL = {"ァ": "a", "ィ": "i", "ゥ": "u", "ェ": "e", "ォ": "o", "ャ": "ya", "ュ": "yu", "ョ": "yo"}
MACRON = str.maketrans("aiueo", "āīūēō")
# The dictionary reads these numbers of people one sign at a time.
PEOPLE = {"一人": "hitori", "二人": "futari"}

INITIAL = "g kk n d tt r m b pp s ss  j jj ch k t p h".split(" ")
VOWEL = "a ae ya yae eo e yeo ye o wa wae oe yo u wo we wi yu eu ui i".split()
# How a final consonant sounds at the end of a word, and what moves on when a vowel follows.
FINAL = ["", *"k k k n n n t l k m l l l p l m p p t t ng t t k t p t".split()]
MOVES = [
    ("", ""), ("", "g"), ("", "kk"), ("k", "s"), ("", "n"), ("n", "j"), ("", "n"), ("", "d"), ("", "r"), ("l", "g"), ("l", "m"), ("l", "b"),
    ("l", "s"), ("l", "t"), ("l", "p"), ("", "r"), ("", "m"), ("", "b"), ("p", "s"), ("", "s"), ("", "ss"), ("ng", ""), ("", "j"), ("", "ch"),
    ("", "k"), ("", "t"), ("", "p"), ("", ""),
]


def romaji(kana: str) -> str:
    out, double = "", False
    for sign in kana:
        if sign == "ッ":
            double = True
            continue
        if sign == "ー":
            out = out[:-1] + out[-1:].translate(MACRON)
            continue
        if sign in SMALL:
            sound = SMALL[sign]
            if len(out) > 1 and out[-1] in "iueo":
                out = out[:-1]
                # "shi" and "ya" make "sha", but "ki" and "ya" make "kya".
                sound = sound.removeprefix("y") if out.endswith(("sh", "ch", "j")) else sound
            out += sound
            continue
        sound = ROMAJI.get(sign, "")
        if double and sound:
            sound = ("t" if sound.startswith("ch") else sound[0]) + sound
            double = False
        out += sound
    return out


@functools.cache
def _tagger():
    import fugashi
    import ipadic

    return fugashi.GenericTagger(ipadic.MECAB_ARGS)


def _japanese(text: str) -> list[tuple[int, int, str]]:
    found: list[tuple[int, int, str]] = []
    at, kind = 0, ""
    for token in _tagger()(text):
        start = text.index(token.surface, at)
        at = start + len(token.surface)
        feature = token.feature
        if not ANY.search(token.surface):
            continue
        kana = feature[8] if len(feature) > 8 else "".join(chr(ord(c) + 0x60) if "ぁ" <= c <= "ん" else c for c in token.surface)
        reading = romaji(kana) or token.surface
        before = found[-1] if found else None
        if before and text[before[0] : at] in PEOPLE:
            found[-1] = (before[0], at, PEOPLE[text[before[0] : at]])
        # Endings belong to their verb: "mitsumeteita", not "mitsume te i ta".
        elif before and before[1] == start and kind in ("動詞", "形容詞", "助動詞") and (
            feature[0] == "助動詞" or feature[1] in ("接続助詞", "非自立", "接尾") and feature[0] != "名詞"
        ):
            found[-1] = (before[0], at, before[2] + reading)
            continue
        else:
            found.append((start, at, reading))
        kind = feature[0]
    return found


def _pinyin(text: str) -> list[tuple[int, int, str]]:
    from pypinyin import Style, lazy_pinyin

    readings = lazy_pinyin(text, style=Style.TONE, errors=list)
    return [(i, i + 1, r) for i, r in enumerate(readings) if HAN.match(text[i])] if len(readings) == len(text) else []


def _jyutping(text: str) -> list[tuple[int, int, str]]:
    import ToJyutping

    return [(i, i + 1, sound.rstrip("123456")) for i, (_, sound) in enumerate(ToJyutping.get_jyutping_list(text)) if sound]


def korean(word: str) -> str:
    """Revised Romanisation, with a final consonant carried over to a vowel that follows it."""
    out, carried = "", ""
    signs = [divmod(ord(c) - 0xAC00, 28) if HANGUL.match(c) else c for c in word]
    for i, sign in enumerate(signs):
        if isinstance(sign, str):
            out += sign
            continue
        (first, vowel), final = divmod(sign[0], 21), sign[1]
        out += (carried or INITIAL[first]) + VOWEL[vowel]
        carried = ""
        following = signs[i + 1] if i + 1 < len(signs) else None
        if isinstance(following, tuple) and following[0] // 21 == 11:
            stays, carried = MOVES[final]
            out += stays
        else:
            sound = FINAL[final]
            # A stop before "n" or "m" is sung through the nose: hamnida, not hapnida.
            if isinstance(following, tuple) and following[0] // 21 in (2, 6):
                sound = {"k": "ng", "t": "n", "p": "m"}.get(sound, sound)
            out += sound
    return out


def _korean(text: str) -> list[tuple[int, int, str]]:
    return [(m.start(), m.end(), korean(m[0])) for m in re.finditer(rf"{HANGUL.pattern}+", text)]


READERS = {"pinyin": _pinyin, "jyutping": _jyutping, "romaji": _japanese, "korean": _korean}


def kind_of(lines: list[Line], language: str) -> str | None:
    """The spelling these lyrics need, or None if they can be read already."""
    text = "".join(w.text for line in lines for w in line.words)
    signs = {"romaji": len(KANA.findall(text)), "korean": len(HANGUL.findall(text)), "han": len(HAN.findall(text))}
    if not any(signs.values()):
        return None
    if signs["korean"] > signs["romaji"] + signs["han"]:
        return "korean"
    # Japanese always has kana between its Chinese signs. Chinese never does.
    if signs["romaji"] * 10 > signs["han"]:
        return "romaji"
    return "jyutping" if language == "yue" else "pinyin"


def in_latin(line: Line, kind: str) -> list[Word]:
    text, owner = "", []
    for i, word in enumerate(line.words):
        if text and not (UNSPACED.match(word.text) and UNSPACED.match(text[-1])):
            text, owner = text + " ", [*owner, i - 1]
        text, owner = text + word.text, owner + [i] * len(word.text)
    spans = READERS[kind](text)
    words: list[Word] = []
    at = 0

    def keep(until: int) -> None:
        for m in re.finditer(r"\S+", text[at:until]):
            if re.search(r"\w", m[0]):
                words.append(_timed(line, owner[at + m.start()], owner[at + m.end() - 1], m[0]))

    for start, end, sound in spans:
        keep(start)
        words.append(_timed(line, owner[start], owner[end - 1], sound))
        at = end
    keep(len(text))
    return words


def _timed(line: Line, first: int, last: int, text: str) -> Word:
    return Word(text, line.words[first].start, line.words[last].end)


def spell(lines: list[Line], language: str) -> dict | None:
    kind = kind_of(lines, language)
    return kind and {"kind": kind, "lines": [in_latin(line, kind) for line in lines]}
