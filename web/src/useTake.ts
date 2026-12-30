import { useEffect, useRef, useState } from "react";
import { api, type Song } from "@/lib/api";
import { player } from "@/lib/player";
import { Recorder } from "@/lib/recorder";

export type TakeState = "idle" | "opening" | "recording" | "saving" | "unsaved";
type Pending = { voice: Blob; details: Parameters<typeof api.addRecording>[1] };

/** One recording at a time. While it runs, the song cannot jump or change speed. */
export function useTake(song: Song, singer: string) {
  const [state, setState] = useState<TakeState>("idle");
  const [note, setNote] = useState<string | null>(null);
  const live = useRef<{ recorder: Recorder; began: number; start: number } | null>(null);
  const pending = useRef<Pending | null>(null);

  const save = async () => {
    setState("saving");
    try {
      await api.addRecording(pending.current!.voice, pending.current!.details);
      pending.current = null;
      setState("idle");
      setNote("Saved. Find it under Recordings.");
    } catch (error) {
      setState("unsaved");
      setNote(`Not saved yet. ${(error as Error).message}`);
    }
  };

  const stop = async () => {
    const take = live.current;
    if (!take) return;
    live.current = null;
    const silent = take.recorder.peak < 0.005;
    const voice = take.recorder.finish(take.began);
    player.unlock();
    if (!voice || silent) {
      setState("idle");
      setNote("Nothing was recorded, because the microphone was silent. Check which microphone is in use.");
      return;
    }
    const { rate, semitones } = player.state;
    pending.current = { voice, details: { song_id: song.id, singer, start: take.start, rate, semitones } };
    await save();
  };

  const begin = async () => {
    setNote(null);
    setState("opening");
    try {
      const recorder = await Recorder.open();
      const started = player.playLocked(() => void stop());
      if (!started) {
        recorder.close();
        return setState("idle");
      }
      live.current = { recorder, ...started };
      setState("recording");
    } catch (error) {
      setState("idle");
      setNote((error as Error).message);
    }
  };

  useEffect(() => () => { live.current?.recorder.close(); live.current = null; }, []);
  return { state, note, begin, stop, retry: save };
}
