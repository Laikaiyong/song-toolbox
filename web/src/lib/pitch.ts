import { audioContext } from "./deck";

const LISTEN_MS = 8000;
const STEADY_READINGS = 15;

/** Autocorrelation pitch of one window, as a MIDI note. Null for silence or noise. */
export function pitchOf(samples: Float32Array, rate: number): number | null {
  const n = samples.length;
  const half = n >> 1;
  let energy = 0;
  for (let i = 0; i < half; i++) energy += samples[i]! ** 2;
  if (energy / half < 1e-4) return null;

  const minLag = Math.floor(rate / 1000);
  const maxLag = Math.min(Math.ceil(rate / 60), half);
  const score = new Float32Array(maxLag + 1);
  for (let lag = minLag; lag <= maxLag; lag++) {
    let sum = 0;
    let other = 0;
    for (let i = 0; i < half; i++) {
      sum += samples[i]! * samples[i + lag]!;
      other += samples[i + lag]! ** 2;
    }
    score[lag] = sum / Math.sqrt(energy * other || 1);
  }
  const best = score.reduce((a, b) => Math.max(a, b), 0);
  if (best < 0.85) return null;
  // The first strong peak is the real note. Later peaks are octaves below it.
  for (let lag = minLag + 1; lag < maxLag; lag++) {
    if (score[lag]! > best * 0.93 && score[lag]! >= score[lag - 1]! && score[lag]! >= score[lag + 1]!) {
      return 69 + 12 * Math.log2(rate / lag / 440);
    }
  }
  return null;
}

/** Listen until one note is held steadily. */
export async function listen(onNote: (midi: number) => void) {
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
  });
  const context = audioContext();
  await context.resume();
  const source = context.createMediaStreamSource(stream);
  const analyser = context.createAnalyser();
  analyser.fftSize = 4096;
  source.connect(analyser);
  const samples = new Float32Array(analyser.fftSize);

  let stop = () => {};
  const result = new Promise<number | null>((resolve) => {
    let held: number[] = [];
    const finish = (midi: number | null) => {
      clearInterval(timer);
      clearTimeout(limit);
      source.disconnect();
      stream.getTracks().forEach((track) => track.stop());
      resolve(midi);
    };
    const timer = setInterval(() => {
      analyser.getFloatTimeDomainData(samples);
      const midi = pitchOf(samples, context.sampleRate);
      if (midi === null) return;
      onNote(midi);
      held = held.length && Math.abs(midi - held[0]!) < 0.8 ? [...held, midi] : [midi];
      if (held.length >= STEADY_READINGS) finish(Math.round(held.reduce((a, b) => a + b) / held.length));
    }, 60);
    const limit = setTimeout(() => finish(null), LISTEN_MS);
    stop = () => finish(null);
  });
  return { result, stop };
}
