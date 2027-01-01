from song_toolbox import lyrics as ly


def heard(*lines: str) -> list[ly.Line]:
    t, out = 0.0, []
    for text in lines:
        words = []
        for w in text.split():
            words.append(ly.Word(w, t, t + 0.4))
            t += 0.5
        out.append(ly.Line(words))
    return out


def test_corrected_word_takes_the_time_of_the_misheard_one():
    [line] = ly.time_sheet([["cherubs", "in", "our", "tender", "skins"]], heard("cherubs in a tender skins"))
    assert line.text == "cherubs in our tender skins"
    assert (line.words[2].start, line.words[2].end) == (1.0, 1.4)


def test_chorus_left_off_the_sheet_is_kept_from_the_recording():
    sheet = ly.parse_sheet("why fight it now\n[Chorus x2]\nyou felt so lovely")
    lines = ly.time_sheet(sheet, heard("why fight it now", "I never knew you were glue", "you felt so lovely"))
    assert [(ln.text, ln.heard) for ln in lines] == [
        ("why fight it now", False),
        ("I never knew you were glue", True),
        ("you felt so lovely", False),
    ]


def test_every_supplied_word_survives_in_order_with_rising_times():
    sheet = [["alpha", "beta"], ["gamma", "delta", "epsilon"]]
    lines = ly.time_sheet(sheet, heard("something else beta was epsilon"))
    words = [w for ln in lines if not ln.heard for w in ln.words]
    assert [w.text for w in words] == ["alpha", "beta", "gamma", "delta", "epsilon"]
    assert all(a.start <= b.start for a, b in zip(words, words[1:]))


def test_cjk_is_timed_per_character():
    assert ly.split_words("我爱你, baby") == ["我", "爱", "你,", "baby"]


def test_chinese_is_written_without_spaces_between_characters():
    line = ly.Line(ly.spread(ly.split_words("我爱你, baby 晴天"), 0, 5))
    assert line.text == "我爱你, baby 晴天"


def test_a_line_sung_around_a_solo_becomes_two():
    lines = ly.break_at_pauses([ly.Word("one", 1, 2), ly.Word("two", 2.5, 3), ly.Word("three", 30, 31)])
    assert [line.text for line in lines] == ["one two", "three"]
    assert ly.break_at_pauses([]) == []


def test_a_word_that_starts_in_silence_waits_for_the_voice():
    loud = [False] * 100 + [True] * 100
    early, sung, unheard = ly.start_with_voice([ly.Word("a", 0.5, 1.5), ly.Word("b", 1.5, 1.8), ly.Word("c", 0.1, 0.4)], loud, 0.01)
    assert (early.start, early.end) == (1.0, 1.5)
    assert (sung.start, unheard.start) == (1.5, 0.1)


def test_lrc_round_trip_keeps_words_and_line_times():
    text = "[00:59.99]first line\n[01:05.50]second line\n"
    assert ly.to_lrc(ly.parse_lrc(text)) == text


def test_editing_one_word_leaves_the_others_in_place():
    line = heard("I want to go home")[0]
    edited = ly.edit_line(line, "I wanna go home")
    assert edited.text == "I wanna go home"
    assert edited.words[-1] == line.words[-1]


def test_shared_timings_only_fit_the_same_number_of_words():
    lines = heard("one two", "three")
    timing = ly.timing_only(lines)
    assert "one" not in str(timing)
    assert ly.apply_timing([["uno"], ["dos", "tres"]], timing)[1].words[1].start == lines[1].words[0].start
    assert ly.apply_timing([["uno"]], timing) is None
