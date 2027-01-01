import { useSyncExternalStore } from "react";

/** One thing that can play. The main player has no page, because its controls are always on screen. */
export type Sound = { name: string; page: string | null; stop: () => void };

let playing: Sound | null = null;
const listeners = new Set<() => void>();
const change = (next: Sound | null) => {
  playing = next;
  listeners.forEach((listener) => listener());
};

/** Starts a sound and stops whatever else was playing. */
export function claim(sound: Sound) {
  if (playing === sound) return;
  const before = playing;
  change(sound);
  before?.stop();
}

export function release(sound: Sound) {
  if (playing === sound) change(null);
}

export const nowPlaying = () => playing;
export const useSound = () => useSyncExternalStore((listener) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}, nowPlaying);
