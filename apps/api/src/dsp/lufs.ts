/**
 * EBU R128 / ITU-R BS.1770-4 响度测量（纯 TS）。
 * K-weighting → 400ms gated integrated loudness（LUFS）+ 3s LRA + 4x true peak。
 * 用于替换 ffmpeg loudnorm 的响度分析部分，得到真实 integrated LUFS / LRA / true peak。
 */
import { Biquad, applyBiquad } from "./biquad";
import { measureTruePeakDb } from "./true-peak";

const ABS_GATE_LUFS = -70;
const REL_GATE_LU = -10;
const LRA_REL_GATE_LU = -20;

export interface LoudnessMeasurement {
  integratedLufs: number;
  lraLu: number;
  truePeakDb: number;
}

function splitChannels(interleaved: Float32Array, channels: number): Float32Array[] {
  if (channels <= 1) return [interleaved];
  const frames = Math.floor(interleaved.length / channels);
  const chs: Float32Array[] = [];
  for (let c = 0; c < channels; c++) chs.push(new Float32Array(frames));
  for (let i = 0; i < frames; i++) for (let c = 0; c < channels; c++) chs[c]![i] = interleaved[i * channels + c]!;
  return chs;
}

function kWeightFilters(sampleRate: number): Biquad[] {
  return [
    // 高频 shelf +4dB @1681.97Hz（RBJ 近似 BS.1770 K-weighting）
    new Biquad("highshelf", sampleRate, 1681.974450455533, 0.7071752369554196, 3.999843853973347),
    // 高通 @38.135Hz
    new Biquad("highpass", sampleRate, 38.13547087602444, 0.5003270373238773, 0),
  ];
}

function kWeightChannels(channels: Float32Array[], sampleRate: number): Float32Array[] {
  return channels.map(ch => applyBiquad(ch, kWeightFilters(sampleRate)));
}

// 平方前缀和：把块能量从 O(块长) 降为 O(1)，使多次测量（闭环收敛）保持可用耗时
function prefixSquares(ch: Float32Array): Float64Array {
  const p = new Float64Array(ch.length + 1);
  let acc = 0;
  for (let i = 0; i < ch.length; i++) {
    const v = ch[i]!;
    acc += v * v;
    p[i + 1] = acc;
  }
  return p;
}

function blockMeanSquares(prefixes: Float64Array[], start: number, len: number): number {
  let sum = 0;
  for (const p of prefixes) sum += (p[start + len]! - p[start]!) / len;
  // BS.1770-4：各声道能量按权重求和（L/R 权重均为 1.0），不能求平均，
  // 否则立体声会低 3.01 dB，归一化会整体多推 3 dB。
  return sum;
}

function mean(xs: number[]): number {
  let s = 0;
  for (const x of xs) s += x;
  return xs.length ? s / xs.length : 0;
}

function absGatePower(): number {
  return Math.pow(10, (ABS_GATE_LUFS + 0.691) / 10);
}

function integratedFromK(kChannels: Float32Array[], sampleRate: number): number {
  const blockSize = Math.round(0.4 * sampleRate);
  const step = Math.round(0.1 * sampleRate);
  const n = kChannels[0]!.length;
  const threshold = absGatePower();
  const prefixes = kChannels.map(prefixSquares);
  const blocks: number[] = [];
  for (let start = 0; start + blockSize <= n; start += step) blocks.push(blockMeanSquares(prefixes, start, blockSize));

  const gatedAbs = blocks.filter(z => z > threshold);
  if (!gatedAbs.length) return ABS_GATE_LUFS;
  const meanAbs = mean(gatedAbs);
  const relThreshold = meanAbs * Math.pow(10, REL_GATE_LU / 10);
  const gated = gatedAbs.filter(z => z > relThreshold);
  const z = mean(gated.length ? gated : gatedAbs);
  return -0.691 + 10 * Math.log10(Math.max(z, 1e-12));
}

function lraFromK(kChannels: Float32Array[], sampleRate: number): number {
  const blockSize = Math.round(3.0 * sampleRate);
  const step = Math.round(0.1 * sampleRate);
  const n = kChannels[0]!.length;
  const threshold = absGatePower();
  const prefixes = kChannels.map(prefixSquares);
  const st: number[] = [];
  for (let start = 0; start + blockSize <= n; start += step) {
    const z = blockMeanSquares(prefixes, start, blockSize);
    if (z > threshold) st.push(-0.691 + 10 * Math.log10(z));
  }
  if (st.length < 2) return 0;
  const meanSt = mean(st);
  const relThreshold = meanSt + LRA_REL_GATE_LU;
  const gated = st.filter(l => l > relThreshold);
  if (gated.length < 2) return 0;
  const sorted = gated.slice().sort((a, b) => a - b);
  return percentile(sorted, 0.95) - percentile(sorted, 0.10);
}

function percentile(sorted: number[], p: number): number {
  const idx = (sorted.length - 1) * p;
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  if (lo === hi) return sorted[lo]!;
  const w = idx - lo;
  return sorted[lo]! * (1 - w) + sorted[hi]! * w;
}

export function measureLoudness(samples: Float32Array, numChannels: number, sampleRate: number): LoudnessMeasurement {
  const channels = splitChannels(samples, numChannels);
  const kChannels = kWeightChannels(channels, sampleRate);
  return {
    integratedLufs: integratedFromK(kChannels, sampleRate),
    lraLu: lraFromK(kChannels, sampleRate),
    truePeakDb: measureTruePeakDb(channels),
  };
}

export function measureIntegratedLufs(samples: Float32Array, numChannels: number, sampleRate: number): number {
  const channels = splitChannels(samples, numChannels);
  const kChannels = kWeightChannels(channels, sampleRate);
  return integratedFromK(kChannels, sampleRate);
}
