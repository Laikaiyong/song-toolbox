import { useSyncExternalStore } from "react";
import type { Song } from "./api";
import { audioContext, Deck, type Loop, speakers } from "./deck";
import type { Effects } from "./effects";
import { claim, release, type Sound } from "./sound";

export type PlayerState = {
  song: Song | null;
  /** Songs in playing order, with the current one among them. */
  queue: Song[];
  shuffled: boolean;
  repeat: "off" | "all" | "one";
  volume: number;
  phase: "idle" | "loading" | "playing" | "paused";
  time: number;
  semitones: number;
  rate: number;
  vocals: number;
  /** On the whole song. They stay for the next one. */
  reverb: number;
  echo: number;
  loop: Loop;
  error: string | null;
  /** The song reached its end, and nothing has been started since. */
  ended: boolean;
  /** A recording is running, so position, key and speed must not change. */
  locked: boolean;
};

const savedVolume = Number(localStorage.getItem("volume") ?? 1);

const start = {
  song: null, phase: "idle", time: 0, semitones: 0, rate: 1, vocals: 1, loop: null, error: null, ended: false, locked: false,
} satisfies Partial<PlayerState>;

class Player {
  state: PlayerState = {
    ...start, queue: [], reverb: 0, echo: 0, shuffled: false, repeat: "off", volume: savedVolume >= 0 && savedVolume <= 1 ? savedVolume : 1,
  };
  private inOrder: Song[] = [];
  private deck: Deck | null = null;
  private listeners = new Set<() => void>();
  private request = 0;
  private latest = new Map<string, Song>();
  private startWhenLoaded = false;
  private swapping = false;
  private sound: Sound = { name: "", page: null, stop: () => this.pause() };
  private onLockedEnd: (() => void) | null = null;

  constructor() {
    const media = navigator.mediaSession;
    media?.setActionHandler("play", () => this.toggle());
    media?.setActionHandler("pause", () => this.toggle());
    media?.setActionHandler("nexttrack", () => this.skip(1));
    media?.setActionHandler("previoustrack", () => this.skip(-1));
    // A timer, not animation frames, so the next song still starts in a hidden tab.
    setInterval(() => this.tick(), 250);
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  };

  private set(change: Partial<PlayerState>) {
    this.state = { ...this.state, ...change };
    this.listeners.forEach((listener) => listener());
  }

  get now() {
    return this.state.phase === "playing" && this.deck ? this.deck.time : this.state.time;
  }

  async open(song: Song, queue: Song[], { vocals = 1, autoplay = true } = {}) {
    song = this.latest.get(song.id) ?? song;
    const request = ++this.request;
    this.startWhenLoaded = autoplay;
    claim(this.sound);
    void audioContext().resume();
    speakers().gain.value = this.state.volume;
    if (queue !== this.state.queue) {
      this.inOrder = queue;
      if (this.state.shuffled) queue = shuffle(queue, song);
    }
    this.deck?.dispose();
    this.deck = null;
    this.set({ ...start, song, queue, vocals, phase: "loading" });
    try {
      const deck = await Deck.load(song);
      if (request !== this.request) return deck.dispose();
      this.deck = deck;
      deck.levels(vocals, 1, this.state);
      this.set({ phase: "paused" });
      if (this.startWhenLoaded) this.toggle();
      void this.useKaraoke();
      if (navigator.mediaSession) {
        navigator.mediaSession.metadata = new MediaMetadata({ title: song.title, artist: song.artist });
      }
    } catch (error) {
      if (request === this.request) this.set({ phase: "idle", error: (error as Error).message });
    }
  }

  /** Songs as they are now. One that was opened too early gets its karaoke version without stopping. */
  know(songs: Song[]) {
    this.latest = new Map(songs.map((song) => [song.id, song]));
    void this.useKaraoke();
  }

  private async useKaraoke() {
    const song = this.latest.get(this.state.song?.id ?? "");
    if (song?.status !== "ready" || !this.deck || this.deck.split || this.state.locked || this.swapping) return;
    const request = this.request;
    this.swapping = true;
    const deck = await Deck.load(song).catch(() => null);
    this.swapping = false;
    if (!deck) return;
    if (request !== this.request || this.state.locked) {
      deck.dispose();
      return void this.useKaraoke();
    }
    const time = this.now;
    const before = this.deck;
    this.deck = deck;
    deck.levels(this.state.vocals, 1, this.state);
    this.set({ song });
    if (this.state.phase === "playing") this.run(time);
    before.dispose();
  }

  private run(from: number) {
    claim(this.sound);
    const { rate, semitones, loop } = this.state;
    this.deck!.play(from, rate, semitones, loop);
    this.set({ phase: "playing", time: from, ended: false });
  }

