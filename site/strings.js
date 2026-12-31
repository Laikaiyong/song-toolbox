import { MUSIC, VOICE } from "./sound.js";

const PER_SECOND = 16;
const SECONDS_SHOWN = 7;
const STRANDS = 34;
const STEPS = 150;
const COLOURS = { "-3": [214, 40, 72], 0: [255, 92, 58], 3: [255, 170, 60] };

const levels = (letters) => Float32Array.from(letters, (c) => (c.charCodeAt(0) - 65) / 25);
const voice = levels(VOICE), music = levels(MUSIC);
const loudness = (part, time) => {
  const at = (((time * PER_SECOND) % part.length) + part.length) % part.length;
  const i = Math.floor(at);
  return part[i] + (part[(i + 1) % part.length] - part[i]) * (at - i);
};

/** The song as two bundles of strings, the singer in colour and the music in white. Their thickness is the real loudness around the playhead. */
export function drawStrings(canvas, read) {
  const pen = canvas.getContext("2d");
  const still = matchMedia("(prefers-reduced-motion: reduce)");
  const hand = { x: -1e4, y: 0, pull: 0, want: 0 };
  let width = 0, height = 0, singer = 1, key = 0, colour = [...COLOURS[0]], visible = true, drift = 0, last = 0, asked = 0;

  const bundle = (part, time, clock, { middle, size, tint, strength, turn }) => {
    const mid = new Float32Array(STEPS + 1), wide = new Float32Array(STEPS + 1);
    for (let s = 0; s <= STEPS; s++) {
      const x = s / STEPS;
      const swell = 0.07 + loudness(part, time + (x - 0.5) * SECONDS_SHOWN);
      mid[s] = middle + Math.sin(x * 4.2 + clock * 0.35 + turn) * height * 0.055;
      wide[s] = swell * size;
    }
    for (let n = 0; n < STRANDS; n++) {
      const lane = (n / (STRANDS - 1)) * 2 - 1;
      pen.beginPath();
      for (let s = 0; s <= STEPS; s++) {
        const x = s / STEPS, px = x * width;
        let y = mid[s] + wide[s] * Math.sin(lane * 1.5 + Math.sin(x * 5.5 + clock * 0.5 + turn) * 1.1) * (0.55 + 0.45 * Math.cos(x * 9 + lane * 2.4 + clock * 0.4));
        const near = (px - hand.x) / 130;
        if (hand.pull > 0.01) y += (hand.y - y) * 0.45 * hand.pull * Math.exp(-near * near) * (1 - Math.abs(lane) * 0.5);
        if (s) pen.lineTo(px, y); else pen.moveTo(px, y);
      }
      pen.strokeStyle = `rgb(${tint} / ${strength * (0.35 + 0.65 * (1 - Math.abs(lane)))})`;
      pen.stroke();
    }
  };

  const draw = (stamp) => {
    asked = 0;
    const gap = Math.min((stamp - last) / 1000, 0.05);
    last = stamp;
    const now = read();
    const ease = still.matches ? 1 : 1 - Math.exp(-gap * 9);
    singer += (now.singer - singer) * ease;
    key += (now.key - key) * ease * 0.6 + (still.matches ? (now.key - key) * 0.4 : 0);
    hand.pull += (hand.want - hand.pull) * ease;
    colour = colour.map((c, i) => c + (COLOURS[now.key][i] - c) * ease * 0.6);
    if (!now.playing && !still.matches) drift += gap * 0.35;

    pen.clearRect(0, 0, width, height);
    pen.globalCompositeOperation = "lighter";
    pen.lineWidth = 1;
    const time = now.time + drift, clock = still.matches ? 0 : stamp / 1000;
    const middle = height * (width >= 700 ? 0.36 : height < 740 ? 0.23 : 0.3), size = Math.min(height * (width < 700 && height < 740 ? 0.13 : 0.27), width * 0.32);
    const lift = -key * height * 0.022;
    bundle(music, time, clock, { middle: middle + lift, size: size * 0.8, tint: "236 228 218", strength: 0.3, turn: 2 });
    bundle(voice, time, clock, { middle: middle + lift, size: size * (0.02 + 0.98 * singer), tint: colour.map(Math.round).join(" "), strength: 0.12 + 0.78 * singer, turn: 0 });
    if (visible && !still.matches) ask();
  };
  const ask = () => { asked ||= requestAnimationFrame(draw); };

  new ResizeObserver(() => {
    const sharp = Math.min(devicePixelRatio, 2);
    width = canvas.clientWidth; height = canvas.clientHeight;
    canvas.width = width * sharp; canvas.height = height * sharp;
    pen.scale(sharp, sharp);
    ask();
  }).observe(canvas);
  new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; if (visible) ask(); }).observe(canvas);
  canvas.parentElement.addEventListener("pointermove", ({ clientX, clientY }) => {
    const box = canvas.getBoundingClientRect();
    Object.assign(hand, { x: clientX - box.left, y: clientY - box.top, want: 1 });
  });
  canvas.parentElement.addEventListener("pointerleave", () => { hand.want = 0; });
  canvas.parentElement.addEventListener("input", ask);
}
