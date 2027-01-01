import { t } from "@/lib/i18n";
import { audioContext } from "./deck";

const PROCESSOR = `
registerProcessor("take", class extends AudioWorkletProcessor {
  constructor() { super(); this.block = new Float32Array(4096); this.used = 0; }
  process(inputs) {
    if (!this.used) this.time = currentTime;
    // Silence is kept too, so sample counts always match the clock.
    const input = inputs[0][0];
    if (input) this.block.set(input, this.used);
    this.used += 128;
    if (this.used === this.block.length) {
      this.port.postMessage({ time: this.time, block: this.block }, [this.block.buffer]);
      this.block = new Float32Array(4096);
      this.used = 0;
    }
    return true;
  }
});`;

let ready: Promise<void> | null = null;

export class MicrophoneError extends Error {}

/** The plain microphone, without the clean-up meant for calls. */
export const microphone = () =>
  navigator.mediaDevices
    .getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } })
    .catch(() => { throw new MicrophoneError(t("The microphone is not available. Allow Song Toolbox to use it, then try again.")); });

/** Records the microphone on the same clock that plays the song. */
export class Recorder {
  private blocks: Float32Array[] = [];
  private firstTime = 0;
  peak = 0;

  private constructor(
    private stream: MediaStream,
    private source: MediaStreamAudioSourceNode,
    private node: AudioWorkletNode,
  ) {
    node.port.onmessage = ({ data }: MessageEvent<{ time: number; block: Float32Array }>) => {
      // In a page that has played nothing yet, WebKit stamps the very first block 0, so the second one has the last word.
      if (this.blocks.length < 2) this.firstTime = data.time - (this.blocks.length * data.block.length) / audioContext().sampleRate;
      this.blocks.push(data.block);
      for (const sample of data.block) this.peak = Math.max(this.peak, Math.abs(sample));
    };
  }

  static async open(): Promise<Recorder> {
    const context = audioContext();
    await context.resume();
    const stream = await microphone();
    ready ??= context.audioWorklet.addModule(URL.createObjectURL(new Blob([PROCESSOR], { type: "text/javascript" })));
    await ready;
    const source = context.createMediaStreamSource(stream);
    const node = new AudioWorkletNode(context, "take", { channelCount: 1, channelCountMode: "explicit" });
    // It outputs silence, but some browsers only run nodes that lead to the speakers.
    source.connect(node).connect(context.destination);
    return new Recorder(stream, source, node);
  }

  /** Stop, and return the voice from the moment the singer heard the song begin. */
  finish(songBegan: number): Blob | null {
    const context = audioContext();
    this.close();
    const inputDelay = (this.stream.getAudioTracks()[0]?.getSettings() as { latency?: number }).latency ?? 0;
    const heard = songBegan + (context.outputLatency || 0) + inputDelay;
    const skip = Math.max(Math.round((heard - this.firstTime) * context.sampleRate), 0);
    const all = new Float32Array(this.blocks.length * 4096);
    this.blocks.forEach((block, i) => all.set(block, i * 4096));
    const voice = all.subarray(skip);
    return voice.length ? wav(voice, context.sampleRate) : null;
  }

  close() {
    this.source.disconnect();
    this.node.disconnect();
    this.stream.getTracks().forEach((track) => track.stop());
  }
}

function wav(samples: Float32Array, rate: number): Blob {
  const view = new DataView(new ArrayBuffer(44 + samples.length * 2));
  const text = (at: number, value: string) => [...value].forEach((c, i) => view.setUint8(at + i, c.charCodeAt(0)));
  text(0, "RIFF");
  view.setUint32(4, 36 + samples.length * 2, true);
  text(8, "WAVEfmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  text(36, "data");
  view.setUint32(40, samples.length * 2, true);
  samples.forEach((s, i) => view.setInt16(44 + i * 2, Math.max(-1, Math.min(1, s)) * 0x7fff, true));
  return new Blob([view], { type: "audio/wav" });
}
