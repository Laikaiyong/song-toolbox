import { ChevronDown } from "lucide-react";
import { useState } from "react";
import { KaraokeSearch } from "@/components/KaraokeSearch";
import { Button } from "@/components/ui/button";
import type { QueueEntry, Video } from "@/lib/api";
import { useApp } from "@/lib/app";
import { EMBEDS } from "@/lib/embeds";
import { useEmbed } from "@/useEmbed";

type Props = { entry: QueueEntry; video: Video; onClose: () => void };

/** Plays a link in the service's own player. Their rules forbid covering or changing it, so everything else sits around it. */
export function VideoStage({ entry, video, onClose }: Props) {
  const { singers, singNext, addMusic } = useApp();
  const next = singers[0];
  const service = EMBEDS[video.service];
  const [state, setState] = useState<"ended" | "refused" | null>(null);
  const embed = useEmbed(service, setState);

  return (
    <section aria-label="Big player" className="stage fixed inset-0 z-40 flex flex-col bg-page">
      <header className="flex items-center gap-3 px-3 py-2.5 sm:px-6">
        <Button size="icon" aria-label="Close" title="Close" onClick={onClose}><ChevronDown /></Button>
        <h1 className="min-w-0 flex-1 leading-tight"><span className="block truncate text-lg font-bold">{entry.title}</span> <span className="block truncate text-soft">{entry.singer ? `sung by ${entry.singer}` : entry.artist}</span></h1>
        {next && !state && <Button onClick={singNext}>Next: {next.singer || next.title}</Button>}
        <a className="px-2 text-sm text-soft underline hover:text-text" href={video.url} target="_blank" rel="noreferrer">Open on {service.name}</a>
      </header>

      {state === "refused" && (
        <div role="alert" className="flex flex-wrap items-center gap-x-6 gap-y-3 bg-side px-5 py-4 sm:px-10">
          <p className="flex-1 basis-80"><span className="font-semibold">The owner only lets this play on {service.name}.</span> <span className="text-soft">Karaoke versions often play here.</span></p>
          <KaraokeSearch song={entry.title} />
        </div>
      )}

      {state && next && (
        <div className="flex flex-wrap items-center gap-x-6 gap-y-3 bg-side px-5 py-4 sm:px-10">
          <p className="flex-1 basis-60 text-2xl font-bold">Next up: {next.singer && `${next.singer}, `}{next.title}</p>
          <Button size="lg" variant="primary" onClick={singNext}>Start</Button>
        </div>
      )}

      <iframe
        ref={embed.frame}
        title={`${entry.title} on ${service.name}`}
        src={service.src(new URL(video.url), true)}
        onLoad={embed.greet}
        allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
        referrerPolicy="strict-origin-when-cross-origin"
        className="min-h-68 w-full flex-1 bg-black"
      />

      <footer className="flex flex-wrap items-center gap-x-6 gap-y-3 bg-side px-5 py-4 sm:px-10">
        <p className="flex-1 basis-80"><span className="font-semibold">Have this song as a file?</span> <span className="text-soft">Then you can also change its key, turn the singer down, follow the words and record yourself.</span></p>
        <Button variant="secondary" onClick={() => { onClose(); addMusic(); }}>Add the file</Button>
      </footer>
    </section>
  );
}
