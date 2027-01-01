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
    "intro": (0, 4.37, "This is Song Toolbox. You already have the songs. Here is what you can do with them."),
    "karaoke": (4.44, 8.72, "Choose Make karaoke. It takes the singer out, and writes down the words."),
    "sing": (8.89, 9.82, "Now sing."),
    "quiet": (9.99, 12.95, "Turn the original singer down, and the song is yours."),
    "key": (13.04, 15.87, "Too high? Change the key while it plays."),
    "loop": (15.95, 18.38, "Stuck on a line? Slow it down, and repeat it."),
    "reverb": (18.44, 21.85, "Want a bigger room? Add reverb or echo, to any song."),
    "guide": (21.98, 23.97, "Turn on the pitch guide, and get a score."),
    "record": (24.05, 24.9, "Record yourself."),
    "video": (24.91, 26.9, "And save it as a karaoke video."),
    "mix": (27.07, 29.8, "Mix up to three songs, matched in key and beat."),
    "friends": (29.94, 32.55, "Friends scan a code, and pick songs on their own phones."),
    "languages": (32.56, 34.4, "And it speaks thirteen languages."),
    "end": (34.49, 40.12, "Song Toolbox is free and open source. No ads, and no account. Get it for Mac, or Windows."),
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
    shot.wait(0.2)
    shot.click(button(page, "Play Crazy Glue"), 0.6)
    shot.wait(0.6)
    shot.say("intro").spoken(0.5)
    for title in ("Take over from the singer", "Move songs to your key", "Blend songs together", "Sing with friends"):
        shot.move(page.locator("main h3", has_text=title), 0.3)
        shot.wait(0.12)
    shot.spoken(1, 0.3)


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


def near(shot, target, scale):
    shot.zoom(*shot.place(target), scale)


def sing(page, shot):
    on_stage(page, "Crazy Glue", 24.4)
    shot.roll()
    shot.click(button(big(page), "Play"), 0.3)
    shot.say("sing").spoken(1, 3.4)
    singer = big(page).get_by_label("Original singer")
    near(shot, singer, 1.35)
    shot.say("quiet")
    shot.drag(singer, 0, 1.2)
    shot.spoken(1, 0.2)
    shot.zoom(640, 360, 1)
    shot.wait(2.8)
    key = big(page).get_by_label("Key")
    near(shot, key, 1.35)
    shot.say("key")
    shot.drag(key, -2, 1.3)
    shot.spoken(1, 0.2)
    shot.zoom(640, 360, 1)
    shot.wait(3)


def loop(page, shot):
    on_stage(page, "Crazy Glue", 45.6, 1)
    button(big(page), "Play").click()
    page.wait_for_timeout(500)
    shot.roll()
    shot.say("loop")
    speed = big(page).get_by_label("Speed")
    near(shot, speed, 1.25)
    shot.drag(speed, 0.7, 0.8)
    line = big(page).locator("li", has_text="my darling").first
    shot.zoom(640, 360, 1)
    shot.move(line.locator("button").first, 0.5)
    shot.click(button(line, "Repeat line"), 0.3)
    shot.spoken(1, 5.2)


def reverb(page, shot):
    """The song list, because this works for any song and not only for karaoke."""
    page.goto(URL)
    button(page, "Play Cherubs").click()
    bar = page.get_by_role("region", name="Player", exact=True)
    button(bar, "Pause").wait_for(timeout=60000)
    slide(bar, "Position", 64)
    shot.roll()
    shot.say("reverb")
    shot.click(button(page, "Key and speed"), 0.6)
    level = page.get_by_label("Reverb on the song")
    level.wait_for()
    shot.wait(0.2)
    near(shot, level, 1.5)
    shot.drag(level, 0.75, 1.2)
    shot.spoken(1, 4.2)
    # The song stops and the room is still heard.
    page.keyboard.press("Escape")
    shot.zoom(640, 360, 1)
    shot.click(button(bar, "Pause"), 0.6)
    shot.wait(1.3)


