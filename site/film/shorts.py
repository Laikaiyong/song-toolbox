"""Makes five vertical Shorts by driving the real app.

  uv run --project ../../engine --with playwright --with pillow --with fonttools --with brotli python shorts.py <work folder> [short ...]

The work folder needs `lib`, a library where Crazy Glue, Cherubs and Swansong are ready to sing. Finished films land in <work folder>/out.
"""

import json
import os
import subprocess
import sys
import time
from pathlib import Path

import numpy as np
from fontTools.ttLib import TTFont
from PIL import Image, ImageDraw, ImageFont

import stage

stage.CSS, stage.OUT = (640, 736), (1080, 1242)
import film  # noqa: E402  The page size must be set first.
from film import CHERUBS, GLUE, LIB, SWAN, WORK, big, button, call, slide  # noqa: E402
from stage import FPS, OUT, RATE, TAP, Shot, read_audio, write_wav  # noqa: E402

FRAME, TOP, PAGE = (1080, 1920), 400, (18, 18, 18)
RED, WHITE = (255, 107, 74), (255, 255, 255)
CREDIT = "Song Toolbox, a free Mac app      Music: Josh Woodward, CC BY 4.0"


class Tall(Shot):
    def __init__(self, page):
        super().__init__(page, {})
        self.x, self.y = 560, 600
        self.notes, self.extra, self.hushed = [], [], None

    def roll(self):
        self.cdp.send("Page.startScreencast", {"format": "jpeg", "quality": 95, "maxWidth": 1280, "maxHeight": 1472})
        self.wait(0.4)
        self.begin = time.time()
        self.path.append((self.begin, self.x, self.y))
        self.zooms.append((self.begin, 320, 368, 1))

    def note(self, text, colour=WHITE):
        self.notes.append((time.time(), text, colour))

    def hum(self, on):
        """Quiet music while the song is paused, because silence loses viewers."""
        if on:
            self.hushed = time.time()
            return
        piece = read_audio(LIB / "songs" / GLUE / "backing.flac", 2, 0.16, time.time() - self.hushed) * 0.4
        fade = np.linspace(0, 1, RATE // 5, dtype=np.float32)[:, None]
        piece[: len(fade)] *= fade
        piece[-len(fade):] *= fade[::-1]
        self.extra.append((self.hushed, piece))

    def level(self, label, to, seconds=0.9, area=None):
        self.drag((area or big(self.page)).get_by_label(label), to, seconds)


def font(size):
    path = WORK / "archivo.ttf"
    if not path.exists():
        face = TTFont(Path(__file__).parents[1] / "fonts/archivo.woff2")
        face.flavor = None
        face.save(path)
    made = ImageFont.truetype(str(path), size)
    axes = made.get_variation_axes()
    made.set_variation_by_axes([800 if b"eight" in a["name"] else a["default"] for a in axes])
    return made


def finish(name, shot):
    small, sizes = font(27), {}

    def heading(text):
        if text not in sizes:
            size = 104
            while max(font(size).getlength(row) for row in text.split("\n")) > FRAME[0] - 110:
                size -= 4
            sizes[text] = font(size)
        return sizes[text]

    out = WORK / "out"
    out.mkdir(exist_ok=True)
    encoder = subprocess.Popen(["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", "1080x1920", "-r", str(FPS), "-i", "-",
                                "-c:v", "libx264", "-crf", "14", "-preset", "fast", "-pix_fmt", "yuv420p", WORK / "picture.mp4"], stdin=subprocess.PIPE)
    for n, picture in enumerate(shot.draw()):
        t = shot.begin + n / FPS
        frame = Image.new("RGB", FRAME, PAGE)
        frame.paste(picture, (0, TOP))
        pen = ImageDraw.Draw(frame)
        shown = [note for note in shot.notes if note[0] <= t or note is shot.notes[0]]
        at, text, colour = shown[-1]
        face = heading(text)
        # Each new caption lands with a small bounce.
        lift = 26 * max(0, 1 - (t - at) / 0.16) ** 2 if at > shot.begin + 0.2 else 0
        pen.multiline_text((FRAME[0] / 2, 255 + lift), text, font=face, fill=colour, anchor="mm", align="center", spacing=14)
        pen.text((FRAME[0] / 2, TOP + OUT[1] + 34), CREDIT, font=small, fill=(150, 150, 150), anchor="mm")
        encoder.stdin.write(frame.tobytes())
    encoder.stdin.close()
    encoder.wait()
    sound = shot.mix()
    for at, piece in shot.extra:
        a = round((at - shot.begin) * RATE)
        b = min(a + len(piece), len(sound))
        sound[a:b] += piece[: b - a]
    write_wav(WORK / "sound.wav", sound / max(1, np.abs(sound).max() * 1.02))
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", WORK / "picture.mp4", "-i", WORK / "sound.wav", "-af", "loudnorm=I=-14:TP=-1.5:LRA=11", "-ar", "48000", "-shortest",
                    "-c:v", "libx264", "-crf", "18", "-preset", "slow", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", out / f"{name}.mp4"], check=True)


def on_stage(page, title, at, singer):
    film.on_stage(page, title, at, singer)
    page.wait_for_timeout(300)


def singer_gone(page, shot):
    on_stage(page, "Crazy Glue", 45.0, 1)
    button(big(page), "Play").click()
    page.wait_for_timeout(300)
    shot.note("Watch the singer\ndisappear")
    shot.roll()
    shot.wait(1.6)
    shot.level("Original singer", 0, 0.8)
    shot.note("Your turn.", RED)
    shot.move((430, 470), 0.5)
    shot.wait(7.2)
    shot.note("Miss them?")
    shot.wait(0.6)
    shot.level("Original singer", 1, 0.7)
    shot.move((430, 470), 0.4)
    shot.wait(2.6)


# One high line of the chorus, sung badly on purpose for the joke.
HIGH = (88.3, 93.0)


def cracked():
    vocal = LIB / "songs" / GLUE / "vocals.flac"
    made = WORK / "cracked.wav"
    bent = lambda a, b, by: f"[0:a]atrim={a}:{b},asetpts=N/SR/TB,rubberband=pitch={2 ** (by / 12)}"
    points = [(0, 1.5, 0), (1.5, 1.95, -1.2), (1.95, 2.25, 5), (2.25, 2.7, -2.5), (2.7, 3.0, 8), (3.0, HIGH[1] - HIGH[0], -3)]
    graph = ";".join(f"{bent(HIGH[0] + a, HIGH[0] + b, by)}[p{i}]" for i, (a, b, by) in enumerate(points))
    graph += ";" + "".join(f"[p{i}]" for i in range(len(points))) + f"concat=n={len(points)}:v=0:a=1"
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", vocal, "-filter_complex", graph, made], check=True)
    return read_audio(made, 2)


def too_high(page, shot):
    on_stage(page, "Crazy Glue", HIGH[0], 0)
    shot.x, shot.y = shot.place(button(big(page), "Play"))
    page.mouse.move(shot.x, shot.y)
    shot.note("POV: you picked a song\nthat’s too high")
    shot.roll()
    shot.wait(0.3)
    shot.click(button(big(page), "Play"), 0.1)
    page.wait_for_function("document.querySelector('[aria-label=\"Big player\"] [aria-label=Pause]')")
    began = time.time()
    shot.extra.append((began + 0.05, cracked() * 0.95))
    shot.wait(4.4)
    shot.click(button(big(page), "Pause"), 0.05)
    shot.note("…")
    shot.wait(0.9)
    shot.note("So move the song.", RED)
    shot.hum(True)
    shot.level("Key", -4, 1.0)
    shot.wait(0.3)
    slide(big(page), "Original singer", 1)
    shot.click(big(page).locator("li", has_text="crazy glue").nth(1).locator("button").first, 0.5)
    shot.click(button(big(page), "Play"), 0.5)
    shot.hum(False)
    shot.note("Same song,\n4 steps lower")
    shot.move((430, 470), 0.5)
    shot.wait(7.5)


def two_songs(page, shot):
    page.goto(film.URL + "#/mix")
    pick = page.get_by_label("Add a song to the mix")
    for song, title in ((CHERUBS, "Cherubs"), (SWAN, "Swansong")):
        pick.select_option(song)
        page.locator("main h2", has_text=title).wait_for()
    first, second = (page.locator("main section").nth(i) for i in (0, 1))
    # Where the chords of the two songs agree best.
    second.get_by_label("Starts at (seconds)").fill("17.469")
    slide(second, "Music", 0)
    slide(page.locator("main"), "Position", 131)
    page.wait_for_timeout(300)
    button(page, "Play mix").click()
    first.evaluate("e => e.closest('main').scrollBy(0, e.getBoundingClientRect().top - e.closest('main').getBoundingClientRect().top - 12)")
    page.wait_for_timeout(1200)
    shot.note("One singer.\nHis own band.")
    shot.roll()
    shot.zooms[0] = (shot.begin, 408, 345, 1.36)
    shot.wait(2.6)
    shot.note("Take the band away…")
    shot.level("Music", 0, 0.8, first)
    shot.wait(1.2)
    shot.note("…and borrow one\nfrom another song", RED)
    shot.level("Music", 1, 0.9, second)
    shot.wait(8)
    shot.note("Same key. Same beat.")
    shot.wait(3.2)


def home_karaoke(page, shot):
    import segno
    on_stage(page, "Cherubs", 134.0, 0.25)
    button(big(page), "Play").click()
    page.wait_for_timeout(300)
    shot.note("Karaoke room:\nfully booked")
    shot.roll()
    shot.wait(2.2)
    shot.note("Your Mac: free", RED)
    shot.wait(4.4)
    party = call("POST", "api/party")
    shown = {**party, "url": "http://192.168.1.20:4871/k7Qm2x"}
    shown["qr"] = segno.make(shown["url"]).svg_data_uri(scale=8, border=1)
    page.route("**/api/party", lambda route: route.fulfill(json={**shown, "url": None, "qr": None} if route.request.method == "GET" else shown))
    phone = page.context.browser.new_context(viewport={"width": 390, "height": 700}, device_scale_factor=2, color_scheme="dark").new_page()
    phone.goto(party["url"])
    phone.get_by_label("Sing Crazy Glue").wait_for()
    page.bring_to_front()
    shot.note("Friends pick songs\non their phones")
    shot.click(button(big(page), "Make the player small"), 0.5)
    shot.click(page.get_by_role("link", name="Sing queue"), 0.5)
    button(page, "Show the code").wait_for()
    shot.wait(0.3)
    shot.click(button(page, "Show the code"), 0.5)
    shot.wait(0.9)
    shot.inset(phone.screenshot())
    phone.get_by_label("Your name").fill("Sam")
    shot.wait(0.6)
    shot.inset(phone.screenshot())
    phone.get_by_label("Sing Crazy Glue").click()
    phone.get_by_text("Added to the queue").wait_for()
    phone.evaluate("scrollTo(0, 0)")
    shot.wait(0.4)
    shot.inset(phone.screenshot())
    page.get_by_text("Sam", exact=True).wait_for(timeout=8000)
    shot.wait(0.9)
    shot.inset(None)
    shot.note("Sam is up next.", RED)
    shot.wait(2.4)
    call("DELETE", "api/party")


def misheard(page, shot):
    """The words here are what the computer really heard. Nothing is made up."""
    call("DELETE", f"api/songs/{GLUE}/lyrics")
    on_stage(page, "Crazy Glue", 78.3, 1)
    button(big(page), "Play").click()
    page.wait_for_timeout(200)
    shot.note("A computer wrote\ndown these lyrics")
    shot.roll()
    shot.wait(1.7)
    shot.note("“And why I’m\ntouching you”?!", RED)
    shot.wait(2.2)
    shot.click(button(big(page), "Pause"), 0.5)
    shot.hum(True)
    shot.note("He sings\n“One touch of you”")
    shot.wait(1.0)
    shot.click(button(big(page), "Edit lyrics"), 0.5)
    field = big(page).locator("input[value^='And why'], input").filter(visible=True)
    index = next(i for i in range(field.count()) if field.nth(i).input_value().startswith("And why I'm touching"))
    field = field.nth(index)
    field.evaluate("e => e.scrollIntoView({ block: 'center' })")
    shot.wait(0.3)
    box = field.bounding_box()
    shot.zoom(box["x"] + 150, box["y"], 1.5)
    shot.click((box["x"] + 50, box["y"] + 18), 0.5)
    wrong = "And why I'm touching you"
    field.evaluate("(e, to) => e.setSelectionRange(0, to)", len(wrong))
    shot.wait(0.3)
    page.keyboard.type("One touch of you", delay=50)
    page.keyboard.press("Enter")
    shot.wait(0.5)
    shot.note("Fixed.")
    shot.zoom(320, 368, 1)
    shot.click(button(big(page), "Close editor"), 0.5)
    slide(big(page), "Position", 78.3)
    shot.click(button(big(page), "Play"), 0.5)
    shot.hum(False)
    shot.note("Much better.", RED)
    shot.wait(4)


SHORTS = {"1-singer-disappears": singer_gone, "2-too-high": too_high, "3-two-songs": two_songs, "4-karaoke-at-home": home_karaoke, "5-misheard": misheard}


def main(names):
    from playwright.sync_api import sync_playwright
    env = {**os.environ, "SONG_TOOLBOX_HOME": str(LIB), "SONG_TOOLBOX_PORT": str(film.PORT), "SONG_TOOLBOX_NO_BROWSER": "1"}
    engine = subprocess.Popen(["uv", "run", "--no-sync", "song-toolbox"], cwd=film.HERE.parents[1] / "engine", env=env, stderr=open(WORK / "engine.log", "w"))
    try:
        for _ in range(120):
            try:
                call("GET", "api/songs")
                break
            except OSError:
                time.sleep(0.5)
        with sync_playwright() as p:
            for name in names:
                browser = p.chromium.launch(channel="chrome", headless=True, args=["--mute-audio", "--autoplay-policy=no-user-gesture-required"])
                context = browser.new_context(viewport={"width": 640, "height": 736}, device_scale_factor=2, color_scheme="dark")
                context.add_init_script(TAP)
                context.add_init_script("localStorage.setItem('abilities', 'hidden')")
                page = context.new_page()
                page.set_default_timeout(20000)
                film.empty_queue()
                (LIB / "songs" / GLUE / "lyrics.json").write_bytes((film.HERE / "checked-lyrics.json").read_bytes())
                shot = Tall(page)
                SHORTS[name](page, shot)
                shot.cut()
                print(f"{name}: {shot.end - shot.begin:.1f} s, {len(shot.frames) / (shot.end - shot.begin):.0f} pictures a second", flush=True)
                browser.close()
                finish(name, shot)
    finally:
        engine.terminate()


if __name__ == "__main__":
    wanted = sys.argv[2:]
    main([name for name in SHORTS if not wanted or any(name.startswith(w) for w in wanted)])
