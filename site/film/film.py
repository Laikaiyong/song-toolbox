"""Makes the walkthrough video by driving the real app.

  uv run --project ../../engine --with playwright --with pillow python film.py <work folder> [scene ...]

The work folder needs `lib`, a library with Crazy Glue, Cherubs and Swansong. For the "karaoke" scene, Swansong must not
have a karaoke version yet.
Scenes named on the command line are filmed again; the others are reused.
"""

import json
import os
import pickle
import re
import subprocess
import sys
import textwrap
import time
import urllib.request
import zipfile
from pathlib import Path

import numpy as np
from playwright.sync_api import sync_playwright

import stage
from stage import FPS, OUT, RATE, TAP, Shot, read_audio, write_wav

HERE = Path(__file__).parent
WORK = Path(sys.argv[1]).resolve()
LIB = WORK / "lib"
PORT = 4898
URL = f"http://127.0.0.1:{PORT}/"
GLUE, CHERUBS, SWAN = "1c86333f05cbe488", "2730b3402bbe14a6", "321174573eea651b"

# Where each line of the narration sits in voice.mp3, and its caption.
LINES = {
    "intro": (0, 4.95, "This is Song Toolbox. You already have the songs. Here is what you can do on top of them."),
    "karaoke": (5.25, 13.85, "Pick a song, and choose Make karaoke. It separates the singer from the music, and writes down the words. That takes about a minute and a half, once per song."),
    "sing": (14.4, 17.0, "Now sing. The words light up in time."),
    "quiet": (17.0, 19.9, "Turn the original singer down, and the song is yours."),
    "key": (20.3, 22.85, "Too high? Change the key while it plays."),
    "range": (23.15, 26.95, "Tell it your lowest and highest notes, and it suggests a key for every song."),
    "loop": (27.15, 30.1, "Stuck on a line? Put it on repeat, and slow it down."),
    "fix": (30.45, 35.85, "The words are written by a computer, so a few come out wrong. Fix them by hand, or paste the real lyrics."),
    "record": (36.2, 37.55, "Press Record, and sing."),
    "takes": (37.6, 44.2, "Afterwards, balance your voice with the music, adjust the timing, and save it as an MP3, or one of four other formats."),
    "mix": (44.5, 49.05, "You can also mix up to three songs. Each one is matched to the key and the beat of the first."),
    "friends": (49.55, 58.5, "Having friends over? They scan a code, and pick songs on their own phones. Links from YouTube, Vimeo and SoundCloud can join the queue too."),
    "lists": (59.0, 65.25, "And your playlists from Spotify or Apple Music come across as lists of song names, ready to match with the files you own."),
    "end": (66.15, 75.2, "Song Toolbox is free and open source. No ads, no account, and nothing locked. Your songs and recordings stay on your Mac. Download it from the link below."),
}


def call(method, path, body=None):
    request = urllib.request.Request(URL + path, method=method, data=None if body is None else json.dumps(body).encode(), headers={"content-type": "application/json"})
    with urllib.request.urlopen(request) as reply:
        return json.loads(reply.read() or b"null")


def empty_queue():
    for entry in call("GET", "api/queue"):
        call("DELETE", f"api/queue/{entry['id']}")


def button(page, name, exact=True):
    return page.get_by_role("button", name=name, exact=exact)


def card(page, title):
    return page.locator("main li", has_text=title).first


def big(page):
    return page.get_by_role("region", name="Big player")


def on_stage(page, title, at, singer=1.0):
    page.goto(URL)
    button(card(page, title), "Sing").click()
    button(page, "Start singing").wait_for(timeout=60000)
    slide(big(page), "Original singer", singer)
    slide(big(page), "Position", at)


def slide(area, label, to):
    area.get_by_label(label).evaluate("""(e, to) => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(e, to);
      e.dispatchEvent(new Event("input", { bubbles: true }));
    }""", to)


