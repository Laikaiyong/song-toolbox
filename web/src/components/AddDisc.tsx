import { count, t } from "@/lib/i18n";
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
  if (!discs.length) return <p>{t("Have it on CD?")}{" "}<span className="text-soft">{t("Put the disc in and its songs show up here.")}</span></p>;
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
        setNote(names ? (names.exact ? t("Found {0}. Change any name that is wrong.", names.album) : t("The closest match is {0}. Check that it is your disc.", names.album)) : t("This disc is not listed. Type the names yourself."));
      }, (e: Error) => setNote(e.message))
      .finally(() => setLooking(false));
  };
  const add = async () => {
    onStart();
    let added = 0;
    try {
      for (const [i, s] of chosen.entries()) {
        say(t("Copying {0} of {1}: {2}", i + 1, chosen.length, s.title));
        const song = await api.addFromDisc(disc.id, s.number, s.title.trim() || `Track ${s.number}`, s.artist.trim());
        added++;
        if (shouldPrepare(song) && chosen.length <= 10) await api.karaoke(song.id);
        await refresh();
      }
      say(count(added, "{0} song copied. You can take the disc out.", "{0} songs copied. You can take the disc out."));
    } catch (error) {
      say(t("{0} of {1} copied. {2}", added, chosen.length, (error as Error).message));
    }
  };

  return (
    <form onSubmit={(e) => { e.preventDefault(); void add(); }}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-medium">{disc.name}</p>
        <Button size="sm" variant="outline" disabled={looking} onClick={find}>{looking ? t("Looking…") : t("Find the names")}</Button>
      </div>
      <p role="status" className="mb-2 text-sm text-soft">{note ?? t("Looks the disc up on MusicBrainz, a free music encyclopedia.")}</p>
      <ul className="max-h-72 space-y-1.5 overflow-y-auto">
        {songs.map((s) => (
          <li key={s.number} className="flex items-center gap-2">
            <input type="checkbox" className="h-4 w-4 accent-text" aria-label={t("Copy track {0}", s.number)} checked={s.chosen} onChange={(e) => change(s.number, { chosen: e.target.checked })} />
            <Input aria-label={t("Title of track {0}", s.number)} maxLength={200} value={s.title} onChange={(e) => change(s.number, { title: e.target.value })} />
            <Input aria-label={t("Artist of track {0}", s.number)} placeholder={t("Artist")} maxLength={200} value={s.artist} onChange={(e) => change(s.number, { artist: e.target.value })} />
            <span className="w-10 shrink-0 text-right text-sm text-soft tabular-nums">{clock(s.seconds)}</span>
          </li>
        ))}
      </ul>
      <Button type="submit" variant="primary" className="mt-3" disabled={!chosen.length}>{count(chosen.length, "Copy {0} song", "Copy {0} songs")}</Button>
      <p className="mt-2 text-sm text-soft">{t("Only copy discs you own. A few countries do not allow copies for yourself.")}</p>
    </form>
  );
}
