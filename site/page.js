import { drawStrings } from "./strings.js";

const LINES = [
  [["Why", 0.53, 1.53], ["resist", 1.53, 1.85], ["it,", 1.85, 2.01], ["I", 2.03, 2.19], ["was", 2.19, 2.41], ["secretly", 2.41, 2.93], ["delighted", 2.93, 3.89]],
  [["I", 4.29, 4.61], ["gave", 4.61, 4.91], ["chase", 4.91, 5.45], ["but", 5.45, 5.59], ["then", 5.59, 5.83], ["I", 5.83, 5.99], ["let", 5.99, 6.25], ["you", 6.25, 6.57], ["win", 6.57, 7.11]],
  [["You", 7.73, 8.23], ["felt", 8.23, 8.65], ["lovely", 8.65, 9.15], ["when", 9.15, 9.43], ["you", 9.43, 9.59], ["loved", 9.59, 9.87], ["me", 9.87, 10.03], ["like", 10.03, 10.35], ["a", 10.35, 10.47], ["fool", 10.47, 10.71]],
  [["But", 10.83, 10.91], ["now", 10.91, 11.15], ["I", 11.15, 11.37], ["can't", 11.37, 11.89], ["let", 11.89, 12.09], ["go", 12.09, 12.59], ["of", 12.59, 12.87], ["your", 12.87, 12.99], ["skin", 12.99, 13.35]],
];
const LENGTH = 15;
const at = (id) => document.getElementById(id);

const rows = LINES.map((line) => {
  const li = document.createElement("li");
  const words = line.map(([text, start, end]) => {
    const span = Object.assign(document.createElement("span"), { textContent: text });
    li.append(span, " ");
    return { span, start, end };
  });
  at("words").append(li);
  return { li, words };
});

function light(time) {
  const next = rows.findIndex(({ words }) => time < words.at(-1).end);
  const current = next < 0 ? rows.length - 1 : next;
  rows.forEach(({ li, words }, i) => {
    li.className = i === current ? "now" : i === (current + 1) % rows.length ? "next" : "";
    if (i === current) for (const w of words) w.span.style.setProperty("--p", `${Math.min(Math.max((time - w.start) / (w.end - w.start), 0), 1) * 100}%`);
  });
}
light(0);

let context, voice, playing = null, position = 0, wanted = "0", loading = 0;
const clips = new Map();
const load = (key) => {
  if (!clips.has(key)) {
    const clip = (part) => fetch(`/media/${part}${key}.mp3`).then((r) => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); }).then((b) => context.decodeAudioData(b));
    clips.set(key, Promise.all([clip("vocals"), clip("backing")]).catch((error) => { clips.delete(key); throw error; }));
  }
  return clips.get(key);
};
const now = () => (playing ? (playing.from + Math.max(context.currentTime - (context.outputLatency || 0) - playing.at, 0)) % LENGTH : position);

function stop() {
  position = now();
  playing?.sources.forEach((source) => source.stop());
  playing = null;
}

async function start() {
  const turn = ++loading;
  if (!context) {
    context = new AudioContext();
    voice = context.createGain();
    voice.gain.value = at("singer").value / 100;
    voice.connect(context.destination);
  }
  void context.resume();
  const [vocals, backing] = await load(wanted);
  if (turn !== loading) return;
  stop();
  const when = context.currentTime + 0.05;
  const sources = [[vocals, voice], [backing, context.destination]].map(([buffer, to]) => {
    const source = Object.assign(context.createBufferSource(), { buffer, loop: true, loopEnd: LENGTH });
    source.connect(to);
    source.start(when, position);
    return source;
  });
  playing = { sources, at: when, from: position };
  show(true);
  requestAnimationFrame(function draw() {
    if (!playing || playing.sources !== sources) return;
    light(now());
    requestAnimationFrame(draw);
  });
}
drawStrings(at("strings"), () => ({ time: now(), playing: !!playing, singer: at("singer").value / 100, key: Number(wanted) }));

const show = (on) => {
  at("hero").classList.toggle("playing", on);
  at("play").setAttribute("aria-label", on ? "Pause" : "Play");
};
const begin = () => {
  at("problem").textContent = "";
  return start().catch(() => { at("problem").textContent = "The song could not be loaded. Check your connection, then press Play again."; });
};
const pause = () => { loading++; stop(); show(false); };

at("play").onclick = () => {
  if (playing) return pause();
  at("film").pause();
  void begin();
};
at("singer").oninput = ({ target }) => {
  at("level").textContent = target.value === "0" ? "off" : `${target.value}%`;
  target.style.setProperty("--fill", `${target.value}%`);
  voice?.gain.setTargetAtTime(target.value / 100, context.currentTime, 0.02);
};
document.querySelectorAll("[name=key]").forEach((radio) => { radio.onchange = () => { wanted = radio.value; if (playing) void begin(); }; });

const film = at("film");
film.addEventListener("play", () => { if (playing) pause(); });
const chapters = [...document.querySelectorAll("#chapters button")];
chapters.forEach((button) => { button.onclick = () => {
  const jump = () => { film.currentTime = Number(button.value); };
  if (film.readyState) jump(); else film.addEventListener("loadedmetadata", jump, { once: true });
  void film.play();
  film.scrollIntoView({ block: "nearest" });
}; });
film.addEventListener("timeupdate", () => {
  const current = chapters.findLastIndex((b) => film.currentTime >= Number(b.value));
  chapters.forEach((button, i) => {
    const start = Number(button.value), end = Number(chapters[i + 1]?.value ?? film.duration);
    button.style.setProperty("--p", `${Math.min(Math.max((film.currentTime - start) / (end - start), 0), 1) * 100}%`);
    if (i === current) button.setAttribute("aria-current", "true"); else button.removeAttribute("aria-current");
  });
});
