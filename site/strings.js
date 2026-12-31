import { makeSky } from "./sky.js";
import { MUSIC, VOICE } from "./sound.js";

const PER_SECOND = 16;
const SECONDS_SHOWN = 7;
const STRANDS = 22;
const STEPS = 150;
const COLOURS = { "-3": [255, 92, 138], 0: [255, 122, 82], 3: [255, 196, 96] };
const SWING = 0.055;

const levels = (letters) => Float32Array.from(letters, (c) => (c.charCodeAt(0) - 65) / 25);
const voice = levels(VOICE), music = levels(MUSIC);
const loudness = (part, time) => {
  const at = (((time * PER_SECOND) % part.length) + part.length) % part.length;
  const i = Math.floor(at);
  return part[i] + (part[(i + 1) % part.length] - part[i]) * (at - i);
};

/** The song as a night sky and two bundles of strings, the singer in colour and the music in white. Their thickness is the real loudness around the playhead. */
export function drawStrings(canvas, read) {
  const pen = canvas.getContext("2d");
  const sky = makeSky(document.getElementById("sky"), voice, music);
  const boat = document.getElementById("boat");
  const notes = [];
  const still = matchMedia("(prefers-reduced-motion: reduce)");
  const hand = { x: -1e4, y: 0, pull: 0, want: 0 };
  let width = 0, height = 0, singer = 1, key = 0, colour = [...COLOURS[0]], visible = true, drift = 0, last = 0, asked = 0, slow = 16, struggling = 0, crawling = 0, detail = still.matches ? 1 : 0.5, rest = 1, turns = 0;

  const bundle = (part, time, clock, { middle, size, tint, strength, turn }) => {
    const mid = new Float32Array(STEPS + 1), wide = new Float32Array(STEPS + 1);
    for (let s = 0; s <= STEPS; s++) {
      const x = s / STEPS;
      const swell = 0.07 + loudness(part, time + (x - 0.5) * SECONDS_SHOWN);
      mid[s] = middle + Math.sin(x * 4.2 + clock * 0.35 + turn) * height * SWING;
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
    const late = stamp - last;
    const gap = Math.min(late / 1000, 0.05);
    // The sky starts coarse and turns sharp on a fast computer. A slow one gets it coarser, then redrawn less often.
    // Without a graphics chip it stays a still picture, so the strings and words can keep moving.
    crawling = late > 200 ? crawling + 1 : 0;
    if (crawling === 3) rest = Infinity;
    slow = slow * 0.9 + Math.min(late, 200) * 0.1;
    if (turns === 40 && slow < 24) detail = 1;
    if (slow > 30 && ++struggling > 5) { struggling = 0; if (detail > 0.25) detail *= 0.5; else rest = Math.min(rest * 2, 64); slow = 16; }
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
    const wide = width >= 700, middle = height * (wide ? 0.31 : 0.2), size = Math.min(height * (wide ? 0.2 : 0.11), width * 0.32);
    const lift = -key * height * 0.022;
    if (still.matches || turns++ % rest === 0) {
      const tall = height * detail;
      sky?.(width * detail, tall, { clock, song: time, singer, key: key / 3, lake: tall * lake(), middle: (middle + lift) * detail, swing: tall * SWING, shown: SECONDS_SHOWN });
    }
    bundle(music, time, clock, { middle: middle + lift, size: size * 0.8, tint: "236 228 218", strength: 0.13, turn: 2 });
    bundle(voice, time, clock, { middle: middle + lift, size: size * (0.02 + 0.98 * singer), tint: colour.map(Math.round).join(" "), strength: 0.06 + 0.62 * singer, turn: 0 });
    if (!still.matches) sing(now, gap);
    if (visible && !still.matches) ask();
  };
  const lake = () => (width >= 700 ? 0.55 : 0.36);

  // With the singer turned down, the song's notes rise from the boat instead.
  const sing = (now, gap) => {
    const loud = loudness(voice, now.time);
    if (now.playing && Math.random() < gap * 11 * loud * (1.08 - singer)) {
      const at = boat.getBoundingClientRect(), box = canvas.getBoundingClientRect();
      notes.push({ x: at.left - box.left + at.width * 0.58, y: at.top - box.top + at.height * 0.26, side: Math.random() * 2 - 1, size: 1 + Math.random() * 2.4, age: 0 });
    }
    for (const note of notes) {
      note.age += gap / 5;
      note.y -= gap * (52 + 40 * note.age);
      note.x += gap * (note.side * 48 + Math.sin(note.age * 9 + note.side * 6) * 26);
      const light = Math.min(note.age * 8, 1) * (1 - note.age);
      const glow = pen.createRadialGradient(note.x, note.y, 0, note.x, note.y, note.size * 5);
      glow.addColorStop(0, `rgb(255 226 170 / ${Math.max(light, 0)})`);
      glow.addColorStop(0.2, `rgb(${colour.map(Math.round).join(" ")} / ${Math.max(light * 0.6, 0)})`);
      glow.addColorStop(1, "rgb(255 120 80 / 0)");
      pen.fillStyle = glow;
      pen.fillRect(note.x - note.size * 5, note.y - note.size * 5, note.size * 10, note.size * 10);
    }
    while (notes[0]?.age >= 1) notes.shift();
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
