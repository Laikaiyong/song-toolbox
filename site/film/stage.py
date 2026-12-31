"""Films the real app in Chrome: high-resolution frames, its own sound, and a cursor drawn afterwards."""

import base64
import io
import subprocess
import time
import wave

import numpy as np
from PIL import Image, ImageDraw

CSS = (1280, 720)
OUT = (1920, 1080)
FPS = 30
RATE = 44100

TAP = """
(() => {
  const connect = AudioNode.prototype.connect;
  const taps = new WeakMap();
  window.__blocks = []; window.__clock = [];
  const code = `registerProcessor("tap", class extends AudioWorkletProcessor {
    process(inputs) {
      const i = inputs[0];
      if (i.length) this.port.postMessage([currentTime, i[0].slice(), (i[1] ?? i[0]).slice()]);
      return true;
    }
  });`;
  const tapFor = (context) => {
    if (taps.has(context)) return taps.get(context);
    const input = context.createGain();
    taps.set(context, input);
    context.audioWorklet.addModule(URL.createObjectURL(new Blob([code], { type: "text/javascript" }))).then(() => {
      const node = new AudioWorkletNode(context, "tap", { channelCount: 2, channelCountMode: "explicit" });
      node.port.onmessage = ({ data }) => window.__blocks.push(data);
      connect.call(input, node);
    });
    setInterval(() => context.state === "running" && window.__clock.push(Date.now() / 1000 - context.currentTime), 50);
    return input;
  };
  AudioNode.prototype.connect = function (to, ...rest) {
    if (to instanceof AudioDestinationNode) connect.call(this, tapFor(this.context));
    return connect.call(this, to, ...rest);
  };
})();
"""

COLLECT = """() => {
  if (!window.__blocks?.length) return null;
  const first = window.__blocks[0][0], rate = 44100;
  const length = Math.round((window.__blocks.at(-1)[0] - first) * rate) + 128;
  const out = new Int16Array(length * 2);
  for (const [time, l, r] of window.__blocks) {
    const at = Math.round((time - first) * rate);
    for (let i = 0; i < 128; i++) { out[(at + i) * 2] = Math.max(-1, Math.min(1, l[i] / 2)) * 32767; out[(at + i) * 2 + 1] = Math.max(-1, Math.min(1, r[i] / 2)) * 32767; }
  }
  const offsets = window.__clock.toSorted((a, b) => a - b);
  const bytes = new Uint8Array(out.buffer);
  let text = "";
  for (let i = 0; i < bytes.length; i += 32768) text += String.fromCharCode(...bytes.subarray(i, i + 32768));
  return { start: first + offsets[offsets.length >> 1], data: btoa(text) };
}"""


def ease(x):
    x = min(max(x, 0), 1)
    return x * x * (3 - 2 * x)


