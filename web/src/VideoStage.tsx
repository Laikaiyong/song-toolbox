import { ChevronDown } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import type { QueueEntry, Video } from "@/lib/api";
import { useApp } from "@/lib/app";
import { EMBEDS } from "@/lib/embeds";

type Props = { entry: QueueEntry; video: Video; onClose: () => void };

/** Plays a link in the service's own player. Their rules forbid covering or changing it, so everything else sits around it. */
export function VideoStage({ entry, video, onClose }: Props) {
  const { singers, singNext, addMusic } = useApp();
  const next = singers[0];
  const service = EMBEDS[video.service];
  const frame = useRef<HTMLIFrameElement>(null);
  const [ended, setEnded] = useState(false);

  const greet = () => frame.current?.contentWindow?.postMessage(JSON.stringify(service.hello), service.origin);
  useEffect(() => {
    const hear = (event: MessageEvent) => {
      if (event.source !== frame.current?.contentWindow || event.origin !== service.origin) return;
      let message;
      try { message = typeof event.data === "string" ? JSON.parse(event.data) : event.data; } catch { return; }
      if (message?.event === "ready" || message?.method === "ready") greet();
      if (message && service.ended(message)) setEnded(true);
    };
    addEventListener("message", hear);
    return () => removeEventListener("message", hear);
  }, [service]);

  return (
    <section aria-label="Big player" className="stage fixed inset-0 z-40 flex flex-col bg-page">
      <header className="flex items-center gap-3 px-3 py-2.5 sm:px-6">
        <Button size="icon" aria-label="Close" title="Close" onClick={onClose}><ChevronDown /></Button>
        <h1 className="min-w-0 flex-1 leading-tight"><span className="block truncate text-lg font-bold">{entry.title}</span> <span className="block truncate text-soft">{entry.singer ? `sung by ${entry.singer}` : entry.artist}</span></h1>
        {next && !ended && <Button onClick={singNext}>Next: {next.singer || next.title}</Button>}
        <a className="px-2 text-sm text-soft underline hover:text-text" href={video.url} target="_blank" rel="noreferrer">Open on {service.name}</a>
      </header>

      {ended && next && (
        <div className="flex flex-wrap items-center gap-x-6 gap-y-3 bg-side px-5 py-4 sm:px-10">
          <p className="flex-1 basis-60 text-2xl font-bold">Next up: {next.singer && `${next.singer}, `}{next.title}</p>
          <Button size="lg" variant="primary" onClick={singNext}>Start</Button>
        </div>
      )}

      <iframe
        ref={frame}
        title={`${entry.title} on ${service.name}`}
        src={service.src(new URL(video.url))}
        onLoad={greet}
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
