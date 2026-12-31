import { X } from "lucide-react";
import { useState } from "react";
import { BuySong } from "@/components/BuySong";
import { KaraokeSearch } from "@/components/KaraokeSearch";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { api, type Playlist, type WantedSong } from "@/lib/api";
import { useApp } from "@/lib/app";
import { EMBEDS } from "@/lib/embeds";

const PAGE = 100;

/** Songs named in a playlist from another app that have no file here yet. */
export function Wanted({ playlist }: { playlist: Playlist }) {
  const { addMusic } = useApp();
  const [shown, setShown] = useState(PAGE);
  const left = playlist.wanted.length - shown;
  return (
    <section className="mt-10">
      <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold">Not here yet <span className="font-normal text-soft tabular-nums">{playlist.wanted.length.toLocaleString()}</span></h2>
          <p className="mt-1 max-w-xl text-soft">Add the file and the song moves up by itself, ready for your key, your voice and your mixes. No file? Buy it, or sing it from a karaoke video.</p>
        </div>
        <Button variant="secondary" onClick={addMusic}>Add files</Button>
      </div>
      <ul className="divide-y divide-line border-y border-line">
        {playlist.wanted.slice(0, shown).map((song) => <Row key={song.id} playlist={playlist} song={song} />)}
      </ul>
      {left > 0 && <Button variant="outline" className="mt-4" onClick={() => setShown(shown + PAGE)}>Show {Math.min(left, PAGE)} more</Button>}
    </section>
  );
}

function Row({ playlist, song }: { playlist: Playlist; song: WantedSong }) {
  const { attempt, setPlaylists, setSingers, say } = useApp();
  const [open, setOpen] = useState<"buy" | "karaoke" | null>(null);
  const toggle = (panel: "buy" | "karaoke") => setOpen(open === panel ? null : panel);
  const [link, setLink] = useState("");
  const [busy, setBusy] = useState(false);
  const run = <T,>(work: Promise<T>, then: (result: T) => void) => { setBusy(true); void attempt(work, then).then(() => setBusy(false)); };

  return (
    <li className="py-2">
      <div className="flex items-center gap-2">
        <p className="min-w-0 flex-1">
          <span className="block truncate font-medium" title={song.title}>{song.title}</span>
          <span className="block truncate text-sm text-soft">{song.artist}{song.video && `${song.artist && ", "}karaoke on ${EMBEDS[song.video.service].name}`}</span>
        </p>
        <Button size="sm" variant="outline" aria-expanded={open === "buy"} aria-label={`Buy ${song.title}`} onClick={() => toggle("buy")}>Buy</Button>
        {song.video ? (
          <Button size="sm" variant="secondary" disabled={busy} onClick={() => run(api.joinQueue({ link: song.video!.url }), (queue) => { setSingers(queue); say(`${song.title} is in the sing queue.`); })}>Add to queue</Button>
        ) : (
          <Button size="sm" variant="outline" aria-expanded={open === "karaoke"} onClick={() => toggle("karaoke")}>Find karaoke</Button>
        )}
        <Button size="icon" aria-label={`Take ${song.title} off this list`} title="Take off this list" disabled={busy} onClick={() => run(api.dropWanted(playlist.id, song.id), setPlaylists)}><X size={18} /></Button>
      </div>
      {open === "buy" && <BuySong title={song.title} artist={song.artist} onOpen={(title, artist) => void attempt(api.soldAs(playlist.id, song.id, title, artist))} />}
      {open === "karaoke" && !song.video && (
        <form className="mt-2 mb-1 flex flex-wrap items-center gap-2" onSubmit={(e) => { e.preventDefault(); run(api.linkWanted(playlist.id, song.id, link), setPlaylists); }}>
          <KaraokeSearch song={`${song.artist} ${song.title}`.trim()}>Search YouTube</KaraokeSearch>
          <Input aria-label={`Karaoke link for ${song.title}`} inputMode="url" placeholder="then paste the link" maxLength={500} className="min-w-0 flex-1 basis-56" value={link} onChange={(e) => setLink(e.target.value)} />
          <Button type="submit" variant="primary" disabled={busy || !link.trim()}>{busy ? "Checking…" : "Save"}</Button>
        </form>
      )}
    </li>
  );
}