class Shot:
    """One take of one page. Everything is logged on the wall clock and lined up when it is drawn."""

    def __init__(self, page, voice):
        self.page, self.voice = page, voice
        self.frames, self.path, self.clicks, self.said, self.zooms, self.insets = [], [], [], [], [], []
        self.x, self.y = 900, 560
        self.cdp = page.context.new_cdp_session(page)
        self.cdp.on("Page.screencastFrame", self._frame)

    def _frame(self, event):
        self.frames.append((event["metadata"]["timestamp"], base64.b64decode(event["data"])))
        self.cdp.send("Page.screencastFrameAck", {"sessionId": event["sessionId"]})

    def roll(self):
        self.cdp.send("Page.startScreencast", {"format": "jpeg", "quality": 95, "maxWidth": 2560, "maxHeight": 1440})
        self.wait(0.4)
        self.begin = time.time()
        self.path.append((self.begin, self.x, self.y))
        self.zooms.append((self.begin, 640, 360, 1))

    def cut(self):
        self.end = time.time()
        self.wait(0.3)
        self.cdp.send("Page.stopScreencast")
        self.sound = self.page.evaluate(COLLECT)

    def wait(self, seconds):
        self.page.wait_for_timeout(seconds * 1000)

    def say(self, name):
        self.said.append((time.time(), name))
        return self

    def spoken(self, share=1.0, extra=0.0):
        """Wait until this much of the last line has been said."""
        at, name = self.said[-1]
        left = at + len(self.voice[name]) / RATE * share + extra - time.time()
        if left > 0:
            self.wait(left)

    def place(self, target):
        if isinstance(target, tuple):
            return target
        target.scroll_into_view_if_needed()
        box = target.bounding_box()
        return box["x"] + box["width"] / 2, box["y"] + box["height"] / 2

    def move(self, target, seconds=0.6):
        x, y = self.place(target)
        x0, y0, start = self.x, self.y, time.time()
        while (part := (time.time() - start) / seconds) < 1:
            self.x, self.y = x0 + (x - x0) * ease(part), y0 + (y - y0) * ease(part)
            self.page.mouse.move(self.x, self.y)
            self.path.append((time.time(), self.x, self.y))
            self.wait(0.012)
        self.x, self.y = x, y
        self.page.mouse.move(x, y)
        self.path.append((time.time(), x, y))

    def click(self, target, seconds=0.6):
        self.move(target, seconds)
        self.wait(0.12)
        self.clicks.append(time.time())
        self.page.mouse.click(self.x, self.y)

    def drag(self, slider, to, seconds=1.0):
        box = slider.bounding_box()
        low, high, now = (float(slider.evaluate(f"e => e.{k}")) for k in ("min", "max", "value"))
        spot = lambda v: (box["x"] + 6 + (box["width"] - 12) * (v - low) / (high - low), box["y"] + box["height"] / 2)
        self.move(spot(now), 0.55)
        self.clicks.append(time.time())
        self.page.mouse.down()
        self.move(spot(to), seconds)
        self.page.mouse.up()

    def zoom(self, x, y, scale):
        last = self.zooms[-1]
        self.zooms.append((time.time(), x, y, scale))

    def inset(self, picture):
        """Show this picture as a phone beside the page, or None to put it away."""
        self.insets.append((time.time(), picture))

    # Drawing

    def view(self, t):
        x, y, s = self.zooms[0][1:]
        for at, nx, ny, ns in self.zooms[1:]:
            k = ease((t - at) / 0.8)
            x, y, s = x + (nx - x) * k, y + (ny - y) * k, s + (ns - s) * k
        w, h = CSS[0] / s, CSS[1] / s
        return min(max(x - w / 2, 0), CSS[0] - w), min(max(y - h / 2, 0), CSS[1] - h), w, h

    def draw(self):
        """Yields finished pictures at the film's frame rate."""
        index, shown, opened = 0, -1, None
        times = np.array([p[0] for p in self.path])
        xs, ys = (np.array([p[i] for p in self.path]) for i in (1, 2))
        for n in range(self.count):
            t = self.begin + n / FPS
            while index + 1 < len(self.frames) and self.frames[index + 1][0] <= t:
                index += 1
            if shown != index:
                opened, shown = Image.open(io.BytesIO(self.frames[index][1])).convert("RGB"), index
            left, top, w, h = self.view(t)
            k = opened.width / CSS[0]
            picture = opened.resize(OUT, Image.LANCZOS, box=(left * k, top * k, (left + w) * k, (top + h) * k))
            scale = OUT[0] / w
            self._phone(picture, t)
            x, y = np.interp(t, times, xs), np.interp(t, times, ys)
            self._cursor(picture, (x - left) * scale, (y - top) * scale, t)
            yield picture

    def _phone(self, picture, t):
        current, since, before = None, 0, None
        for at, image in self.insets:
            if at <= t:
                before, current, since = current, image, at
        k = ease((t - since) / 0.5)
        if current is None:
            current, k = before, 1 - k
        elif before is not None:
            k = 1
        if current is None or k <= 0:
            return
        phone = Image.open(io.BytesIO(current)).convert("RGB")
        phone = phone.resize((490, round(490 * phone.height / phone.width)), Image.LANCZOS)
        body = Image.new("RGBA", (phone.width + 28, phone.height + 28), (0, 0, 0, 0))
        ImageDraw.Draw(body).rounded_rectangle((0, 0, body.width - 1, body.height - 1), 48, fill=(24, 24, 24, 255))
        mask = Image.new("L", phone.size, 0)
        ImageDraw.Draw(mask).rounded_rectangle((0, 0, phone.width - 1, phone.height - 1), 36, fill=255)
        body.paste(phone, (14, 14), mask)
        picture.paste(body, (430, round(OUT[1] - (OUT[1] + body.height) / 2 * k)), body)

    def _cursor(self, picture, x, y, t):
        for at in self.clicks:
            k = (t - at) / 0.45
            if 0 <= k < 1:
                r = 14 + 26 * k
                ring = Image.new("RGBA", (120, 120), (0, 0, 0, 0))
                ImageDraw.Draw(ring).ellipse((60 - r, 60 - r, 60 + r, 60 + r), outline=(222, 74, 48, round(255 * (1 - k))), width=5)
                picture.paste(ring, (round(x - 60), round(y - 60)), ring)
        picture.paste(ARROW, (round(x) - 4, round(y) - 4), ARROW)

    @property
    def count(self):
        return round((self.end - self.begin) * FPS)

    def mix(self, app_level=1.0, bed=None):
        """The shot's sound: the app, lowered while someone speaks, and the voice."""
        length = round(self.count / FPS * RATE)
        app = np.zeros((length, 2), np.float32)
        if self.sound:
            data = np.frombuffer(base64.b64decode(self.sound["data"]), np.int16).reshape(-1, 2).astype(np.float32) / 32767 * 2
            at = round((self.sound["start"] - self.begin) * RATE)
            a, b = max(at, 0), min(at + len(data), length)
            if b > a:
                app[a:b] = data[a - at:b - at]
        app *= app_level
        if bed is not None:
            app += bed[:length]
        duck = np.ones(length, np.float32)
        voice = np.zeros(length, np.float32)
        for at, name in self.said:
            line = self.voice[name]
            a = round((at - self.begin) * RATE)
            b = min(a + len(line), length)
            voice[a:b] += line[: b - a]
            duck[max(a - RATE // 5, 0):b] = 0.22
        window = np.hanning(RATE // 3)
        duck = np.convolve(np.pad(duck, RATE // 6, mode="edge"), window / window.sum(), "same")[RATE // 6:][:length]
        app *= duck[:, None]
        fade = min(RATE // 4, length // 2)
        ramp = np.linspace(0, 1, fade, dtype=np.float32)[:, None]
        app[:fade] *= ramp
        app[-fade:] *= ramp[::-1]
        return app + voice[:, None]


def _arrow():
    big = Image.new("RGBA", (4 * 48, 4 * 60), (0, 0, 0, 0))
    points = [(4, 4), (4, 38), (12.5, 30.5), (18, 43), (24.5, 40), (19, 28), (30.5, 27.5)]
    pen = ImageDraw.Draw(big)
    outline = [(x * 4, y * 4) for x, y in points]
    pen.line(outline + outline[:2], fill=(255, 255, 255, 255), width=18, joint="curve")
    pen.polygon(outline, fill=(18, 18, 18, 255))
    return big.resize((48, 60), Image.LANCZOS)


ARROW = _arrow()


def read_audio(path, channels=1, start=0.0, seconds=None):
    command = ["ffmpeg", "-v", "error", "-ss", str(start), "-i", str(path)]
    if seconds:
        command += ["-t", str(seconds)]
    raw = subprocess.run(command + ["-f", "f32le", "-ac", str(channels), "-ar", str(RATE), "-"], capture_output=True, check=True).stdout
    data = np.frombuffer(raw, np.float32).copy()
    return data if channels == 1 else data.reshape(-1, channels)


def write_wav(path, data):
    with wave.open(str(path), "wb") as f:
        f.setnchannels(data.shape[1] if data.ndim > 1 else 1)
        f.setsampwidth(2)
        f.setframerate(RATE)
        f.writeframes((np.clip(data, -1, 1) * 32767).astype(np.int16).tobytes())
