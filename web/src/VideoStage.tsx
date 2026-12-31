import { ChevronDown } from "lucide-react";
import { useRef, useState } from "react";
import { KaraokeSearch } from "@/components/KaraokeSearch";
import { RecordButton, TakeNote } from "@/components/TakeNote";
import { Button } from "@/components/ui/button";
import { Select, Textarea } from "@/components/ui/input";
import { clock, type QueueEntry, type Video } from "@/lib/api";
import { useApp } from "@/lib/app";
import { audioContext } from "@/lib/deck";
import { EMBEDS, SPEEDS } from "@/lib/embeds";
import { useEmbed } from "@/useEmbed";
import { useSaved } from "@/useSaved";
import { useTake } from "@/useTake";

type Props = { entry: QueueEntry; video: Video; onClose: () => void };
type Part = { from: number; to: number | null };

/** Plays a link in the service's own player. Their rules forbid covering or changing it, so everything else sits around it. */
export function VideoStage({ entry, video, onClose }: Props) {
  const { singers, singNext, addMusic } = useApp();
  const next = singers[0];
  const service = EMBEDS[video.service];
  const practice = Boolean(service.report);
  const [state, setState] = useState<"ended" | "refused" | null>(null);
  const [speed, setSpeed] = useState(1);
  const [part, setPart] = useState<Part | null>(null);
  const [second, setSecond] = useState(0);
  const now = useRef(0);
  const [words, setWords] = useSaved(`words ${video.url}`, "");
  const [showWords, setShowWords] = useState(Boolean(words));

  const again = (from: number) => { embed.command("seekTo", from, true); embed.command("playVideo"); };
  const embed = useEmbed(service, {
    onChange: (change) => {
      if (change === "ended" && part?.to) return again(part.from);
      if (change === "ended") void take.stop();
      setState(change);
    },
    onReport: ({ time, speed: reported, playing }) => {
      if (reported) setSpeed(reported);
      if (playing) setState((last) => (last === "ended" ? null : last));
      if (time === undefined) return;
      now.current = time;
      setSecond(Math.floor(time));
      if (part?.to && time >= part.to) again(part.from);
    },
  });
  const take = useTake({
    begin: () => {
      if (practice) embed.command("playVideo");
      return { began: audioContext().currentTime, start: now.current };
    },
    end: () => ({ video: { link: video.url, title: entry.title, artist: entry.artist }, singer: entry.singer, rate: speed, semitones: 0 }),
  });
  const busy = take.state !== "idle";

  return (
    <section aria-label="Big player" className="stage fixed inset-0 z-40 flex flex-col bg-page">
      <header className="flex items-center gap-3 px-3 py-2.5 sm:px-6">
        <Button size="icon" aria-label="Close" title="Close" disabled={busy && take.state !== "unsaved"} onClick={onClose}><ChevronDown /></Button>
        <h1 className="min-w-0 flex-1 leading-tight"><span className="block truncate text-lg font-bold">{entry.title}</span> <span className="block truncate text-soft">{entry.singer ? `sung by ${entry.singer}` : entry.artist}</span></h1>
        {next && !state && <Button className="max-sm:hidden" disabled={busy} onClick={singNext}>Next: {next.singer || next.title}</Button>}
        <a className="px-2 text-sm text-soft underline hover:text-text" href={video.url} target="_blank" rel="noreferrer">Open on {service.name}</a>
      </header>
      <TakeNote take={take} />

      {state === "refused" && (
        <div role="alert" className="flex flex-wrap items-center gap-x-6 gap-y-3 bg-side px-5 py-4 sm:px-10">
          <p className="flex-1 basis-80"><span className="font-semibold">The owner only lets this play on {service.name}.</span> <span className="text-soft">Karaoke versions often play here.</span></p>
          <KaraokeSearch song={entry.title} />
        </div>
      )}

      {state && next && !busy && (
        <div className="flex flex-wrap items-center gap-x-6 gap-y-3 bg-side px-5 py-4 sm:px-10">
          <p className="flex-1 basis-60 text-2xl font-bold">Next up: {next.singer && `${next.singer}, `}{next.title}</p>
          <Button size="lg" variant="primary" onClick={singNext}>Start</Button>
        </div>
      )}

      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        <iframe
          ref={embed.frame}
          title={`${entry.title} on ${service.name}`}
          src={service.src(new URL(video.url), true)}
          onLoad={embed.greet}
          allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
          referrerPolicy="strict-origin-when-cross-origin"
          className="min-h-52 min-w-0 flex-1 bg-black"
        />
        {showWords && <Words words={words} onSave={setWords} />}
      </div>

      <footer className="bg-side px-4 py-3 sm:px-6">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
          {practice && (
            <>
              <label className="flex items-center gap-2">Speed
                <Select className="w-24!" value={speed} disabled={busy} onChange={(e) => embed.command("setPlaybackRate", Number(e.target.value))}>
                  {(SPEEDS.includes(speed) ? SPEEDS : [...SPEEDS, speed].sort((a, b) => a - b)).map((s) => <option key={s} value={s}>{Math.round(s * 100)}%</option>)}
                </Select>
              </label>
              <div className="flex items-center gap-2 tabular-nums">
                {!part && <Button variant="outline" onClick={() => setPart({ from: now.current, to: null })}>Repeat from here</Button>}
                {part && !part.to && <Button variant="primary" disabled={second < part.from + 1} onClick={() => { setPart({ ...part, to: now.current }); again(part.from); }}>Repeat {clock(part.from)} to here</Button>}
                {part?.to && <span>Repeating {clock(part.from)} to {clock(part.to)}</span>}
                {part && <Button variant="outline" onClick={() => setPart(null)}>{part.to ? "Stop repeating" : "Cancel"}</Button>}
              </div>
            </>
          )}
          <Button variant="outline" aria-pressed={showWords} onClick={() => setShowWords(!showWords)}>{showWords ? "Hide words" : words ? "Show words" : "Add words"}</Button>
          <span className="flex-1" />
          <RecordButton take={take} disabled={state === "refused"} />
        </div>
        <p className="mt-3 text-sm text-soft">Only your voice is recorded, not the video. To change the key or turn the singer down, <button type="button" className="underline hover:text-text disabled:opacity-45" disabled={busy} onClick={() => { onClose(); addMusic(); }}>add the song as a file</button>.</p>
      </footer>
    </section>
  );
}

function Words({ words, onSave }: { words: string; onSave: (words: string) => void }) {
  const [editing, setEditing] = useState(!words);
  const [draft, setDraft] = useState(words);
  const shape = "flex min-h-0 flex-col p-4 max-lg:flex-1 lg:w-96";
  if (!editing) {
    return (
      <div className={shape}>
        <p tabIndex={0} className="min-h-0 flex-1 overflow-y-auto text-2xl leading-snug font-bold whitespace-pre-wrap">{words}</p>
        <Button size="sm" className="mt-2 self-start" onClick={() => setEditing(true)}>Change the words</Button>
      </div>
    );
  }
  return (
    <form className={shape} onSubmit={(e) => { e.preventDefault(); onSave(draft.trim()); setEditing(!draft.trim()); }}>
      <Textarea aria-label="Words" placeholder="Paste the words here. They stay on this computer." className="min-h-24 flex-1 resize-none" maxLength={50_000} value={draft} onChange={(e) => setDraft(e.target.value)} />
      <Button type="submit" variant="primary" className="mt-3 self-start" disabled={draft.trim() === words}>Save</Button>
    </form>
  );
}