# The stand-in singer: this song's own vocal, moved to the lower key and lined up with the music.
# The guide and the recording use different lines.
SING_FROM, RECORD_FROM = 35.6, 58.0
# Chrome takes about this long, in seconds, between opening the microphone and starting the song.
LEAD = 0.348
# With the guide the microphone opens first. Its file is silent for this long, and Play is clicked a little before that.
SILENT, CLICK_EARLY = 3.0, 0.15


def guide(page, shot):
    page.add_init_script("""
      const open = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
      navigator.mediaDevices.getUserMedia = async (what) => { const stream = await open(what); window.__opened ??= Date.now() / 1000; return stream; };
    """)
    on_stage(page, "Crazy Glue", SING_FROM, 0)
    slide(big(page), "Key", -2)
    button(big(page), "Microphone").click()
    big(page).get_by_label("Hear my voice").wait_for()
    shot.roll()
    shot.say("guide")
    shot.click(big(page).get_by_label("Show my pitch and score"), 0.5)
    opened = page.wait_for_function("window.__opened").json_value()
    shot.click(big(page).get_by_label("Hear my voice"), 0.25)
    shot.wait(0.2)
    shot.click(button(big(page), "Microphone"), 0.4)
    shot.move(button(big(page), "Play"), 0.5)
    shot.wait(max(opened + SILENT - CLICK_EARLY - 0.12 - time.time(), 0))
    shot.click((shot.x, shot.y), 0.001)
    shot.wait(0.6)
    # Held to the right, where the score is.
    shot.zoom(1280, 0, 1.12)
    shot.wait(8)
    print("score", big(page).locator("p", has_text="Score").last.inner_text().split())


def record(page, shot):
    on_stage(page, "Crazy Glue", RECORD_FROM, 0)
    slide(big(page), "Key", -2)
    page.wait_for_timeout(300)
    shot.roll()
    shot.say("record")
    shot.click(button(big(page), "Record"), 0.5)
    shot.wait(5.6)
    shot.click(button(big(page), "Stop"), 0.5)
    page.get_by_text("Saved. Find it").wait_for()
    shot.wait(0.4)


def video(page, shot):
    page.goto(URL + "#/recordings")
    button(page, "Listen").first.click()
    save = button(page, "Save as a video")
    page.locator("main button[aria-label=Play]:not([disabled])").wait_for(timeout=60000)
    take = call("GET", "api/recordings")[0]
    for shape in ("wide", "tall"):
        request = urllib.request.Request(f"{URL}api/recordings/{take['id']}/video", method="POST", data=json.dumps({"shape": shape, "latin": False}).encode(), headers={"content-type": "application/json"})
        with urllib.request.urlopen(request) as reply:
            (WORK / f"{shape}.mp4").write_bytes(reply.read())
    shot.roll()
    shot.zooms[0] = (shot.begin, *shot.place(save), 1.25)
    shot.say("video")
    shot.click(save, 0.6)
    shot.zoom(640, 360, 1.25)
    shot.move(page.get_by_label("Shape"), 0.5)
    shot.wait(0.4)
    shot.click(button(page, "Save the video"), 0.5)
    shot.spoken(1, 0.9)


def result(page, shot):
    """The two videos the app made, playing side by side."""
    for shape in ("wide", "tall"):
        page.route(f"**/{shape}.mp4", lambda route, _, file=WORK / f"{shape}.mp4": route.fulfill(path=file, content_type="video/mp4"))
    page.goto(URL + "api/songs")
    page.evaluate("""async () => {
      document.documentElement.style.background = "#fff";
      document.body.style.cssText = "margin:0;height:100vh;display:flex;align-items:center;justify-content:center;gap:56px;background:#fff";
      document.body.innerHTML = `<video src="/wide.mp4" style="width:800px;border-radius:12px"></video><video src="/tall.mp4" muted style="height:600px;border:8px solid #181818;border-radius:36px"></video>`;
      const films = [...document.querySelectorAll("video")];
      await Promise.all(films.map((film) => new Promise((done) => { film.oncanplaythrough = done; film.load(); })));
      const context = new AudioContext({ sampleRate: 44100 });
      context.createMediaElementSource(films[0]).connect(context.destination);
      await context.resume();
      window.__films = films;
    }""")
    page.wait_for_timeout(500)
    shot.x, shot.y = -100, -100
    shot.roll()
    page.evaluate("__films.forEach((film) => film.play())")
    shot.wait(5)


