declare module "signalsmith-stretch" {
  export type Change = {
    output?: number;
    active?: boolean;
    input?: number;
    rate?: number;
    semitones?: number;
    loopStart?: number;
    loopEnd?: number;
  };
  export type StretchNode = AudioWorkletNode & {
    schedule(change: Change): Promise<unknown>;
    addBuffers(channels: Float32Array[], transfer?: Transferable[]): Promise<number>;
    dropBuffers(): Promise<unknown>;
  };
  export default function SignalsmithStretch(
    context: AudioContext,
    options?: AudioWorkletNodeOptions,
  ): Promise<StretchNode>;
}
