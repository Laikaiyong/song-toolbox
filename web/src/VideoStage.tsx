import { t } from "@/lib/i18n";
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
    <section aria-label={t("Big player")} className="stage fixed inset-0 z-40 flex flex-col bg-page">
      <header className="flex items-center gap-3 px-3 py-2.5 sm:px-6">
        <Button size="icon" aria-label={t("Close")} title={t("Close")} disabled={busy && take.state !== "unsaved"} onClick={onClose}><ChevronDown /></Button>
        <h1 className="min-w-0 flex-1 leading-tight"><span className="block truncate text-lg font-bold">{entry.title}</span> <span className="block truncate text-soft">{entry.singer ? t("sung by {0}", entry.singer) : entry.artist}</span></h1>
        {next && !state && <Button className="max-sm:hidden" disabled={busy} onClick={singNext}>{t("Next: {0}", next.singer || next.title)}</Button>}
        <a className="px-2 text-sm text-soft underline hover:text-text" href={video.url} target="_blank" rel="noreferrer">{t("Open on {0}", service.name)}</a>
      </header>
      <TakeNote take={take} />

      {state === "refused" && (
        <div role="alert" className="flex flex-wrap items-center gap-x-6 gap-y-3 bg-side px-5 py-4 sm:px-10">
          <p className="flex-1 basis-80"><span className="font-semibold">{t("The owner only lets this play on {0}.", service.name)}</span> <span className="text-soft">{t("Karaoke versions often play here.")}</span></p>
          <KaraokeSearch song={entry.title} />
        </div>
      )}

      {state && next && !busy && (
        <div className="flex flex-wrap items-center gap-x-6 gap-y-3 bg-side px-5 py-4 sm:px-10">
          <p className="flex-1 basis-60 text-2xl font-bold">{t("Next up: {0}", [next.singer, next.title].filter(Boolean).join(", "))}</p>
          <Button size="lg" variant="primary" onClick={singNext}>{t("Start")}</Button>
        </div>
      )}

      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        <iframe
          ref={embed.frame}
          title={t("{0} on {1}", entry.title, service.name)}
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
              <label className="flex items-center gap-2">{t("Speed")}
                <Select className="w-24!" value={speed} disabled={busy} onChange={(e) => embed.command("setPlaybackRate", Number(e.target.value))}>
                  {(SPEEDS.includes(speed) ? SPEEDS : [...SPEEDS, speed].sort((a, b) => a - b)).map((s) => <option key={s} value={s}>{Math.round(s * 100)}%</option>)}
                </Select>
              </label>
              <div className="flex items-center gap-2 tabular-nums">
                {!part && <Button variant="outline" onClick={() => setPart({ from: now.current, to: null })}>{t("Repeat from here")}</Button>}
                {part && !part.to && <Button variant="primary" disabled={second < part.from + 1} onClick={() => { setPart({ ...part, to: now.current }); again(part.from); }}>{t("Repeat {0} to here", clock(part.from))}</Button>}
                {part?.to && <span>{t("Repeating {0} to {1}", clock(part.from), clock(part.to))}</span>}
                {part && <Button variant="outline" onClick={() => setPart(null)}>{part.to ? t("Stop repeating") : t("Cancel")}</Button>}
              </div>
            </>
          )}
          <Button variant="outline" aria-pressed={showWords} onClick={() => setShowWords(!showWords)}>{showWords ? t("Hide words") : words ? t("Show words") : t("Add words")}</Button>
          <span className="flex-1" />
          <RecordButton take={take} disabled={state === "refused"} />
        </div>
        <p className="mt-3 text-sm text-soft">{t("Only your voice is recorded, not the video. The key and the singer can only be changed in a song you have as a file.")}{" "}<button type="button" className="underline hover:text-text disabled:opacity-45" disabled={busy} onClick={() => { onClose(); addMusic(); }}>{t("Add the song as a file")}</button></p>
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
        <Button size="sm" className="mt-2 self-start" onClick={() => setEditing(true)}>{t("Change the words")}</Button>
      </div>
    );
  }
  return (
    <form className={shape} onSubmit={(e) => { e.preventDefault(); onSave(draft.trim()); setEditing(!draft.trim()); }}>
      <Textarea aria-label={t("Words")} placeholder={t("Paste the words here. They stay on this computer.")} className="min-h-24 flex-1 resize-none" maxLength={50_000} value={draft} onChange={(e) => setDraft(e.target.value)} />
      <Button type="submit" variant="primary" className="mt-3 self-start" disabled={draft.trim() === words}>{t("Save")}</Button>
    </form>
  );
}