def intro(page, shot):
    page.goto(URL)
    card(page, "Crazy Glue").wait_for()
    page.wait_for_timeout(1500)
    shot.roll()
    shot.wait(0.3)
    shot.click(button(page, "Play Crazy Glue"), 0.7)
    shot.wait(0.7)
    shot.say("intro").spoken(0.45)
    for title in ("Take over from the singer", "Move songs to your key", "Blend songs together", "Sing with friends"):
        shot.move(page.locator("main h3", has_text=title), 0.35)
        shot.wait(0.2)
    shot.spoken(1, 0.5)


def karaoke(page, shot):
    page.goto(URL)
    song = card(page, "Swansong")
    song.wait_for()
    shot.y = 300
    shot.roll()
    shot.say("karaoke")
    shot.move(button(song, "Make karaoke"), 0.9)
    shot.zoom(560, 470, 1.35)
    shot.spoken(0.24)
    shot.click(button(song, "Make karaoke"), 0.2)
    shot.spoken(1, 0.2)


def ready(page, shot):
    page.goto(URL)
    song = card(page, "Swansong")
    button(song, "Sing").wait_for(timeout=400000)
    shot.x, shot.y = shot.place(button(song, "Sing"))
    shot.roll()
    shot.zooms[0] = (shot.begin, 560, 470, 1.35)
    shot.wait(1.3)


def sing(page, shot):
    on_stage(page, "Crazy Glue", 11.7)
    shot.roll()
    shot.click(button(big(page), "Play"), 0.5)
    shot.say("sing").spoken(1, 6.6)
    shot.zoom(860, 560, 1.35)
    shot.say("quiet")
    shot.drag(big(page).get_by_label("Original singer"), 0, 1.3)
    shot.spoken(1, 0.5)
    shot.zoom(640, 360, 1)
    shot.wait(5)
    shot.zoom(420, 560, 1.35)
    shot.say("key")
    shot.drag(big(page).get_by_label("Key"), -2, 1.6)
    shot.spoken(1, 0.3)
    shot.zoom(640, 360, 1)
    shot.wait(5)


def voice(page, shot):
    page.goto(URL + "#/settings")
    page.locator("h1", has_text="My voice").wait_for()
    shot.roll()
    shot.zooms[0] = (shot.begin, 480, 230, 1.45)
    shot.say("range")
    shot.move(page.get_by_label("Lowest easy note"), 0.7)
    shot.spoken(0.35)
    shot.move(page.get_by_label("Highest easy note"), 0.5)
    shot.spoken(1, 0.4)


def loop(page, shot):
    on_stage(page, "Crazy Glue", 45.6, 1)
    button(big(page), "Play").click()
    page.wait_for_timeout(500)
    shot.roll()
    shot.say("loop")
    line = big(page).locator("li", has_text="my darling").first
    shot.move(line.locator("button").first, 0.6)
    shot.spoken(0.4)
    shot.click(button(line, "Repeat line"), 0.4)
    shot.zoom(640, 560, 1.25)
    shot.drag(big(page).get_by_label("Speed"), 0.7, 0.9)
    shot.spoken(1, 0.2)
    shot.zoom(640, 360, 1)
    shot.wait(7.5)


def fix(page, shot):
    """Starts from what the computer really heard, and mends a real mistake."""
    call("DELETE", f"api/songs/{GLUE}/lyrics")
    on_stage(page, "Crazy Glue", 29.2)
    button(big(page), "Edit lyrics").click()
    field = big(page).get_by_label("Line 3", exact=True)
    wrong, right = "While I fight it", "Why resist it"
    assert field.input_value().startswith(wrong)
    page.wait_for_timeout(500)
    shot.roll()
    shot.say("fix")
    shot.wait(0.4)
    shot.zoom(980, 260, 1.4)
    shot.spoken(0.3)
    box = field.bounding_box()
    shot.click((box["x"] + 60, box["y"] + 18), 0.6)
    field.evaluate("(e, to) => e.setSelectionRange(0, to)", len(wrong))
    shot.wait(0.45)
    page.keyboard.type(right, delay=65)
    shot.wait(0.3)
    page.keyboard.press("Enter")
    shot.zoom(640, 360, 1)
    shot.move(button(big(page), "Paste lyrics"), 0.8)
    shot.spoken(1, 0.7)


