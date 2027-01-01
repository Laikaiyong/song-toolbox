import { t } from "@/lib/i18n";
import { useEffect, useRef, useState } from "react";
import { api, type SungTo, type TakeDetails } from "@/lib/api";
import { Recorder } from "@/lib/recorder";

export type TakeState = "idle" | "opening" | "recording" | "saving" | "unsaved";
/** What the singer sings to. */
type Music = {
  /** Starts the music. `began` is on the audio clock, `start` is the place in the song. */
  begin: (onEnd: () => void) => { began: number; start: number } | null;
  end: () => SungTo;
};

/** One recording of the microphone at a time. */
export function useTake(music: Music) {
  const [state, setState] = useState<TakeState>("idle");
  const [note, setNote] = useState<string | null>(null);
  const live = useRef<{ recorder: Recorder; began: number; start: number } | null>(null);
  const pending = useRef<{ voice: Blob; details: TakeDetails } | null>(null);

  const save = async () => {
    setState("saving");
    try {
      await api.addRecording(pending.current!.voice, pending.current!.details);
      pending.current = null;
      setState("idle");
      setNote(t("Saved. Find it under Recordings."));
    } catch (error) {
      setState("unsaved");
      setNote(t("Not saved yet. {0}", (error as Error).message));
    }
  };

  const stop = async () => {
    const take = live.current;
    if (!take) return;
    live.current = null;
    const silent = take.recorder.peak < 0.005;
    const voice = take.recorder.finish(take.began);
    const details = music.end();
    if (!voice || silent) {
      setState("idle");
      setNote(t("Nothing was recorded, because the microphone was silent. Check which microphone is in use."));
      return;
    }
    pending.current = { voice, details: { ...details, start: take.start } };
    await save();
  };

  const begin = async () => {
    setNote(null);
    setState("opening");
    try {
      const recorder = await Recorder.open();
      const started = music.begin(() => void stop());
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

