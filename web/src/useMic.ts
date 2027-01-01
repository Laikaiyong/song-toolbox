import { useEffect, useRef, useState } from "react";
import { Mic } from "@/lib/mic";
import { useSaved } from "./useSaved";

export type Hearing = { volume: number; reverb: number; echo: number };
const START: Hearing = { volume: 0.8, reverb: 0.25, echo: 0 };

/** Keeps the microphone open only while the guide or the singer's own sound is on. */
export function useMic() {
  const [guide, setGuide] = useState(false);
  const [aloud, setAloud] = useState(false);
  const [mic, setMic] = useState<Mic | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useSaved("hearing", "");
  const levels: Hearing = { ...START, ...(saved ? JSON.parse(saved) : {}) };
  const wanted = guide || aloud;
  const open = useRef<Mic | null>(null);

  useEffect(() => {
    if (!wanted) return;
    let gone = false;
    setError(null);
    Mic.open().then((made) => {
      if (gone) return made.close();
      open.current = made;
      setMic(made);
    }, (e: Error) => { if (!gone) { setError(e.message); setGuide(false); setAloud(false); } });
    return () => {
      gone = true;
      open.current?.close();
      open.current = null;
      setMic(null);
    };
  }, [wanted]);
  useEffect(() => {
    if (!mic) return;
    if (aloud) mic.play(levels.volume, levels).catch((e: Error) => setError(e.message));
    else mic.mute();
  }, [mic, aloud, saved]);

  return { mic, guide, setGuide, aloud, setAloud, error, levels, change: (update: Partial<Hearing>) => setSaved(JSON.stringify({ ...levels, ...update })) };
}