# The stand-in singer: this song's own vocal, moved to the lower key and lined up with the music.
SING_FROM = 35.6
# Chrome takes about this long, in seconds, between opening the microphone and starting the song.
LEAD = 0.348


def record(page, shot):
    on_stage(page, "Crazy Glue", SING_FROM, 0)
    slide(big(page), "Key", -2)
    page.wait_for_timeout(300)
    shot.roll()
    shot.say("record")
    shot.zoom(860, 540, 1.3)
    shot.move(button(big(page), "Record"), 0.6)
    shot.spoken(0.45)
    shot.click(button(big(page), "Record"), 0.1)
    shot.wait(0.8)
    shot.zoom(640, 360, 1)
    shot.wait(8.6)
    shot.click(button(big(page), "Stop"), 0.6)
    page.get_by_text("Saved. Find it").wait_for()
    shot.wait(0.9)


def takes(page, shot):
    page.goto(URL + "#/recordings")
    button(page, "Listen").first.click()
    page.locator("main button[aria-label=Play]:not([disabled])").wait_for(timeout=60000)
    page.wait_for_timeout(300)
    shot.roll()
    shot.zooms[0] = (shot.begin, 760, 260, 1.25)
    shot.click(page.locator("main button[aria-label=Play]"), 0.5)
    shot.say("takes")
    shot.drag(page.get_by_label("Your voice"), 1.5, 0.8)
    shot.drag(page.get_by_label("Voice timing"), -0.02, 0.5)
    shot.spoken(0.62)
    shot.move(page.get_by_label("Format"), 0.4)
    page.get_by_label("Format").select_option("flac")
    shot.wait(0.6)
    page.get_by_label("Format").select_option("mp3")
    shot.move(button(page, "Save as a file"), 0.4)
    shot.spoken(1, 0)
    shot.wait(4)


def mix(page, shot):
    page.goto(URL + "#/mix")
    pick = page.get_by_label("Add a song to the mix")
    pick.wait_for()
    shot.roll()
    shot.say("mix")
    shot.click(pick, 0.5)
    pick.select_option(CHERUBS)
    page.locator("main h2", has_text="Cherubs").wait_for(timeout=60000)
    shot.move(pick, 0.4)
    shot.clicks.append(time.time())
    pick.select_option(SWAN)
    page.locator("main h2", has_text="Swansong").wait_for(timeout=60000)
    shot.wait(0.2)
    second = page.locator("main section").nth(1)
    shot.zoom(760, 330, 1.25)
    shot.move(second.get_by_label("Key"), 0.6)
    shot.spoken(1, 0)
    slide(page, "Position", 64)
    shot.click(button(page, "Play mix"), 0.5)
    shot.zoom(640, 360, 1)
    shot.wait(9)


def friends(page, shot):
    call("POST", "api/queue", {"song_id": CHERUBS, "singer": "Maya"})
    party = call("POST", "api/party")
    example = "http://192.168.1.20:4871/k7Qm2x"
    import segno
    shown = {**party, "url": example, "qr": segno.make(example).svg_data_uri(scale=8, border=1)}
    page.route("**/api/party", lambda route: route.fulfill(json={**shown, "url": None, "qr": None} if route.request.method == "GET" else shown))
    page.goto(URL + "#/queue")
    page.get_by_text("Maya").wait_for()
    phone = page.context.browser.new_context(viewport={"width": 390, "height": 780}, device_scale_factor=2, color_scheme="dark").new_page()
    phone.goto(party["url"])
    phone.get_by_label("Sing Crazy Glue").wait_for()
    page.bring_to_front()
    shot.roll()
    shot.say("friends")
    shot.click(button(page, "Show the code"), 0.8)
    shot.spoken(0.24)
    shot.inset(phone.screenshot())
    phone.get_by_label("Your name").fill("Sam")
    shot.wait(0.7)
    shot.inset(phone.screenshot())
    shot.wait(0.5)
    phone.get_by_label("Sing Crazy Glue").click()
    phone.get_by_text("is in the queue").wait_for()
    phone.evaluate("scrollTo(0, 0)")
    shot.inset(phone.screenshot())
    page.get_by_text("Sam").wait_for(timeout=8000)
    shot.spoken(0.6)
    shot.inset(None)
    shot.move(page.get_by_label("Link"), 0.6)
    shot.clicks.append(time.time())
    page.get_by_label("Link").click()
    page.keyboard.type("https://youtu.be/", delay=45)
    shot.spoken(1, 0.4)
    call("DELETE", "api/party")


