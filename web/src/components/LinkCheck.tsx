import { t } from "@/lib/i18n";
import { useEffect, useRef, useState } from "react";
import type { Video } from "@/lib/api";
import { EMBEDS } from "@/lib/embeds";
import { useEmbed } from "@/useEmbed";

type Props = { title: string; video: Video; onDone: (result: "fine" | "refused") => void };

/** Loads the player without starting it, to learn whether the owner lets it play here. YouTube's rules ask for a visible player of at least 200 by 200 pixels. */
export function LinkCheck({ title, video, onDone }: Props) {
  const service = EMBEDS[video.service];
  const [loaded, setLoaded] = useState(false);
  const done = useRef(onDone);
  useEffect(() => { done.current = onDone; });
  const { frame, greet } = useEmbed(service, { onChange: (state) => { if (state === "refused") onDone("refused"); } });
  useEffect(() => {
    const timer = setTimeout(() => done.current("fine"), loaded ? 4000 : 20_000);
    return () => clearTimeout(timer);
  }, [loaded]);
  return (
    <div className="mt-4 flex flex-wrap items-center gap-4">
      <iframe ref={frame} title={t("{0} on {1}", title, service.name)} src={service.src(new URL(video.url), false)} onLoad={() => { greet(); setLoaded(true); }} allow="encrypted-media" referrerPolicy="strict-origin-when-cross-origin" className="h-52 w-80 bg-black" />
      <p role="status" className="min-w-0 flex-1 basis-40 text-sm text-soft">{t("Checking that “{0}” may play here…", title)}</p>
    </div>
  );
}
