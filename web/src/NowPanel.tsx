import { t } from "@/lib/i18n";
import { X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Cover } from "@/components/Cover";
import { SingButton } from "@/components/Songs";
import { Button } from "@/components/ui/button";
import { useLatin } from "./useLatin";
import { api, type Line, type Lyrics, type Song } from "@/lib/api";
import { useApp, WORKING } from "@/lib/app";
import { player, usePlayerPart } from "@/lib/player";
import { lineText } from "@/lib/words";

export function NowPanel({ onClose }: { onClose: () => void }) {
  const { songs } = useApp();
  const [tab, setTab] = useState<"next" | "lyrics">("next");
  const id = usePlayerPart((s) => s.song?.id);
  const song = songs.find((s) => s.id === id);
  if (!song) return null;
  return (
    <aside aria-label={t("Now playing")} className="flex w-84 shrink-0 flex-col border-l border-line bg-side max-xl:fixed max-xl:top-0 max-xl:right-0 max-xl:bottom-22 max-xl:z-40 max-xl:shadow-2xl max-xl:shadow-black/30">
      <div className="flex items-center gap-5 px-4 pt-3 pb-3">
        <Button size="sm" variant="tab" aria-pressed={tab === "next"} onClick={() => setTab("next")}>{t("Up next")}</Button>
        <Button size="sm" variant="tab" aria-pressed={tab === "lyrics"} onClick={() => setTab("lyrics")}>{t("Lyrics")}</Button>
        <span className="flex-1" />
        <Button size="icon" aria-label={t("Close this panel")} onClick={onClose}><X size={20} /></Button>
      </div>
      {tab === "next" ? <UpNext song={song} /> : <SmallLyrics song={song} />}
    </aside>
  );
}

function UpNext({ song }: { song: Song }) {
  const { songs } = useApp();
  const queue = usePlayerPart((s) => s.queue);
  const rest = queue.slice(queue.findIndex((s) => s.id === song.id) + 1).filter((s) => songs.some((have) => have.id === s.id));
  return (
    <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-4">
      <Cover song={song} className="w-full" />
      <p className="font-bold mt-3 text-lg">{song.title}</p>
      <p className="mb-5 text-soft">{song.artist}</p>
      {rest.length === 0 ? <p className="text-sm text-soft">{t("Nothing after this. Choose Play next in any song’s menu.")}</p> : (
        <ol className="-mx-2">
          {rest.slice(0, 50).map((next) => (
            <li key={next.id}>
              <button type="button" className="flex w-full items-center gap-3 px-2 py-1.5 text-left hover:bg-raised" onClick={() => void player.open(next, queue)}>
                <Cover song={next} className="w-10" />
                <span className="min-w-0"><span className="block truncate font-medium">{next.title}</span><span className="block truncate text-sm text-soft">{next.artist}</span></span>
              </button>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

/** Lines appear a little early so the singer can read ahead. */
const LEAD_IN = 0.4;
export const lineAt = (lines: Line[], time: number, early = LEAD_IN) => lines.findLastIndex((line) => line.words[0]!.start - early <= time);
/** For following along. The player's clock moves every 0.25 s, so this only makes up for that. */
const CLOCK_STEP = 0.125;

function SmallLyrics({ song }: { song: Song }) {
  const [lyrics, setLyrics] = useState<Lyrics | null>(null);
  const current = usePlayerPart((s) => (lyrics ? lineAt(lyrics.lines, s.time, CLOCK_STEP) : -1));
  const latin = useLatin(song, lyrics);
  const active = useRef<HTMLLIElement>(null);
  const { attempt } = useApp();
  useEffect(() => {
    setLyrics(null);
    void attempt(api.lyrics(song.id), setLyrics);
  }, [song.id, song.status]);
  useEffect(() => void active.current?.scrollIntoView({ block: "center", behavior: "smooth" }), [current]);

  if (song.status !== "ready") {
    return (
      <div className="space-y-3 px-4 py-2">
        <p className="text-soft">{WORKING[song.status] ? t("The words are being written down. They appear here when the song is ready, usually in two or three minutes.") : t("This song has no lyrics yet. Song Toolbox can write them down and separate the voice.")}</p>
        <SingButton song={song} />
      </div>
    );
  }
  if (lyrics?.lines.length === 0) return <p className="px-4 py-2 text-soft">{t("No words were heard in this song. Choose Sing, then Edit lyrics, to paste them.")}</p>;
  return (
    <ol className="min-h-0 flex-1 overflow-y-auto px-2 pb-[30vh] text-base leading-snug font-medium">
      {lyrics?.lines.map((line, i) => (
        <li key={i} ref={i === current ? active : null} aria-current={i === current || undefined}>
          <button type="button" className={`w-full px-2 py-1.5 text-left hover:bg-raised ${i === current ? "text-accent" : "text-soft"}`} onClick={() => player.seek(line.words[0]!.start)}>
            {lineText(line.words)}
            {latin.lines?.[i] && <span className="block text-sm font-normal">{latin.lines[i].map((word) => word.text).join(" ")}</span>}
          </button>
        </li>
      ))}
    </ol>
  );
}
