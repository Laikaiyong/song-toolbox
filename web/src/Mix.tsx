import { t } from "@/lib/i18n";
import { useEffect, useRef, useState } from "react";
import { Cover } from "@/components/Cover";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/input";
import { Range, Slider } from "@/components/ui/slider";
import { api, clock, keyName, type MixTrack, signed } from "@/lib/api";
import { useApp } from "@/lib/app";
import { audioContext, Deck } from "@/lib/deck";
import { claim, release, type Sound } from "@/lib/sound";

const LEVELS = ["vocals", "backing", "reverb", "echo"];
const blank = { semitones: 0, rate: 1, offset: 0, vocals: 1, backing: 1, reverb: 0, echo: 0 };

export function Mix() {
  const { songs: all } = useApp();
  const songs = all.filter((s) => s.status === "ready");
  const [chosen, setTracks] = useState<MixTrack[]>([]);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [title, setTitle] = useState<string>(() => t("My mix"));
  const [format, setFormat] = useState("mp3");
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const decks = useRef(new Map<string, Deck>());
  const clockStart = useRef(0);
  // A song can be removed from the library while this page is out of sight.
  const tracks = chosen.filter((track) => songs.some((s) => s.id === track.id));
  const gone = chosen.filter((track) => !tracks.includes(track)).map((track) => track.id).join();

  const song = (id: string) => songs.find((s) => s.id === id)!;
  const total = Math.max(0, ...tracks.map((track) => track.offset + song(track.id).duration / track.rate));

  useEffect(() => {
    const loaded = decks.current;
    return () => { stop(); loaded.forEach((deck) => deck.dispose()); loaded.clear(); };
  }, []);
  useEffect(() => { if (gone) gone.split(",").forEach(remove); }, [gone]);

  useEffect(() => {
    if (!playing) return;
    const timer = setInterval(() => {
      const now = Math.max(audioContext().currentTime - clockStart.current, 0);
      setTime(now);
      if (now >= total) stop();
    }, 200);
    return () => clearInterval(timer);
  }, [playing, total]);

  const attempt = async (work: () => Promise<void>) => {
    setBusy(true);
    setNote(null);
    await work().catch((e: Error) => setNote(e.message));
    setBusy(false);
  };

  const play = (from: number, list = tracks) => {
    claim(sound);
    void audioContext().resume();
    const when = audioContext().currentTime + 0.15;
    clockStart.current = when - from;
    for (const track of list) {
      const deck = decks.current.get(track.id)!;
      const wait = Math.max(track.offset - from, 0);
      const input = Math.max(from - track.offset, 0) * track.rate;
      deck.levels(track.vocals, track.backing, track);
      if (input < deck.duration) deck.play(input, track.rate, track.semitones, null, when + wait);
    }
    setTime(from);
    setPlaying(true);
  };
  const stop = () => {
    decks.current.forEach((deck) => deck.stop());
    setPlaying(false);
    release(sound);
  };
  const sound = useRef<Sound>({ name: t("Your mix"), page: "mix", stop }).current;

  const change = (id: string, update: Partial<MixTrack>) => {
    const next = tracks.map((track) => (track.id === id ? { ...track, ...update } : track));
    setTracks(next);
    const changed = next.find((track) => track.id === id)!;
    if (LEVELS.some((level) => level in update)) decks.current.get(id)!.levels(changed.vocals, changed.backing, changed);
    else if (playing) { stop(); play(time, next); }
  };

  const add = (id: string) => attempt(async () => {
    const lead = tracks[0];
    const match = lead ? await api.match(lead.id, id) : {};
    decks.current.set(id, await Deck.load(song(id)));
    if (playing) stop();
    setTracks([...tracks, { id, ...blank, ...(lead ? { vocals: 0 } : {}), ...match }]);
  });
  const remove = (id: string) => {
    stop();
    decks.current.get(id)?.dispose();
    decks.current.delete(id);
    setTracks(tracks.filter((track) => track.id !== id));
  };

  const free = songs.filter((s) => !tracks.some((track) => track.id === s.id));
  return (
    <>
      <h1 className="font-bold text-2xl">{t("Mix")}</h1>
      <p className="mt-1 max-w-prose text-soft">{t("Play up to three songs together. Each one you add is matched to the key and speed of the first.")}</p>
      {songs.length === 0 && <p className="mt-6">{t("Mixing needs songs with a karaoke version. Choose Make karaoke on a song first.")}</p>}

      {tracks.map((track, i) => {
        const s = song(track.id);
        return (
          <section key={track.id} aria-label={s.title} className="mt-4 bg-raised p-4">
            <div className="flex items-center gap-3">
              <Cover song={s} className="w-12" />
              <h2 className="min-w-0 flex-1 truncate text-lg font-semibold">{s.title} <span className="font-normal text-soft">{i === 0 ? t("{0}, sets the key and speed", s.artist) : s.artist}</span></h2>
              <Button size="sm" variant="destructive" onClick={() => remove(track.id)}>{t("Take out")}</Button>
            </div>
            <div className="mt-1 grid grid-cols-2 gap-x-8 gap-y-2 @3xl:grid-cols-5">
              <Slider label={t("Voice")} min={0} max={1.5} step={0.05} value={track.vocals} show={`${Math.round(track.vocals * 100)}%`} onChange={(vocals) => change(track.id, { vocals })} />
              <Slider label={t("Music")} min={0} max={1.5} step={0.05} value={track.backing} show={`${Math.round(track.backing * 100)}%`} onChange={(backing) => change(track.id, { backing })} />
              <Slider label={t("Reverb")} min={0} max={1} step={0.05} value={track.reverb} show={track.reverb ? `${Math.round(track.reverb * 100)}%` : t("off")} onChange={(reverb) => change(track.id, { reverb })} />
              <Slider label={t("Echo")} min={0} max={1} step={0.05} value={track.echo} show={track.echo ? `${Math.round(track.echo * 100)}%` : t("off")} onChange={(echo) => change(track.id, { echo })} />
              <Slider label={t("Key")} min={-7} max={7} step={1} value={track.semitones} show={`${s.analysis ? keyName(s.analysis, track.semitones) : ""} ${signed(track.semitones)}`} onChange={(semitones) => change(track.id, { semitones })} />
              <Slider label={t("Speed")} min={0.5} max={1.5} step={0.005} value={track.rate} show={`${(track.rate * 100).toFixed(1)}%`} onChange={(rate) => change(track.id, { rate })} />
              <label className="block text-sm">
                <span>{t("Starts at (seconds)")}</span>
                <Input type="number" min={0} max={600} step={0.05} className="h-8" value={track.offset} onChange={(e) => change(track.id, { offset: Math.min(Math.max(Number(e.target.value) || 0, 0), 600) })} />
              </label>
            </div>
          </section>
        );
      })}

      {tracks.length < 3 && free.length > 0 && (
        <Select aria-label={t("Add a song to the mix")} className="mt-6 max-w-sm" disabled={busy} value="" onChange={(e) => void add(e.target.value)}>
          <option value="" disabled>{busy ? t("Loading…") : tracks.length ? t("Add another song") : t("Choose the first song")}</option>
          {free.map((s) => <option key={s.id} value={s.id}>{s.title}, {s.artist}</option>)}
        </Select>
      )}
      <p role="status" className="min-h-6 py-2">{note}</p>

      {tracks.length > 0 && (
        <>
          <div className="flex items-center gap-3 bg-raised px-4 py-3 tabular-nums">
            <Button variant="primary" disabled={busy} onClick={() => (playing ? stop() : play(time >= total ? 0 : time))}>{playing ? t("Pause") : t("Play mix")}</Button>
            <span className="w-11 text-right text-sm">{clock(time)}</span>
            <Range aria-label={t("Position")} className="min-w-0 flex-1" min={0} max={total} step={0.5} value={time} onChange={(to) => { if (playing) { stop(); play(to); } else setTime(to); }} />
            <span className="w-11 text-sm">{clock(total)}</span>
          </div>
          <form className="mt-5 flex flex-wrap items-end gap-3" onSubmit={(e) => {
            e.preventDefault();
            void attempt(async () => { await api.export(tracks, format, title); setNote(t("Saved to your downloads.")); });
          }}>
            <label className="grow basis-48 text-sm">{t("Name")}<Input required maxLength={120} value={title} onChange={(e) => setTitle(e.target.value)} /></label>
            <label className="text-sm">{t("Format")}
              <Select value={format} onChange={(e) => setFormat(e.target.value)}>
                {["mp3", "m4a", "flac", "wav", "ogg"].map((f) => <option key={f} value={f}>{f.toUpperCase()}</option>)}
              </Select>
            </label>
            <Button type="submit" variant="secondary" disabled={busy}>{busy ? t("Working…") : t("Save as a file")}</Button>
          </form>
          <p className="mt-2 text-sm text-soft">{t("To save one song with another key, speed, reverb or file type, mix it on its own. Posting a mix of someone else’s music needs their permission.")}</p>
        </>
      )}
    </>
  );
}
