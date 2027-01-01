import { useEffect, useRef, useState } from "react";
import { Cover } from "@/components/Cover";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/input";
import { Range, Slider } from "@/components/ui/slider";
import { api, clock, keyName, type MixTrack, signed } from "@/lib/api";
import { useApp } from "@/lib/app";
import { audioContext, Deck } from "@/lib/deck";
import { claim, release, type Sound } from "@/lib/sound";

const blank = { semitones: 0, rate: 1, offset: 0, vocals: 1, backing: 1 };

export function Mix() {
  const { songs: all } = useApp();
  const songs = all.filter((s) => s.status === "ready");
  const [chosen, setTracks] = useState<MixTrack[]>([]);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [title, setTitle] = useState("My mix");
  const [format, setFormat] = useState("mp3");
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const decks = useRef(new Map<string, Deck>());
  const clockStart = useRef(0);
  // A song can be removed from the library while this page is out of sight.
  const tracks = chosen.filter((t) => songs.some((s) => s.id === t.id));
  const gone = chosen.filter((t) => !tracks.includes(t)).map((t) => t.id).join();

  const song = (id: string) => songs.find((s) => s.id === id)!;
  const total = Math.max(0, ...tracks.map((t) => t.offset + song(t.id).duration / t.rate));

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
    for (const t of list) {
      const deck = decks.current.get(t.id)!;
      const wait = Math.max(t.offset - from, 0);
      const input = Math.max(from - t.offset, 0) * t.rate;
      deck.levels(t.vocals, t.backing);
      if (input < deck.duration) deck.play(input, t.rate, t.semitones, null, when + wait);
    }
    setTime(from);
    setPlaying(true);
  };
  const stop = () => {
    decks.current.forEach((deck) => deck.stop());
    setPlaying(false);
    release(sound);
  };
  const sound = useRef<Sound>({ name: "Your mix", page: "mix", stop }).current;

  const change = (id: string, update: Partial<MixTrack>) => {
    const next = tracks.map((t) => (t.id === id ? { ...t, ...update } : t));
    setTracks(next);
    const track = next.find((t) => t.id === id)!;
    if ("vocals" in update || "backing" in update) decks.current.get(id)!.levels(track.vocals, track.backing);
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
    setTracks(tracks.filter((t) => t.id !== id));
  };

  const free = songs.filter((s) => !tracks.some((t) => t.id === s.id));
  return (
    <>
      <h1 className="font-bold text-2xl">Mix</h1>
      <p className="mt-1 max-w-prose text-soft">Play up to three songs together. Each one you add is matched to the key and speed of the first.</p>
      {songs.length === 0 && <p className="mt-6">Mixing needs songs with a karaoke version. Choose Make karaoke on a song first.</p>}

      {tracks.map((t, i) => {
        const s = song(t.id);
        return (
          <section key={t.id} aria-label={s.title} className="mt-4 bg-raised p-4">
            <div className="flex items-center gap-3">
              <Cover song={s} className="w-12" />
              <h2 className="min-w-0 flex-1 truncate text-lg font-semibold">{s.title} <span className="font-normal text-soft">{s.artist}{i === 0 ? ", sets the key and speed" : ""}</span></h2>
              <Button size="sm" variant="destructive" onClick={() => remove(t.id)}>Take out</Button>
            </div>
            <div className="mt-1 grid grid-cols-2 gap-x-8 gap-y-2 @3xl:grid-cols-5">
              <Slider label="Voice" min={0} max={1.5} step={0.05} value={t.vocals} show={`${Math.round(t.vocals * 100)}%`} onChange={(vocals) => change(t.id, { vocals })} />
              <Slider label="Music" min={0} max={1.5} step={0.05} value={t.backing} show={`${Math.round(t.backing * 100)}%`} onChange={(backing) => change(t.id, { backing })} />
              <Slider label="Key" min={-7} max={7} step={1} value={t.semitones} show={`${s.analysis ? keyName(s.analysis, t.semitones) : ""} ${signed(t.semitones)}`} onChange={(semitones) => change(t.id, { semitones })} />
              <Slider label="Speed" min={0.5} max={1.5} step={0.005} value={t.rate} show={`${(t.rate * 100).toFixed(1)}%`} onChange={(rate) => change(t.id, { rate })} />
              <label className="block text-sm">
                <span>Starts at (seconds)</span>
                <Input type="number" min={0} max={600} step={0.05} className="h-8" value={t.offset} onChange={(e) => change(t.id, { offset: Math.min(Math.max(Number(e.target.value) || 0, 0), 600) })} />
              </label>
            </div>
          </section>
        );
      })}

      {tracks.length < 3 && free.length > 0 && (
        <Select aria-label="Add a song to the mix" className="mt-6 max-w-sm" disabled={busy} value="" onChange={(e) => void add(e.target.value)}>
          <option value="" disabled>{busy ? "Loading…" : tracks.length ? "Add another song" : "Choose the first song"}</option>
          {free.map((s) => <option key={s.id} value={s.id}>{s.title}, {s.artist}</option>)}
        </Select>
      )}
      <p role="status" className="min-h-6 py-2">{note}</p>

      {tracks.length > 0 && (
        <>
          <div className="flex items-center gap-3 bg-raised px-4 py-3 tabular-nums">
            <Button variant="primary" disabled={busy} onClick={() => (playing ? stop() : play(time >= total ? 0 : time))}>{playing ? "Pause" : "Play mix"}</Button>
            <span className="w-11 text-right text-sm">{clock(time)}</span>
            <Range aria-label="Position" className="min-w-0 flex-1" min={0} max={total} step={0.5} value={time} onChange={(to) => { if (playing) { stop(); play(to); } else setTime(to); }} />
            <span className="w-11 text-sm">{clock(total)}</span>
          </div>
          <form className="mt-5 flex flex-wrap items-end gap-3" onSubmit={(e) => {
            e.preventDefault();
            void attempt(async () => { await api.export(tracks, format, title); setNote("Saved to your downloads."); });
          }}>
            <label className="grow basis-48 text-sm">Name<Input required maxLength={120} value={title} onChange={(e) => setTitle(e.target.value)} /></label>
            <label className="text-sm">Format
              <Select value={format} onChange={(e) => setFormat(e.target.value)}>
                {["mp3", "m4a", "flac", "wav", "ogg"].map((f) => <option key={f} value={f}>{f.toUpperCase()}</option>)}
              </Select>
            </label>
            <Button type="submit" variant="secondary" disabled={busy}>{busy ? "Working…" : "Save as a file"}</Button>
          </form>
          <p className="mt-2 text-sm text-soft">To change one song’s key, speed or file type, mix it on its own. Posting a mix of someone else’s music needs their permission.</p>
        </>
      )}
    </>
  );
}
