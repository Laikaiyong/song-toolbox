"""Lyrics in Latin letters."""

import pytest
from song_toolbox import latin
from song_toolbox.lyrics import Line, Word, split_words


def line(text, at=0.0):
    return Line([Word(w, at + i, at + i + 1) for i, w in enumerate(split_words(text))])


def spelled(text, language=""):
    found = latin.spell([line(text)], language)
    return found["kind"], " ".join(w.text for w in found["lines"][0])


@pytest.mark.parametrize("text, language, kind, sounds", [
    ("故事的小黄花，从出生", "zh", "pinyin", "gù shì de xiǎo huáng huā cóng chū shēng"),
    ("我的音乐 oh yeah 快乐", "zh", "pinyin", "wǒ de yīn yuè oh yeah kuài lè"),
    ("海闊天空", "yue", "jyutping", "hoi fut tin hung"),
    ("私は君を見つめていた", "ja", "romaji", "watashi wa kimi o mitsumeteita"),
    ("東京で一人チェック", "ja", "romaji", "tōkyō de hitori chekku"),
    ("そっと love 愛してる", "ja", "romaji", "sotto love aishiteru"),
    ("사랑해요 한국어", "ko", "korean", "saranghaeyo hangugeo"),
    ("감사합니다 좋아 baby", "ko", "korean", "gamsahamnida joa baby"),
])
def test_lyrics_are_spelled_as_they_sound(text, language, kind, sounds):
    assert spelled(text, language) == (kind, sounds)


def test_lyrics_that_need_no_help_get_none():
    assert latin.spell([line("just some words, déjà vu")], "en") is None
    assert latin.spell([], "zh") is None


def test_every_sound_keeps_the_time_of_its_sign():
    words = latin.spell([line("君の名前", at=10)], "ja")["lines"][0]
    assert [(w.text, w.start, w.end) for w in words] == [("kimi", 10, 11), ("no", 11, 12), ("namae", 12, 14)]


def test_the_kind_is_the_same_for_the_whole_song():
    found = latin.spell([line("君の名前"), line("永遠")], "ja")
    assert found["kind"] == "romaji" and found["lines"][1][0].text == "eien"
