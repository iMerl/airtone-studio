/**
 * 取证分析通用工具：声道拆分、频谱遍历、统计。
 * 全部纯 TS，无第三方依赖；FFT 复用 ../fft，窗函数复用 ../window。
 */
import { fft } from "../fft";
import { hannWindow } from "../window";

export { hannWindow };

export interface FeatureOutput {
  /** 0..1，越高越像生成音频；仅用于证据排序 */
  score: number;
  detail: string;
  metrics: Record<string, number | string | boolean | null>;
}

export function toMono(samples: Float32Array, numChannels: number): Float32Array {
  if (numChannels <= 1) return samples;
  const frames = Math.floor(samples.length / numChannels);
  const out = new Float32Array(frames);
  for (let i = 0; i < frames; i++) {
    let s = 0;
    for (let c = 0; c < numChannels; c++) s += samples[i * numChannels + c]!;
    out[i] = s / numChannels;
  }
  return out;
}

export function toChannels(samples: Float32Array, numChannels: number): Float32Array[] {
  if (numChannels <= 1) return [samples];
  const frames = Math.floor(samples.length / numChannels);
  const chs: Float32Array[] = [];
  for (let c = 0; c < numChannels; c++) chs.push(new Float32Array(frames));
  for (let i = 0; i < frames; i++) {
    for (let c = 0; c < numChannels; c++) chs[c]![i] = samples[i * numChannels + c]!;
  }
  return chs;
}

export function mean(xs: ArrayLike<number>): number {
  if (!xs.length) return 0;
  let s = 0;
  for (let i = 0; i < xs.length; i++) s += xs[i]!;
  return s / xs.length;
}

export function std(xs: ArrayLike<number>, m = mean(xs)): number {
  if (xs.length < 2) return 0;
  let s = 0;
  for (let i = 0; i < xs.length; i++) {
    const d = xs[i]! - m;
    s += d * d;
  }
  return Math.sqrt(s / xs.length);
}

export function median(values: number[]): number {
  if (!values.length) return 0;
  const s = values.slice().sort((a, b) => a - b);
  return quantileSorted(s, 0.5);
}

export function quantileSorted(sorted: number[], p: number): number {
  if (!sorted.length) return 0;
  const idx = (sorted.length - 1) * p;
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  if (lo === hi) return sorted[lo]!;
  const w = idx - lo;
  return sorted[lo]! * (1 - w) + sorted[hi]! * w;
}

export function clamp01(x: number): number {
  return Math.max(0, Math.min(1, x));
}

export function powToDb(x: number): number {
  return 10 * Math.log10(Math.max(x, 1e-20));
}

/**
 * 逐帧计算幅度谱。窗函数为周期 Hann，hop 默认 50% 重叠。
 * 回调内必须同步消费 mag（复用同一块内存）。
 */
export function forEachSpectrum(
  mono: Float32Array,
  fftSize: number,
  hop: number,
  cb: (mag: Float32Array, frameIndex: number, startSample: number) => void,
): number {
  const re = new Array<number>(fftSize).fill(0);
  const im = new Array<number>(fftSize).fill(0);
  const win = hannWindow(fftSize);
  const bins = fftSize >> 1;
  const mag = new Float32Array(bins);
  let index = 0;
  for (let start = 0; start + fftSize <= mono.length; start += hop) {
    for (let i = 0; i < fftSize; i++) {
      re[i] = mono[start + i]! * win[i]!;
      im[i] = 0;
    }
    fft(re, im);
    for (let b = 0; b < bins; b++) mag[b] = Math.hypot(re[b]!, im[b]!);
    cb(mag, index, start);
    index++;
  }
  return index;
}

export function cosineSimilarity(a: ArrayLike<number>, b: ArrayLike<number>): number {
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i++) {
    const x = a[i]!;
    const y = b[i]!;
    dot += x * y;
    na += x * x;
    nb += y * y;
  }
  if (na <= 0 || nb <= 0) return 0;
  return dot / Math.sqrt(na * nb);
}
