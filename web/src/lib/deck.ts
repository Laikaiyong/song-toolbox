import SignalsmithStretch, { type StretchNode } from "signalsmith-stretch";
import type { Song } from "./api";
import { DRY, type Effects, Room } from "./effects";

let shared: AudioContext | null = null;
export const audioContext = () => (shared ??= new AudioContext({ sampleRate: 44100 }));

let master: GainNode | null = null;
/** Everything the user hears goes through here, so one volume control covers it all. */
export function speakers(): GainNode {
  if (!master) {
    master = audioContext().createGain();
    master.connect(audioContext().destination);
  }
  return master;
}

async function decode(song: string, part: string): Promise<Float32Array[]> {
  const response = await fetch(`/api/songs/${song}/audio/${part}`);
  if (!response.ok) throw new Error("This song could not be opened. It may have been removed.");
  const buffer = await audioContext().decodeAudioData(await response.arrayBuffer());
  const left = buffer.getChannelData(0);
  return [left.slice(), (buffer.numberOfChannels > 1 ? buffer.getChannelData(1) : left).slice()];
}

export type Loop = { start: number; end: number } | null;

/**
 * One loaded song. Voice and music run through a single four-channel stretch node,
 * so they can never drift apart when key or speed changes.
 */
export class Deck {
  private started: { at: number; from: number; rate: number; loop: Loop } | null = null;

  private constructor(
    private node: StretchNode,
    private voice: GainNode,
    private music: GainNode,
    private room: Room,
    readonly duration: number,
    /** False when only the original recording was there to load. */
    readonly split: boolean,
  ) {}

  static async load(song: Song): Promise<Deck> {
    const context = audioContext();
    const split = song.status === "ready";
    const [room, music, voice] = await Promise.all([
      Room.make(speakers()),
      decode(song.id, split ? "backing" : "original"),
      split ? decode(song.id, "vocals") : null,
    ]);
    const length = music[0]!.length;
    const fit = (data: Float32Array) => {
      if (data.length === length) return data;
      const out = new Float32Array(length);
      out.set(data.subarray(0, length));
      return out;
    };
    const channels = [...music, ...(voice ?? [new Float32Array(length), new Float32Array(length)])].map(fit);

    const node = await SignalsmithStretch(context, {
      // Nothing is connected to it, but the library crashes when paused with no input at all.
      numberOfInputs: 1,
      numberOfOutputs: 1,
      outputChannelCount: [4],
    });
    await node.addBuffers(channels, channels.map((c) => c.buffer));

    const splitter = context.createChannelSplitter(4);
    const gains = [context.createGain(), context.createGain()] as const;
    node.connect(splitter);
    gains.forEach((gain, pair) => {
      const merger = context.createChannelMerger(2);
      splitter.connect(merger, pair * 2, 0);
      splitter.connect(merger, pair * 2 + 1, 1);
      merger.connect(gain).connect(room.input);
    });
    return new Deck(node, gains[1], gains[0], room, length / context.sampleRate, split);
  }

  /** What the listener hears right now, including the delay of wireless headphones. */
  get time() {
    if (!this.started) return 0;
    const { at, from, rate, loop } = this.started;
    const context = audioContext();
    const time = from + Math.max(context.currentTime - (context.outputLatency || 0) - at, 0) * rate;
    if (!loop || time < loop.end) return time;
    return loop.start + ((time - loop.start) % (loop.end - loop.start));
  }

  play(from: number, rate: number, semitones: number, loop: Loop = null, at = audioContext().currentTime + 0.05) {
    this.started = { at, from, rate, loop };
    void this.node.schedule({
      output: at,
      active: true,
      input: from,
      rate,
      semitones,
      loopStart: loop?.start ?? 0,
      loopEnd: loop?.end ?? 0,
    });
  }

  stop() {
    this.started = null;
    void this.node.schedule({ output: audioContext().currentTime, active: false });
  }

  levels(vocals: number, backing: number, effects: Effects = DRY) {
    this.room.set(1, effects);
    this.voice.gain.setTargetAtTime(vocals, audioContext().currentTime, 0.02);
    this.music.gain.setTargetAtTime(backing, audioContext().currentTime, 0.02);
  }

  dispose() {
    this.stop();
    void this.node.dropBuffers();
    this.node.disconnect();
    this.voice.disconnect();
    this.music.disconnect();
    this.room.dispose();
  }
}
