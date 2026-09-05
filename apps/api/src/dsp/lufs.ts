/**
 * EBU R128 / ITU-R BS.1770-4 响度测量（纯 TS）。
 * K-weighting → 400ms gated integrated loudness（LUFS）+ 3s LRA + 4x true peak。
 * 用于替换 ffmpeg loudnorm 的响度分析部分，得到真实 integrated LUFS / LRA / true peak。
 */
import { Biquad, applyBiquad } from "./biquad";

const ABS_GATE_LUFS = -70;
const REL_GATE_LU = -10;
const LRA_REL_GATE_LU = -20;
const TRUE_PEAK_OVERSAMPLE = 4;
const TRUE_PEAK_HALF_TAPS = 12;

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

function blockMeanSquares(kChannels: Float32Array[], start: number, len: number): number {
  let sum = 0;
  for (const ch of kChannels) {
    let acc = 0;
    for (let i = start; i < start + len; i++) {
      const v = ch[i]!;
      acc += v * v;
    }
    sum += acc / len;
  }
  return sum / kChannels.length;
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
  const blocks: number[] = [];
  for (let start = 0; start + blockSize <= n; start += step) blocks.push(blockMeanSquares(kChannels, start, blockSize));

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
  const st: number[] = [];
  for (let start = 0; start + blockSize <= n; start += step) {
    const z = blockMeanSquares(kChannels, start, blockSize);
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

function truePeakDb(channels: Float32Array[]): number {
  const L = TRUE_PEAK_OVERSAMPLE;
  const half = TRUE_PEAK_HALF_TAPS;
  const taps = half * 2 + 1;
  // 预计算 4x polyphase sinc 系数（Blackman 窗）
  const phases: number[][] = [];
  for (let p = 0; p < L; p++) {
    const c: number[] = new Array(taps);
    for (let k = -half; k <= half; k++) {
      const t = k + p / L;
      let v: number;
      if (t === 0) v = 1;
      else v = Math.sin(Math.PI * t) / (Math.PI * t);
      const win = 0.42 + 0.5 * Math.cos((Math.PI * t) / half) + 0.08 * Math.cos((2 * Math.PI * t) / half);
      c[k + half] = v * win;
    }
    phases.push(c);
  }

  let peak = 0;
  for (const ch of channels) {
    const n = ch.length;
    for (let i = 0; i < n; i++) {
      for (let p = 0; p < L; p++) {
        const c = phases[p]!;
        let acc = 0;
        for (let k = -half; k <= half; k++) {
          const idx = i + k;
          if (idx >= 0 && idx < n) acc += ch[idx]! * c[k + half]!;
        }
        const a = Math.abs(acc);
        if (a > peak) peak = a;
      }
    }
  }
  return 20 * Math.log10(peak + 1e-9);
}

export function measureLoudness(samples: Float32Array, numChannels: number, sampleRate: number): LoudnessMeasurement {
  const channels = splitChannels(samples, numChannels);
  const kChannels = kWeightChannels(channels, sampleRate);
  return {
    integratedLufs: integratedFromK(kChannels, sampleRate),
    lraLu: lraFromK(kChannels, sampleRate),
    truePeakDb: truePeakDb(channels),
  };
}

export function measureIntegratedLufs(samples: Float32Array, numChannels: number, sampleRate: number): number {
  const channels = splitChannels(samples, numChannels);
  const kChannels = kWeightChannels(channels, sampleRate);
  return integratedFromK(kChannels, sampleRate);
}