  /** Play from here for a recording. Returns when, on the audio clock, and where in the song it began. */
  playLocked(onEnd: () => void): { began: number; start: number } | null {
    if (!this.deck) return null;
    const start = this.now;
    const began = audioContext().currentTime + 0.3;
    const { rate, semitones } = this.state;
    claim(this.sound);
    this.deck.stop();
    this.deck.play(start, rate, semitones, null, began);
    this.onLockedEnd = onEnd;
    this.set({ phase: "playing", time: start, loop: null, locked: true, ended: false });
    return { began, start };
  }

  unlock() {
    this.onLockedEnd = null;
    if (!this.state.locked) return;
    this.set({ locked: false });
    if (this.state.phase === "playing") this.toggle();
    void this.useKaraoke();
  }

  pause() {
    this.startWhenLoaded = false;
    if (this.state.phase === "playing") this.toggle();
  }

  toggle() {
    if (!this.deck || this.state.locked) return;
    if (this.state.phase === "playing") {
      const time = this.now;
      this.deck.stop();
      this.set({ phase: "paused", time });
      release(this.sound);
    } else {
      void audioContext().resume();
      this.run(this.state.time);
    }
  }

  seek(time: number) {
    if (this.state.locked) return;
    const to = Math.min(Math.max(time, 0), this.deck?.duration ?? 0);
    const { loop } = this.state;
    if (loop && (to < loop.start || to >= loop.end)) this.set({ loop: null });
    if (this.state.phase === "playing") this.run(to);
    else this.set({ time: to });
  }

  tune(change: Partial<Pick<PlayerState, "semitones" | "rate">>) {
    if (this.state.locked) return;
    const time = this.now;
    this.set(change);
    if (this.state.phase === "playing") this.run(time);
  }

  setVocals(vocals: number) {
    this.deck?.levels(vocals, 1, this.state);
    this.set({ vocals });
  }

  setEffects(change: Partial<Effects>) {
    this.set(change);
    this.deck?.levels(this.state.vocals, 1, this.state);
  }

  setLoop(loop: Loop) {
    if (this.state.locked) return;
    const time = this.now;
    this.set({ loop });
    if (this.state.phase === "playing") this.run(loop ? loop.start : time);
    else if (loop) this.set({ time: loop.start });
  }

  skip(step: number) {
    if (this.state.locked) return;
    const { queue, song, repeat, vocals } = this.state;
    // Like other players: going back first returns to the start of this song.
    if (step < 0 && this.now > 3) return this.seek(0);
    const index = queue.findIndex((s) => s.id === song?.id) + step;
    const next = repeat === "off" ? queue[index] : queue[(index + queue.length) % queue.length];
    if (next) void this.open(next, queue, { vocals });
  }

  playNext(song: Song) {
    const { queue, song: current } = this.state;
    if (!current) return void this.open(song, [song]);
    if (song.id === current.id) return;
    const place = (list: Song[]) => {
      const rest = list.filter((s) => s.id !== song.id);
      return rest.toSpliced(rest.findIndex((s) => s.id === current.id) + 1, 0, song);
    };
    this.inOrder = place(this.inOrder);
    this.set({ queue: place(queue) });
  }

  toggleShuffle() {
    const shuffled = !this.state.shuffled;
    this.set({ shuffled, queue: shuffled && this.state.song ? shuffle(this.inOrder, this.state.song) : this.inOrder });
  }

  toggleRepeat() {
    this.set({ repeat: ({ off: "all", all: "one", one: "off" } as const)[this.state.repeat] });
  }

  setVolume(volume: number) {
    speakers().gain.value = volume;
    localStorage.setItem("volume", String(volume));
    this.set({ volume });
  }

  close() {
    this.request++;
    this.deck?.dispose();
    this.deck = null;
    release(this.sound);
    // Mix and Recordings have no volume control of their own.
    speakers().gain.value = 1;
    this.set({ ...start, queue: [] });
  }

  private tick() {
    if (this.state.phase !== "playing" || !this.deck) return;
    const time = this.deck.time;
    if (time < this.deck.duration) return this.set({ time });
    this.deck.stop();
    const wasLocked = this.state.locked;
    this.set({ phase: "paused", time: 0, ended: true });
    this.onLockedEnd?.();
    if (wasLocked) return;
    if (this.state.repeat === "one") this.run(0);
    else this.skip(1);
  }
}

function shuffle(songs: Song[], first: Song): Song[] {
  const rest = songs.filter((s) => s.id !== first.id);
  for (let i = rest.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [rest[i], rest[j]] = [rest[j]!, rest[i]!];
  }
  return [first, ...rest];
}

export const player = new Player();
export const usePlayer = () => useSyncExternalStore(player.subscribe, () => player.state);
/** For parts of the page that must not redraw every time the clock moves. */
export const usePlayerPart = <T,>(pick: (state: PlayerState) => T) => useSyncExternalStore(player.subscribe, () => pick(player.state));