def lists(page, shot):
    song = lambda name, artist: {"track": {"trackName": name, "artistName": artist}, "episode": None, "localTrack": None}
    with zipfile.ZipFile(WORK / "my_spotify_data.zip", "w") as z:
        z.writestr("Spotify Account Data/Playlist1.json", json.dumps({"playlists": [
            {"name": "Karaoke night", "items": [song("Crazy Glue", "Josh Woodward"), song("Cherubs", "Josh Woodward"), song("Africa", "Toto"), song("晴天", "Jay Chou"), song("Dancing Queen", "ABBA"), song("Swansong", "Josh Woodward")]},
            {"name": "Sunday drive", "items": [song("12 Mornings", "Jason Shaw"), song("Take On Me", "a-ha"), song("Dreams", "Fleetwood Mac")]},
        ]}))
    for old in call("GET", "api/playlists"):
        call("DELETE", f"api/playlists/{old['id']}")
    page.goto(URL)
    card(page, "Crazy Glue").wait_for()
    shot.roll()
    shot.say("lists")
    shot.click(button(page, "Bring playlists"), 0.6)
    shot.move(page.get_by_text("Choose the file"), 0.6)
    shot.clicks.append(time.time())
    page.set_input_files("dialog input[type=file]", WORK / "my_spotify_data.zip")
    page.get_by_text("Karaoke night").wait_for()
    shot.spoken(0.45)
    shot.click(button(page, "Add 2 playlists"), 0.6)
    page.locator("h1", has_text="Karaoke night").wait_for()
    shot.move((760, 300), 0.6)
    shot.spoken(1, 0.9)


def end(page, shot):
    page.goto((HERE / "end.html").as_uri())
    page.wait_for_timeout(500)
    shot.x, shot.y = -100, -100
    shot.roll()
    shot.wait(0.5)
    shot.say("end").spoken(1, 1.6)


SCENES = [intro, karaoke, ready, sing, voice, loop, fix, record, takes, mix, friends, lists, end]
# Quiet music under scenes that make no sound of their own: file, where it starts, how loud.
BEDS = {
    "karaoke": (SWAN, 0, 0.3), "ready": (SWAN, 9, 0.3), "voice": (GLUE, 100, 0.3), "fix": (GLUE, 28, 0.3),
    "friends": (CHERUBS, 14, 0.35), "lists": (CHERUBS, 24.5, 0.35), "end": (GLUE, 108, 0.45),
}


def make_mic():
    vocal = LIB / "songs" / GLUE / "vocals.flac"
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-ss", str(SING_FROM - LEAD), "-t", "25", "-i", vocal, "-af",
                    f"rubberband=pitch={2 ** (-2 / 12)}:formant=preserved,volume=0.8", "-ac", "1", "-ar", "48000", WORK / "mic.wav"], check=True)


