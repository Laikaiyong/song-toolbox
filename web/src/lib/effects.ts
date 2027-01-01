import { audioContext } from "./deck";

export type Effects = { reverb: number; echo: number };
const NAMES = ["reverb", "echo"] as const;

let loaded: Promise<AudioBuffer[]> | null = null;
/** The engine makes these two sounds and uses them for saved files too, so both sound the same. */
function sounds() {
  loaded ??= Promise.all(NAMES.map((name) => fetch(`/api/effects/${name}.wav`).then((r) => r.arrayBuffer()).then((data) => audioContext().decodeAudioData(data))));
  loaded.catch(() => { loaded = null; });
  return loaded;
}

/** A voice, dry, with its reverb and echo beside it. Connect the voice to `input`. */
export class VoiceEffects {
  private constructor(readonly input: GainNode, private out: GainNode, private wet: GainNode[]) {}

  static async make(destination: AudioNode): Promise<VoiceEffects> {
    const context = audioContext();
    const buffers = await sounds();
    const input = context.createGain();
    const out = context.createGain();
    input.connect(out);
    const wet = buffers.map((buffer) => {
      const room = new ConvolverNode(context, { disableNormalization: true, buffer });
      const gain = new GainNode(context, { gain: 0 });
      input.connect(room).connect(gain).connect(out);
      return gain;
    });
    out.connect(destination);
    return new VoiceEffects(input, out, wet);
  }

  set(voice: number, effects: Effects) {
    const now = audioContext().currentTime;
    this.out.gain.setTargetAtTime(voice, now, 0.01);
    NAMES.forEach((name, i) => this.wet[i]!.gain.setTargetAtTime(effects[name], now, 0.01));
  }

  dispose() {
    this.out.disconnect();
  }
}
