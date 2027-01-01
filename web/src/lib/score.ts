/** Start, end and MIDI note. */
export type Note = [number, number, number];

const SLOT = 0.1;
/** Singers slide into notes, and the microphone answers a little late. */
const LATE = 0.15;
const NEAR = 1;
/** Even a good take misses some readings on breaths and hard consonants. */
const FULL_MARKS = 0.85;

/** How far apart two notes are when octaves do not count. */
export const apart = (a: number, b: number) => {
  const gap = (((a - b) % 12) + 12) % 12;
  return Math.min(gap, 12 - gap);
};

/** Compares a singer with the tune. Time is the song's own clock. */
export class Score {
  private slots: { at: number; note: number; midi: number; passed: boolean; hit: boolean }[];
  private last: number | null = null;

  constructor(readonly notes: Note[]) {
    this.slots = notes.flatMap(([start, end, midi], note) =>
      Array.from({ length: Math.max(Math.round((end - start) / SLOT), 1) }, (_, i) => ({ at: start + (i + 0.5) * SLOT, note, midi, passed: false, hit: false })));
  }

  hear(time: number, midi: number | null) {
    const from = this.last;
    this.last = time;
    for (const slot of this.slots) {
      if (from !== null && time > from && time - from < 1 && slot.at > from && slot.at <= time) slot.passed = true;
      if (midi !== null && Math.abs(slot.at - time) <= LATE && apart(midi, slot.midi) <= NEAR) slot.hit = true;
    }
  }

  isHit(note: number) {
    const slots = this.slots.filter((slot) => slot.note === note && slot.passed);
    return slots.length > 0 && slots.filter((slot) => slot.hit).length >= slots.length / 2;
  }

  /** Out of 100. Null until there has been enough to judge. */
  get points(): number | null {
    const passed = this.slots.filter((slot) => slot.passed);
    if (passed.length * SLOT < 3) return null;
    return Math.round(100 * Math.min(passed.filter((slot) => slot.hit).length / passed.length / FULL_MARKS, 1));
  }
}