def film(names):
    env = {**os.environ, "SONG_TOOLBOX_HOME": str(LIB), "SONG_TOOLBOX_PORT": str(PORT), "SONG_TOOLBOX_NO_BROWSER": "1"}
    engine = subprocess.Popen(["uv", "run", "song-toolbox"], cwd=HERE.parents[1] / "engine", env=env, stderr=open(WORK / "engine.log", "w"))
    whole = read_audio(HERE / "voice.mp3")
    lines = {name: whole[round(a * RATE):round(b * RATE)] for name, (a, b, _) in LINES.items()}
    make_mic()
    try:
        for _ in range(120):
            try:
                call("GET", "api/songs")
                break
            except OSError:
                time.sleep(0.5)
        with sync_playwright() as p:
            for scene in SCENES:
                if scene.__name__ not in names:
                    continue
                # A fresh browser each time, so the pretend microphone starts from the beginning.
                browser = p.chromium.launch(channel="chrome", headless=True, args=[
                    "--mute-audio", "--autoplay-policy=no-user-gesture-required", "--use-fake-ui-for-media-stream",
                    "--use-fake-device-for-media-stream", f"--use-file-for-fake-audio-capture={WORK / 'mic.wav'}%noloop"])
                context = browser.new_context(viewport={"width": 1280, "height": 720}, device_scale_factor=2, color_scheme="light")
                context.add_init_script(TAP)
                page = context.new_page()
                empty_queue()
                (LIB / "songs" / GLUE / "lyrics.json").write_bytes((HERE / "checked-lyrics.json").read_bytes())
                page.set_default_timeout(20000)
                shot = Shot(page, lines)
                scene(page, shot)
                shot.cut()
                rate = len(shot.frames) / (shot.end - shot.begin)
                print(f"{scene.__name__}: {shot.end - shot.begin:.1f} s, {rate:.0f} pictures a second, sound {bool(shot.sound)}", flush=True)
                keep = {k: v for k, v in vars(shot).items() if k not in ("page", "cdp", "voice")}
                (WORK / f"{scene.__name__}.shot").write_bytes(pickle.dumps(keep))
                browser.close()
    finally:
        engine.terminate()


def edit():
    whole = read_audio(HERE / "voice.mp3")
    lines = {name: whole[round(a * RATE):round(b * RATE)] for name, (a, b, _) in LINES.items()}
    encoder = subprocess.Popen(["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{OUT[0]}x{OUT[1]}", "-r", str(FPS), "-i", "-",
                                "-c:v", "libx264", "-crf", "16", "-preset", "fast", "-pix_fmt", "yuv420p", WORK / "picture.mp4"], stdin=subprocess.PIPE)
    sound, captions, chapters, at = [], [], {}, 0.0
    for scene in SCENES:
        name = scene.__name__
        shot = Shot.__new__(Shot)
        vars(shot).update(pickle.loads((WORK / f"{name}.shot").read_bytes()), voice=lines)
        chapters[name] = round(at, 2)
        bed = None
        if name in BEDS:
            song, start, level = BEDS[name]
            bed = read_audio(LIB / "songs" / song / "backing.flac", 2, start, shot.count / FPS + 0.1) * level
        sound.append(shot.mix(bed=bed))
        for said, line in shot.said:
            a = at + said - shot.begin
            captions.append((a, a + len(lines[line]) / RATE, LINES[line][2]))
        for picture in shot.draw():
            encoder.stdin.write(picture.tobytes())
        at += shot.count / FPS
        print(f"{name} drawn", flush=True)
    encoder.stdin.close()
    encoder.wait()
    mixed = np.concatenate(sound)
    write_wav(WORK / "sound.wav", mixed / max(1, np.abs(mixed).max() * 1.02))
    write_captions(captions)
    (WORK / "chapters.json").write_text(json.dumps({**chapters, "total": round(at, 2)}, indent=1))
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", WORK / "picture.mp4", "-i", WORK / "sound.wav", "-af", "loudnorm=I=-16:TP=-1.5:LRA=11", "-ar", "48000",
                    "-c:v", "libx264", "-crf", "21", "-preset", "slow", "-tune", "animation", "-pix_fmt", "yuv420p", "-g", "60", "-c:a", "aac", "-b:a", "160k", "-movflags", "+faststart", WORK / "walkthrough.mp4"], check=True)


def write_captions(captions):
    stamp = lambda s: f"{int(s // 60):02}:{s % 60:06.3f}"
    out = ["WEBVTT", ""]
    for a, b, text in captions:
        rows = [row for sentence in re.findall(r"[^.?]+[.?]", text) for row in textwrap.wrap(sentence.strip(), 58)]
        total, at = sum(map(len, rows)), a
        for row in rows:
            to = at + (b - a) * len(row) / total
            out += [f"{stamp(at)} --> {stamp(to)}", row, ""]
            at = to
    (WORK / "captions.vtt").write_text("\n".join(out))


if __name__ == "__main__":
    wanted = sys.argv[2:] or [s.__name__ for s in SCENES]
    if wanted != ["edit"]:
        film(wanted)
    if len(sys.argv) == 2 or wanted == ["edit"]:
        edit()
