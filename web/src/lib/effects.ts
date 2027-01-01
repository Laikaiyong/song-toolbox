import { audioContext } from "./deck";

export type Effects = { reverb: number; echo: number };
/** As in `effects.py`: tails add loudness, and a loud song would crackle. */
const level = ({ reverb, echo }: Effects) => 1 / Math.sqrt(1 + 4.7 * reverb ** 2 + 2 * echo ** 2);
const NAMES = ["reverb", "echo"] as const;

let loaded: Promise<AudioBuffer[]> | null = null;
/** The engine makes these two sounds and uses them for saved files too, so both sound the same. */
function sounds() {
  loaded ??= Promise.all(NAMES.map((name) => fetch(`/api/effects/${name}.wav`).then((r) => r.arrayBuffer()).then((data) => audioContext().decodeAudioData(data))));
  loaded.catch(() => { loaded = null; });
  return loaded;
}

export const DRY: Effects = { reverb: 0, echo: 0 };

/** A sound, dry, with its reverb and echo beside it. Connect the sound to `input`. */
export class Room {
  private constructor(readonly input: GainNode, private out: GainNode, private wet: { tail: ConvolverNode; gain: GainNode; on: boolean }[]) {}

  static async make(destination: AudioNode): Promise<Room> {
    const context = audioContext();
    const buffers = await sounds();
    const input = context.createGain();
    const out = context.createGain();
    input.connect(out);
    const wet = buffers.map((buffer) => {
      const tail = new ConvolverNode(context, { disableNormalization: true, buffer });
      const gain = new GainNode(context, { gain: 0 });
      tail.connect(gain).connect(out);
      return { tail, gain, on: false };
    });
    out.connect(destination);
    return new Room(input, out, wet);
  }

  set(volume: number, effects: Effects) {
    const now = audioContext().currentTime;
    this.out.gain.setTargetAtTime(volume * level(effects), now, 0.01);
    NAMES.forEach((name, i) => {
      const wet = this.wet[i]!;
      wet.gain.gain.setTargetAtTime(effects[name], now, 0.01);
      // A tail takes work to compute even when it is silent, so an unused one is unplugged.
      if (effects[name] > 0 === wet.on) return;
      wet.on = !wet.on;
      if (wet.on) this.input.connect(wet.tail);
      else this.input.disconnect(wet.tail);
    });
  }

  dispose() {
    this.out.disconnect();
  }
}