def mix(page, shot):
    page.goto(URL + "#/mix")
    pick = page.get_by_label("Add a song to the mix")
    pick.wait_for()
    shot.roll()
    shot.say("mix")
    shot.click(pick, 0.4)
    pick.select_option(CHERUBS)
    page.locator("main h2", has_text="Cherubs").wait_for(timeout=60000)
    shot.move(pick, 0.3)
    shot.clicks.append(time.time())
    pick.select_option(SWAN)
    page.locator("main h2", has_text="Swansong").wait_for(timeout=60000)
    shot.spoken(1, 0)
    slide(page, "Position", 64)
    shot.click(button(page, "Play mix"), 0.5)
    shot.wait(5)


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
    shot.click(button(page, "Show the code"), 0.5)
    shot.spoken(0.4)
    shot.inset(phone.screenshot())
    phone.get_by_label("Your name").fill("Sam")
    shot.wait(0.8)
    shot.inset(phone.screenshot())
    shot.wait(0.6)
    phone.get_by_label("Sing Crazy Glue").click()
    phone.get_by_text("Added to the queue").wait_for()
    phone.evaluate("scrollTo(0, 0)")
    shot.inset(phone.screenshot())
    page.get_by_text("Sam", exact=True).wait_for(timeout=8000)
    shot.wait(0.3)
    shot.inset(None)
    shot.wait(1.4)
    call("DELETE", "api/party")


def languages(page, shot):
    page.goto(URL)
    card(page, "Crazy Glue").wait_for()
    shot.x, shot.y = -100, -100
    shot.roll()
    shot.say("languages")
    shot.wait(0.7)
    for code in ("ja", "th", "es", "ko", "fr", "zh-Hant", "vi"):
        began = time.time()
        page.evaluate("code => { localStorage.setItem('language', code); location.reload(); }", code)
        page.wait_for_function("code => document.documentElement.lang === code && document.querySelectorAll('main li').length > 3", arg=code)
        shot.wait(0.25)
        # Only the finished page is shown, not the empty one while it loads.
        shot.frames = [frame for frame in shot.frames if frame[0] < began] + shot.frames[-1:]
        shot.wait(0.55)


def end(page, shot):
    page.goto((HERE / "end.html").as_uri())
    page.wait_for_timeout(500)
    shot.x, shot.y = -100, -100
    shot.roll()
    shot.wait(0.5)
    shot.say("end").spoken(1, 1.6)


SCENES = [intro, karaoke, ready, sing, loop, reverb, guide, record, video, result, mix, friends, languages, end]
# Quiet music under scenes that make no sound of their own: file, where it starts, how loud.
BEDS = {
    "karaoke": (SWAN, 0, 0.3), "ready": (SWAN, 5.5, 0.3), "video": (GLUE, 100, 0.3),
    "friends": (CHERUBS, 14, 0.35), "languages": (CHERUBS, 22, 0.35), "end": (GLUE, 108, 0.45),
}


def make_mic(silent=0.0):
    vocal = LIB / "songs" / GLUE / "vocals.flac"
    begin = SING_FROM if silent else RECORD_FROM - LEAD
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-ss", str(begin), "-t", "25", "-i", vocal, "-af",
                    f"rubberband=pitch={2 ** (-2 / 12)}:formant=preserved,volume=0.8,adelay={round(silent * 1000)}:all=1", "-ac", "1", "-ar", "48000", WORK / "mic.wav"], check=True)


def film(names):
    env = {**os.environ, "SONG_TOOLBOX_HOME": str(LIB), "SONG_TOOLBOX_PORT": str(PORT), "SONG_TOOLBOX_NO_BROWSER": "1"}
    engine = subprocess.Popen(["uv", "run", "song-toolbox"], cwd=HERE.parents[1] / "engine", env=env, stderr=open(WORK / "engine.log", "w"))
    whole = read_audio(HERE / "voice.mp3")
    lines = {name: whole[round(a * RATE):round(b * RATE)] for name, (a, b, _) in LINES.items()}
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
                make_mic(SILENT if scene is guide else 0)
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
