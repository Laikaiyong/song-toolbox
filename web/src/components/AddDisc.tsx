import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { api, clock, type Disc } from "@/lib/api";
import { useApp } from "@/lib/app";
import { shouldPrepare } from "@/lib/prepare";

/** Shows a CD as soon as it is in the drive. */
export function AddDisc({ onStart }: { onStart: () => void }) {
  const [discs, setDiscs] = useState<Disc[]>([]);
  useEffect(() => {
    const look = () => api.discs().then(setDiscs, () => {});
    void look();
    const timer = setInterval(look, 4000);
    return () => clearInterval(timer);
  }, []);
  if (!discs.length) return <p>Have it on CD? <span className="text-soft">Put the disc in and its songs show up here.</span></p>;
  return <>{discs.map((disc) => <DiscForm key={disc.id} disc={disc} onStart={onStart} />)}</>;
}

function DiscForm({ disc, onStart }: { disc: Disc; onStart: () => void }) {
  const { refresh, say } = useApp();
  const [songs, setSongs] = useState(() => disc.tracks.map((track) => ({ ...track, artist: "", chosen: true })));
  const [looking, setLooking] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const change = (number: number, update: Partial<(typeof songs)[number]>) => setSongs(songs.map((s) => (s.number === number ? { ...s, ...update } : s)));
  const chosen = songs.filter((s) => s.chosen);

  const find = () => {
    setLooking(true);
    setNote(null);
    api.discNames(disc.id)
      .then((names) => {
        if (names) setSongs(songs.map((s, i) => ({ ...s, ...names.tracks[i] })));
        setNote(names ? (names.exact ? `Found ${names.album}. Change any name that is wrong.` : `The closest match is ${names.album}. Check that it is your disc.`) : "This disc is not listed. Type the names yourself.");
      }, (e: Error) => setNote(e.message))
      .finally(() => setLooking(false));
  };
  const add = async () => {
    onStart();
    let added = 0;
    try {
      for (const [i, s] of chosen.entries()) {
        say(`Copying ${i + 1} of ${chosen.length}: ${s.title}`);
        const song = await api.addFromDisc(disc.id, s.number, s.title.trim() || `Track ${s.number}`, s.artist.trim());
        added++;
        if (shouldPrepare(song) && chosen.length <= 10) await api.karaoke(song.id);
        await refresh();
      }
      say(`${added} ${added === 1 ? "song" : "songs"} copied. You can take the disc out.`);
    } catch (error) {
      say(`${added} of ${chosen.length} copied. ${(error as Error).message}`);
    }
  };

  return (
    <form onSubmit={(e) => { e.preventDefault(); void add(); }}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-medium">{disc.name}</p>
        <Button size="sm" variant="outline" disabled={looking} onClick={find}>{looking ? "Looking…" : "Find the names"}</Button>
      </div>
      <p role="status" className="mb-2 text-sm text-soft">{note ?? "Looks the disc up on MusicBrainz, a free music encyclopedia."}</p>
      <ul className="max-h-72 space-y-1.5 overflow-y-auto">
        {songs.map((s) => (
          <li key={s.number} className="flex items-center gap-2">
            <input type="checkbox" className="h-4 w-4 accent-text" aria-label={`Copy track ${s.number}`} checked={s.chosen} onChange={(e) => change(s.number, { chosen: e.target.checked })} />
            <Input aria-label={`Title of track ${s.number}`} maxLength={200} value={s.title} onChange={(e) => change(s.number, { title: e.target.value })} />
            <Input aria-label={`Artist of track ${s.number}`} placeholder="Artist" maxLength={200} value={s.artist} onChange={(e) => change(s.number, { artist: e.target.value })} />
            <span className="w-10 shrink-0 text-right text-sm text-soft tabular-nums">{clock(s.seconds)}</span>
          </li>
        ))}
      </ul>
      <Button type="submit" variant="primary" className="mt-3" disabled={!chosen.length}>Copy {chosen.length} {chosen.length === 1 ? "song" : "songs"}</Button>
      <p className="mt-2 text-sm text-soft">Only copy discs you own. A few countries do not allow copies for yourself.</p>
    </form>
  );
}
