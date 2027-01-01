import { language, t } from "@/lib/i18n";
import { Pause, Play } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { VideoDialog } from "@/components/VideoDialog";
import { Cover } from "@/components/Cover";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/input";
import { Range, Slider } from "@/components/ui/slider";
import { api, clock, type Levels, signed, type Song, type Take } from "@/lib/api";
import { useApp } from "@/lib/app";
import { audioContext, Deck, speakers } from "@/lib/deck";
import { VoiceEffects } from "@/lib/effects";
import { EMBEDS } from "@/lib/embeds";
import { claim, release, type Sound } from "@/lib/sound";

export function Recordings({ shown }: { shown: boolean }) {
  const { songs } = useApp();
  const [takes, setTakes] = useState<Take[] | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  useEffect(() => {
    if (shown) api.recordings().then(setTakes, (e: Error) => setNote(e.message));
  }, [shown]);

  const remove = (id: string) =>
    api.removeRecording(id).then(() => setTakes((list) => list!.filter((t) => t.id !== id)), (e: Error) => setNote(e.message));

  return (
    <>
      <h1 className="font-bold text-2xl">{t("Recordings")}</h1>
      <p role="alert" className="min-h-6 py-1 text-bad">{note}</p>
      {takes?.length === 0 && <p className="text-soft">{t("Nothing recorded yet. Choose Sing on a song, then Record.")}</p>}
      <ul className="divide-y divide-line">
        {takes?.map((take) => {
          const song = songs.find((s) => s.id === take.song_id);
          const from = song ? null : take.video ? <a className="underline hover:text-text" href={take.video.url} target="_blank" rel="noreferrer">{t("sung to a {0} link", EMBEDS[take.video.service].name)}</a> : t("the song was removed");
          return (
            <li key={take.id} className="py-3">
              <div className="flex flex-wrap items-center gap-3">
                <Cover song={song ?? { id: take.song_id ?? take.id, cover: false }} className="w-12" />
                <p className="min-w-0 flex-1 basis-48">
                  <span className="block truncate font-semibold">{take.singer ? t("{0}, sung by {1}", take.title, take.singer) : take.title}</span>
                  <span className="text-sm text-soft tabular-nums">{new Date(take.created * 1000).toLocaleString(language, { dateStyle: "medium", timeStyle: "short" })}, {clock(take.duration)}{from && <>, {t("your voice only")}, {from}</>}</span>
                </p>
                <Button size="sm" variant={open === take.id ? "outline" : "secondary"} onClick={() => setOpen(open === take.id ? null : take.id)}>{open === take.id ? t("Close") : t("Listen")}</Button>
              </div>
              {open === take.id && <TakeEditor take={take} song={song} onRemove={() => void remove(take.id)} />}
            </li>
          );
        })}
      </ul>
    </>
  );
}

