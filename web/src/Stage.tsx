import { ChevronDown, Circle, Expand, Pause, Play, Shrink, SkipBack, SkipForward, Square } from "lucide-react";
import { memo, useEffect, useRef, useState } from "react";
import { Cover } from "@/components/Cover";
import { SingButton } from "@/components/Songs";
import { Button } from "@/components/ui/button";
import { Range } from "@/components/ui/slider";
import { api, clock, type Line, type Lyrics, type Song } from "@/lib/api";
import { useApp } from "@/lib/app";
import { player, usePlayer } from "@/lib/player";
import { LyricsPanel } from "./LyricsPanel";
import { lineAt } from "./NowPanel";
import { Tuning } from "./Tuning";
import { useTake } from "./useTake";

type Props = { song: Song; singer: string; onClose: () => void };

export function Stage({ song, singer, onClose }: Props) {
  const { singers, singNext } = useApp();
  const next = singers[0];
  const state = usePlayer();
  const [lyrics, setLyrics] = useState<Lyrics | null>(null);
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [full, setFull] = useState(Boolean(document.fullscreenElement));

  useEffect(() => {
    api.lyrics(song.id).then(setLyrics, (e: Error) => setError(e.message));
  }, [song.id, song.status]);
  useEffect(() => {
    const update = () => setFull(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", update);
    return () => document.removeEventListener("fullscreenchange", update);
  }, []);

  const playing = state.phase === "playing";
  const take = useTake(song, singer);
  const recording = take.state === "recording";
  const busy = take.state !== "idle";
  const idle = state.phase === "loading" || state.phase === "idle";
  const ready = song.status === "ready";
  const atStart = ready && state.phase === "paused" && state.time === 0 && !(state.ended && next) && !busy && !editing;
  const close = () => {
    if (document.fullscreenElement) void document.exitFullscreen();
    onClose();
  };
  return (
    <section aria-label="Big player" className="stage fixed inset-0 z-40 flex flex-col bg-page">
      <header className="flex items-center gap-3 px-3 py-2.5 sm:px-6">
        <Button size="icon" aria-label="Make the player small" title="Make the player small" disabled={busy && take.state !== "unsaved"} onClick={close}><ChevronDown /></Button>
        <Cover song={song} className="w-11" />
        <h1 className="min-w-0 flex-1 leading-tight"><span className="block truncate text-lg font-bold">{song.title}</span> <span className="block truncate text-soft">{singer ? `sung by ${singer}` : song.artist}</span></h1>
        {next && <Button className="max-sm:hidden" disabled={busy} onClick={singNext}>Next: {next.singer || next.title}</Button>}
        {ready && <Button variant="outline" disabled={busy} onClick={() => setEditing(!editing)}>{editing ? "Close editor" : "Edit lyrics"}</Button>}
        <Button size="icon" aria-label={full ? "Leave full screen" : "Full screen"} title={full ? "Leave full screen" : "Full screen"} onClick={() => void (full ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => {})}>
          {full ? <Shrink size={20} /> : <Expand size={20} />}
        </Button>
      </header>

      {(take.note || recording) && (
        <p role="status" className="flex flex-wrap items-center gap-3 bg-raised px-4 py-2 sm:px-6">
          {recording ? "Recording. Wear headphones, so only your voice is recorded." : take.note}
          {take.state === "unsaved" && <Button size="sm" variant="outline" onClick={() => void take.retry()}>Try saving again</Button>}
        </p>
      )}
      {state.ended && next && !busy && !editing && (
        <div className="flex flex-wrap items-center gap-x-6 gap-y-3 bg-side px-5 py-6 sm:px-10">
          <p className="flex-1 basis-60 font-bold text-2xl">Next up: {next.singer && `${next.singer}, `}{next.title}</p>
          <Button size="lg" variant="primary" onClick={singNext}>Start</Button>
        </div>
      )}

      <div className="flex min-h-0 flex-1 flex-col md:flex-row">
        <div className={`min-h-0 flex-1 ${editing ? "max-md:hidden" : ""}`}>
          {(error ?? state.error) && <p role="alert" className="p-6">{error ?? state.error}</p>}
          {atStart && (
            <div className="flex h-full flex-col justify-center gap-8 px-6 sm:px-14">
              <div>
                <p className="font-bold text-[clamp(2.25rem,5vw,4.5rem)] leading-[1.05] wrap-anywhere">{song.title}</p>
                <p className="mt-3 text-xl text-soft">{singer ? `${singer}, it’s your turn` : song.artist}</p>
              </div>
              <div className="flex flex-wrap gap-3">
                <Button size="lg" variant="primary" onClick={() => player.toggle()}>Start singing</Button>
                <Button size="lg" variant="outline" onClick={() => void take.begin()}>Start and record</Button>
              </div>
            </div>
          )}
          {!atStart && lyrics && lyrics.lines.length > 0 && <Words lines={lyrics.lines} playing={playing} />}
          {ready && !atStart && lyrics?.lines.length === 0 && <p className="p-6 text-2xl">No words were heard in this song. Paste the lyrics if it has some.</p>}
          {!ready && (
            <div className="grid h-full place-items-center p-6 text-center">
              <div className="flex flex-col items-center gap-5">
                <Cover song={song} className="w-[min(40vh,60vw)]" />
                <p className="max-w-md text-xl">To sing this, Song Toolbox first separates the voice and writes down the words.</p>
                <SingButton song={song} />
              </div>
            </div>
          )}
        </div>
        {editing && lyrics && <LyricsPanel song={song} lyrics={lyrics} onChange={setLyrics} />}
      </div>

      <footer className="bg-side px-4 py-3 sm:px-6">
        <div className="flex items-center gap-2 tabular-nums">
          {state.queue.length > 1 && <Button size="icon" aria-label="Previous song" disabled={busy} onClick={() => player.skip(-1)}><SkipBack size={20} className="fill-current" /></Button>}
          <Button variant="primary" size="icon" className="h-12 w-12 rounded-full!" aria-label={playing ? "Pause" : "Play"} disabled={idle || busy} onClick={() => player.toggle()}>
            {playing ? <Pause className="fill-current" /> : <Play className="ml-0.5 fill-current" />}
          </Button>
          {state.queue.length > 1 && <Button size="icon" aria-label="Next song" disabled={busy} onClick={() => player.skip(1)}><SkipForward size={20} className="fill-current" /></Button>}
          <span className="w-11 text-right text-sm">{state.phase === "loading" ? "…" : clock(state.time)}</span>
          <Range aria-label="Position" className="min-w-0 flex-1" min={0} max={song.duration} step={0.1} disabled={recording} value={state.time} onChange={(to) => player.seek(to)} />
          <span className="w-11 text-sm">{clock(song.duration)}</span>
          {recording ? (
            <Button variant="primary" onClick={() => void take.stop()}><Square size={16} fill="currentColor" /> Stop</Button>
          ) : (
            <Button variant="outline" disabled={idle || busy || !ready} onClick={() => void take.begin()}><Circle size={16} fill="currentColor" /> {take.state === "saving" ? "Saving…" : "Record"}</Button>
          )}
        </div>
        <Tuning song={song} disabled={busy} className="mt-2 grid grid-cols-1 gap-x-8 gap-y-2 sm:grid-cols-3" />
      </footer>
    </section>
  );
}

/** Breaks longer than this many seconds get a countdown. */
const LONG_BREAK = 5;

function Words({ lines, playing }: { lines: Line[]; playing: boolean }) {
  const { time: stored, loop } = usePlayer();
  const [time, setTime] = useState(stored);
  useEffect(() => {
    if (!playing) return setTime(stored);
    let frame = requestAnimationFrame(function draw() {
      setTime(player.now);
      frame = requestAnimationFrame(draw);
    });
    return () => cancelAnimationFrame(frame);
  }, [playing, playing ? null : stored]);

  const current = lineAt(lines, time);
  const list = useRef<HTMLOListElement>(null);
  const before = current < 0;
  useEffect(() => { if (before) list.current?.scrollTo(0, 0); }, [before]);
  const following = lines.find((line) => line.words[0]!.start > time);
  const left = following ? following.words[0]!.start - time : 0;
  const silence = following ? following.words[0]!.start - (lines[lines.indexOf(following) - 1]?.words.at(-1)?.end ?? 0) : 0;
  const singing = lines[current]?.words.some((word) => word.end > time) && current >= 0 && time >= lines[current]!.words[0]!.start;
  const wait = playing && !singing && silence > LONG_BREAK && left > 0.5 ? Math.ceil(left) : null;
  return (
    <div className="@container-size relative h-full">
      {wait !== null && <p className="font-bold absolute right-6 bottom-6 z-10 rounded-md bg-raised px-3 py-1.5 text-2xl tabular-nums">{wait}</p>}
      <ol ref={list} className="font-bold h-full overflow-y-auto scroll-smooth px-5 py-[30cqh] text-[clamp(1.75rem,4.6vw,3.75rem)] leading-[1.15] sm:px-14">
      {lines.map((line, i) => (
        <LineView key={i} line={line} time={i === current ? time : i < current ? Infinity : -1} current={i === current} looped={loop?.start === line.words[0]!.start} />
      ))}
      </ol>
    </div>
  );
}

type LineProps = { line: Line; time: number; current: boolean; looped: boolean };

const LineView = memo(function LineView({ line, time, current, looped }: LineProps) {
  const ref = useRef<HTMLLIElement>(null);
  useEffect(() => {
    if (current) ref.current?.scrollIntoView({ block: "center" });
  }, [current]);
  const start = line.words[0]!.start;
  const end = line.words.at(-1)!.end;
  return (
    <li ref={ref} aria-current={current || undefined} className={`group flex items-baseline gap-4 py-[0.22em] ${current ? "" : "text-white/40"}`}>
      <button type="button" className="text-left" onClick={() => player.seek(start)}>
        {line.words.map((word, i) => {
          const done = Math.min(Math.max((time - word.start) / Math.max(word.end - word.start, 0.05), 0), 1);
          return (
            <span key={i} className={current ? "wipe" : ""} style={current ? ({ "--p": `${done * 100}%` } as React.CSSProperties) : undefined}>
              {word.text}{" "}
            </span>
          );
        })}
      </button>
      <Button size="sm" variant="outline" className={looped ? "text-accent" : "opacity-0 group-hover:opacity-100 focus-visible:opacity-100"} onClick={() => player.setLoop(looped ? null : { start, end: end + 0.3 })}>
        {looped ? "Stop repeating" : "Repeat line"}
      </Button>
    </li>
  );
});
