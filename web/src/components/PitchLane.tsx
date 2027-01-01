import { useEffect, useRef } from "react";
import { t } from "@/lib/i18n";
import type { Mic } from "@/lib/mic";
import { player } from "@/lib/player";
import { Score } from "@/lib/score";

const BEHIND = 2;
const AHEAD = 5;
/** The time from a sound reaching the microphone to its pitch being known. */
const LAG = 0.05;
const READ_EVERY = 50;

type Props = { mic: Mic; score: Score; semitones: number; onPoints: (points: number | null) => void };

/** The tune as bars that move past a line, and the singer's own voice as a trail. */
export function PitchLane({ mic, score, semitones, onPoints }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const paper = canvas.current!;
    const pen = paper.getContext("2d")!;
    const style = getComputedStyle(paper);
    const [accent, soft, text] = ["--color-accent", "--color-soft", "--color-text"].map((name) => style.getPropertyValue(name)) as [string, string, string];
    const tones = score.notes.map((note) => note[2]);
    const low = Math.min(...tones) - 2;
    const high = Math.max(...tones) + 2;
    let trail: { time: number; midi: number }[] = [];

    const read = setInterval(() => {
      if (player.state.phase !== "playing") return;
      const time = player.now - LAG * player.state.rate;
      if (trail.length && time < trail.at(-1)!.time) trail = [];
      const heard = mic.pitch;
      // The song may be played in another key, and the tune is kept in the original one.
      const midi = heard === null ? null : heard - semitones;
      score.hear(time, midi);
      onPoints(score.points);
      if (midi === null) return;
      const near = score.notes.find(([, end]) => end > time - 0.1)?.[2] ?? (low + high) / 2;
      trail.push({ time, midi: midi + 12 * Math.round((near - midi) / 12) });
      trail = trail.filter((dot) => dot.time > time - BEHIND);
    }, READ_EVERY);

    let frame = requestAnimationFrame(function draw() {
      frame = requestAnimationFrame(draw);
      const scale = devicePixelRatio;
      const width = paper.clientWidth;
      const height = paper.clientHeight;
      if (paper.width !== width * scale || paper.height !== height * scale) { paper.width = width * scale; paper.height = height * scale; }
      pen.setTransform(scale, 0, 0, scale, 0, 0);
      pen.clearRect(0, 0, width, height);
      const now = player.now;
      const x = (time: number) => ((time - now + BEHIND) / (BEHIND + AHEAD)) * width;
      const row = height / (high - low);
      const y = (midi: number) => (high - midi) * row;
      const thick = Math.min(Math.max(row, 4), 12);
      score.notes.forEach(([start, end, midi], i) => {
        if (end < now - BEHIND || start > now + AHEAD) return;
        pen.fillStyle = score.isHit(i) ? accent : soft;
        pen.globalAlpha = score.isHit(i) || end > now ? 1 : 0.45;
        pen.beginPath();
        pen.roundRect(x(start), y(midi) - thick / 2, Math.max(x(end) - x(start) - 1, 3), thick, thick / 2);
        pen.fill();
      });
      pen.globalAlpha = 0.5;
      pen.fillStyle = text;
      pen.fillRect(x(now), 0, 1, height);
      pen.globalAlpha = 1;
      for (const dot of trail) {
        pen.beginPath();
        pen.arc(x(dot.time), Math.min(Math.max(y(dot.midi), 3), height - 3), 3, 0, 7);
        pen.fill();
      }
    });
    return () => { clearInterval(read); cancelAnimationFrame(frame); };
  }, [mic, score, semitones]);
  return <canvas ref={canvas} role="img" aria-label={t("The tune, and your own pitch")} className="h-28 w-full" />;
}