function TakeEditor({ take, song, onRemove }: { take: Take; song?: Song; onRemove: () => void }) {
  const [levels, setLevels] = useState(take.levels);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [loaded, setLoaded] = useState(false);
  const [format, setFormat] = useState("mp3");
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [filming, setFilming] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const deck = useRef<Deck | null>(null);
  const voice = useRef<{ buffer: AudioBuffer; effects: VoiceEffects; source: AudioBufferSourceNode | null } | null>(null);
  const began = useRef(0);

  useEffect(() => {
    let gone = false;
    const context = audioContext();
    Promise.all([
      song ? Deck.load(song) : null,
      fetch(`/api/recordings/${take.id}/voice`).then((r) => r.arrayBuffer()).then((b) => context.decodeAudioData(b)),
      VoiceEffects.make(speakers()),
    ]).then(([d, buffer, effects]) => {
      if (gone) { effects.dispose(); return d?.dispose(); }
      deck.current = d;
      voice.current = { buffer, effects, source: null };
      setLoaded(true);
    }, (e: Error) => setNote(e.message));
    return () => {
      gone = true;
      stop();
      voice.current?.effects.dispose();
      deck.current?.dispose();
    };
  }, [song?.id, take.id]);

  const stop = () => {
    deck.current?.stop();
    voice.current?.source?.stop();
    if (voice.current) voice.current.source = null;
    setPlaying(false);
    release(sound);
  };
  const sound = useRef<Sound>({ name: t("Your recording of {0}", take.title), page: "recordings", stop }).current;
  const play = (from: number, use = levels) => {
    stop();
    claim(sound);
    const context = audioContext();
    void context.resume();
    const v = voice.current!;
    const at = context.currentTime + 0.1;
    began.current = at - from;
    v.effects.set(use.voice, use);
    deck.current?.levels(use.vocals, use.backing);
    deck.current?.play(take.start + from * take.rate, take.rate, take.semitones, null, at);
    v.source = context.createBufferSource();
    v.source.buffer = v.buffer;
    v.source.connect(v.effects.input);
    const offset = song ? from - use.nudge : from;
    v.source.start(at + Math.max(-offset, 0), Math.max(offset, 0));
    setTime(from);
    setPlaying(true);
  };
  useEffect(() => {
    if (!playing) return;
    const timer = setInterval(() => {
      const now = Math.max(audioContext().currentTime - began.current, 0);
      setTime(Math.min(now, take.duration));
      if (now >= take.duration) { stop(); setTime(0); }
    }, 100);
    return () => clearInterval(timer);
  }, [playing]);

  const change = (update: Partial<Levels>) => {
    const next = { ...levels, ...update };
    setLevels(next);
    if (!playing) return;
    if ("nudge" in update) return play(time, next);
    voice.current!.effects.set(next.voice, next);
    deck.current?.levels(next.vocals, next.backing);
  };
  // Saved a moment after the last change, so dragging a slider is one request.
  useEffect(() => {
    if (levels === take.levels) return;
    const timer = setTimeout(() => {
      api.recordingLevels(take.id, levels).then(() => { take.levels = levels; }, (e: Error) => setNote(e.message));
    }, 400);
    return () => clearTimeout(timer);
  }, [levels]);

  const percent = (n: number) => `${Math.round(n * 100)}%`;
  return (
    <div className="mt-3 bg-raised p-4">
      <div className="flex items-center gap-3 tabular-nums">
        <Button size="icon" aria-label={playing ? t("Pause") : t("Play")} disabled={!loaded} onClick={() => (playing ? stop() : play(time))}>{playing ? <Pause /> : <Play />}</Button>
        <span className="w-11 text-right text-sm">{loaded ? clock(time) : "…"}</span>
        <Range aria-label={t("Position")} className="min-w-0 flex-1" min={0} max={take.duration} step={0.1} value={time} onChange={(to) => { if (playing) play(to); else setTime(to); }} />
        <span className="w-11 text-sm">{clock(take.duration)}</span>
      </div>
      <div className="mt-3 grid grid-cols-1 gap-x-8 gap-y-2 sm:grid-cols-2">
        <Slider label={t("Your voice")} min={0} max={3} step={0.05} value={levels.voice} show={percent(levels.voice)} onChange={(voice) => change({ voice })} />
        <Slider label={t("Reverb")} min={0} max={1} step={0.05} value={levels.reverb} show={levels.reverb ? percent(levels.reverb) : t("off")} onChange={(reverb) => change({ reverb })} />
        <Slider label={t("Echo")} min={0} max={1} step={0.05} value={levels.echo} show={levels.echo ? percent(levels.echo) : t("off")} onChange={(echo) => change({ echo })} />
        {song && <>
        <Slider label={t("Music")} min={0} max={1.5} step={0.05} value={levels.backing} show={percent(levels.backing)} onChange={(backing) => change({ backing })} />
        <Slider label={t("Original singer")} min={0} max={1.5} step={0.05} value={levels.vocals} show={levels.vocals ? percent(levels.vocals) : t("off")} onChange={(vocals) => change({ vocals })} />
        <Slider label={t("Voice timing")} min={-0.5} max={0.5} step={0.01} value={levels.nudge} show={levels.nudge ? t("{0} ms", signed(Math.round(levels.nudge * 1000))) : t("as recorded")} onChange={(nudge) => change({ nudge })} />
        </>}
      </div>
      {song && <p className="mt-1 text-sm text-soft">{t("If the voice sounds late, move Voice timing left.")}</p>}
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <Select aria-label={t("Format")} className="max-w-24" value={format} onChange={(e) => setFormat(e.target.value)}>
          {["mp3", "m4a", "flac", "wav", "ogg"].map((f) => <option key={f} value={f}>{f.toUpperCase()}</option>)}
        </Select>
        <Button variant="primary" disabled={busy} onClick={() => {
          setBusy(true);
          setNote(null);
          api.recordingLevels(take.id, levels)
            .then(() => api.exportRecording(take, format))
            .then(() => setNote(t("Saved to your downloads.")), (e: Error) => setNote(e.message))
            .finally(() => setBusy(false));
        }}>{busy ? t("Working…") : t("Save as a file")}</Button>
        {song && <Button variant="secondary" disabled={busy} onClick={() => void api.recordingLevels(take.id, levels).then(() => setFilming(true), (e: Error) => setNote(e.message))}>{t("Save as a video")}</Button>}
        <span className="flex-1" />
        {confirming ? (
          <>
            <Button variant="destructive" onClick={onRemove}>{t("Delete for good")}</Button>
            <Button onClick={() => setConfirming(false)}>{t("Keep")}</Button>
          </>
        ) : (
          <Button variant="destructive" onClick={() => setConfirming(true)}>{t("Delete")}</Button>
        )}
      </div>
      {filming && song && <VideoDialog song={song} take={take} onClose={() => setFilming(false)} />}
      <p role="status" className="min-h-6 pt-2">{note}</p>
      <p className="text-sm text-soft">{t("Posting a recording of someone else’s song may need their permission.")}</p>
    </div>
  );
}
