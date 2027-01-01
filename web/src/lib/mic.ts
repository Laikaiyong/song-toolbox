import { audioContext } from "./deck";
import { type Effects, VoiceEffects } from "./effects";
import { pitchOf } from "./pitch";
import { microphone } from "./recorder";

/** The live microphone, for the pitch guide and for singers who want to hear themselves. Nothing is kept. */
export class Mic {
  private samples: Float32Array<ArrayBuffer>;
  private monitor: VoiceEffects | null = null;

  private constructor(private stream: MediaStream, private source: MediaStreamAudioSourceNode, private ear: AnalyserNode) {
    this.samples = new Float32Array(ear.fftSize);
  }

  static async open(): Promise<Mic> {
    const context = audioContext();
    await context.resume();
    const stream = await microphone();
    const source = context.createMediaStreamSource(stream);
    const ear = new AnalyserNode(context, { fftSize: 2048 });
    source.connect(ear);
    return new Mic(stream, source, ear);
  }

  get pitch(): number | null {
    this.ear.getFloatTimeDomainData(this.samples);
    return pitchOf(this.samples, audioContext().sampleRate);
  }

  /** Plays the voice. It does not go through the volume of the song. */
  async play(volume: number, effects: Effects) {
    if (!this.monitor) {
      const made = await VoiceEffects.make(audioContext().destination);
      if (this.monitor || !this.stream.active) return made.dispose();
      this.monitor = made;
      this.source.connect(made.input);
    }
    this.monitor.set(volume, effects);
  }

  mute() {
    if (!this.monitor) return;
    this.source.disconnect(this.monitor.input);
    this.monitor.dispose();
    this.monitor = null;
  }

  close() {
    this.mute();
    this.source.disconnect();
    this.stream.getTracks().forEach((track) => track.stop());
  }
}
