/**
 * 可听水印定位与谱修补：只针对“长时间稳定存在的窄带峰”（提示音/试听水印/固定标记音）。
 * 不尝试去除 SynthID / C2PA 等不可听来源凭证。
 */
import { fft, ifft } from "../fft";
import { hannWindow } from "../window";

const FFT_SIZE = 2048;
const HOP = 512;

export interface ToneCandidate {
  freqHz: number;
  /** 该频点在分析帧中出现的比例 */
  presence: number;
  meanMagnitude: number;
}

export interface RepairRegion {
  startSec: number;
  endSec: number;
  lowHz: number;
  highHz: number;
}

export interface ToneScan {
  candidates: ToneCandidate[];
  frames: number;
  durationSec: number;
}

export interface ToneRegionScan extends ToneScan {
  regions: RepairRegion[];
}

interface RawScan {
  presence: Float64Array;
  magSum: Float64Array;
  frameCount: number;
  binHz: number;
  frameBaselines: Float64Array;
}

function scanBins(mono: Float32Array, sampleRate: number): RawScan {
  const bins = FFT_SIZE >> 1;
  const frameCount = Math.max(0, Math.floor((mono.length - FFT_SIZE) / HOP) + 1);
  const presence = new Float64Array(bins);
  const magSum = new Float64Array(bins);
  const frameBaselines = new Float64Array(frameCount);
  if (frameCount <= 0) return { presence, magSum, frameCount: 0, binHz: sampleRate / FFT_SIZE, frameBaselines };

  const win = hannWindow(FFT_SIZE);
  const re = new Array<number>(FFT_SIZE).fill(0);
  const im = new Array<number>(FFT_SIZE).fill(0);
  const mags = new Float64Array(bins);

  for (let f = 0; f < frameCount; f++) {
    const start = f * HOP;
    for (let i = 0; i < FFT_SIZE; i++) {
      re[i] = mono[start + i]! * win[i]!;
      im[i] = 0;
    }
    fft(re, im);
    for (let b = 1; b < bins; b++) mags[b] = Math.hypot(re[b]!, im[b]!);

    const sorted = Array.from(mags.subarray(1)).sort((a, b) => a - b);
    const baseline = sorted[Math.floor(sorted.length * 0.5)] ?? 0;
    frameBaselines[f] = baseline;

    for (let b = 2; b < bins - 2; b++) {
      const m = mags[b]!;
      if (m < 1e-4) continue;
      // 与局部谱底（±6 bin）和全帧中位数同时比较，避免宽带噪声抬高门限
      const local = (mags[Math.max(1, b - 6)]! + mags[Math.min(bins - 1, b + 6)]!) * 0.5;
      if (m < local * 4 || m < baseline * 3) continue;
      // Hann 主瓣约 ±2 bin，用 b±2 判断局部峰，避免把主瓣肩部误当独立峰
      if (m > mags[Math.max(1, b - 2)]! * 1.2 && m > mags[Math.min(bins - 1, b + 2)]! * 1.2) {
        presence[b] = presence[b]! + 1;
        magSum[b] = magSum[b]! + m;
      }
    }
  }
  return { presence, magSum, frameCount, binHz: sampleRate / FFT_SIZE, frameBaselines };
}

function pickCandidates(scan: RawScan, sampleRate: number): ToneCandidate[] {
  const bins = scan.presence.length;
  const candidates: ToneCandidate[] = [];
  for (let b = 4; b < bins - 4; b++) {
    const p = scan.presence[b]! / Math.max(1, scan.frameCount);
    const freq = b * scan.binHz;
    if (p < 0.3) continue;
    if (freq < 1500 || freq > sampleRate * 0.47) continue;
    if (scan.magSum[b]! < scan.magSum[Math.max(1, b - 2)]! * 1.5 || scan.magSum[b]! < scan.magSum[Math.min(bins - 1, b + 2)]! * 1.5) continue;
    candidates.push({
      freqHz: Math.round(freq),
      presence: Number(p.toFixed(3)),
      meanMagnitude: scan.magSum[b]! / Math.max(1, scan.presence[b]!),
    });
  }
  candidates.sort((a, b) => b.presence - a.presence || a.freqHz - b.freqHz);
  const merged: ToneCandidate[] = [];
  for (const c of candidates) {
    if (merged.some(m => Math.abs(m.freqHz - c.freqHz) < 30)) continue;
    merged.push(c);
    if (merged.length >= 12) break;
  }
  return merged;
}

export function detectNarrowbandTones(mono: Float32Array, sampleRate: number): ToneScan {
  const raw = scanBins(mono, sampleRate);
  return {
    candidates: pickCandidates(raw, sampleRate),
    frames: raw.frameCount,
    durationSec: mono.length / sampleRate,
  };
}

/**
 * 检测候选音调，并把它们出现的帧聚合成可修补的时间区间。
 * 需要第二遍扫描，因此只在净化任务里调用。
 */
export function detectToneRegions(mono: Float32Array, sampleRate: number): ToneRegionScan {
  const raw = scanBins(mono, sampleRate);
  const candidates = pickCandidates(raw, sampleRate);
  if (!candidates.length || raw.frameCount === 0) {
    return { candidates, frames: raw.frameCount, durationSec: mono.length / sampleRate, regions: [] };
  }

  const win = hannWindow(FFT_SIZE);
  const re = new Array<number>(FFT_SIZE).fill(0);
  const im = new Array<number>(FFT_SIZE).fill(0);
  const bins = raw.presence.length;
  const targetBins = candidates.map(c => Math.round(c.freqHz / raw.binHz)).filter(b => b > 2 && b < bins - 2);

  const hits: number[][] = targetBins.map(() => []);
  const mags = new Float64Array(bins);
  for (let f = 0; f < raw.frameCount; f++) {
    const start = f * HOP;
    for (let i = 0; i < FFT_SIZE; i++) {
      re[i] = mono[start + i]! * win[i]!;
      im[i] = 0;
    }
    fft(re, im);
    for (let b = 1; b < bins; b++) mags[b] = Math.hypot(re[b]!, im[b]!);
    const baseline = raw.frameBaselines[f]!;
    for (let t = 0; t < targetBins.length; t++) {
      const b = targetBins[t]!;
      const m = mags[b]!;
      if (m < 1e-4) continue;
      const local = (mags[Math.max(1, b - 6)]! + mags[Math.min(bins - 1, b + 6)]!) * 0.5;
      if (m < local * 4 || m < baseline * 3) continue;
      if (m > mags[Math.max(1, b - 2)]! * 1.2 && m > mags[Math.min(bins - 1, b + 2)]! * 1.2) {
        hits[t]!.push(f);
      }
    }
  }

  const regions: RepairRegion[] = [];
  for (let t = 0; t < targetBins.length; t++) {
    const frames = hits[t]!;
    if (frames.length < 4) continue;
    const freq = targetBins[t]! * raw.binHz;
    let runStart = frames[0]!;
    let prev = frames[0]!;
    for (let i = 1; i <= frames.length; i++) {
      const cur = frames[i];
      if (cur !== undefined && cur - prev <= 12) {
        prev = cur;
        continue;
      }
      const startSec = Math.max(0, (runStart * HOP) / sampleRate);
      const endSec = Math.min(mono.length / sampleRate, (prev * HOP + FFT_SIZE) / sampleRate);
      if (endSec - startSec >= 0.08) {
        regions.push({
          startSec: Math.round(startSec * 1000) / 1000,
          endSec: Math.round(endSec * 1000) / 1000,
          lowHz: Math.max(20, Math.round(freq - 80)),
          highHz: Math.round(freq + 80),
        });
      }
      if (cur === undefined) break;
      runStart = cur;
      prev = cur;
    }
  }

  regions.sort((a, b) => a.startSec - b.startSec || a.lowHz - b.lowHz);
  return { candidates, frames: raw.frameCount, durationSec: mono.length / sampleRate, regions };
}

export interface RepairResult {
  output: Float32Array;
  /** 与 regions 一一对应的衰减量（dB） */
  attenuationDb: number[];
}

/**
 * 谱修补：目标时间/频带内的幅度替换为带边插值，并随机化相位，避免残留可听音调。
 * Hann 窗 + 75% 重叠 OLA，结束后按窗平方和归一化。
 */
export function repairNarrowband(
  mono: Float32Array,
  sampleRate: number,
  regions: RepairRegion[],
  aggressiveness: number,
): RepairResult {
  const out = new Float32Array(mono.length);
  if (!regions.length) {
    out.set(mono);
    return { output: out, attenuationDb: [] };
  }

  const norm = new Float32Array(mono.length);
  const win = hannWindow(FFT_SIZE);
  const re = new Array<number>(FFT_SIZE).fill(0);
  const im = new Array<number>(FFT_SIZE).fill(0);
  const binHz = sampleRate / FFT_SIZE;
  const bins = FFT_SIZE >> 1;
  const hop = FFT_SIZE >> 2;

  const frameCount = Math.max(0, Math.floor((mono.length - FFT_SIZE) / hop) + 1);
  const before = new Float64Array(regions.length);
  const after = new Float64Array(regions.length);

  let rng = 0x2545f491;
  const rand = () => {
    rng ^= rng << 13; rng >>>= 0;
    rng ^= rng >>> 17;
    rng ^= rng << 5; rng >>>= 0;
    return rng / 0xffffffff;
  };

  for (let f = 0; f < frameCount; f++) {
    const start = f * hop;
    const tSec = (start + FFT_SIZE / 2) / sampleRate;
    for (let i = 0; i < FFT_SIZE; i++) {
      re[i] = mono[start + i]! * win[i]!;
      im[i] = 0;
    }
    fft(re, im);

    for (let r = 0; r < regions.length; r++) {
      const region = regions[r]!;
      if (tSec < region.startSec || tSec > region.endSec) continue;
      const binLo = Math.max(2, Math.floor(region.lowHz / binHz));
      const binHi = Math.min(bins - 2, Math.ceil(region.highHz / binHz));
      if (binHi <= binLo) continue;

      const edgeAvg = (Math.hypot(re[binLo - 2]!, im[binLo - 2]!) + Math.hypot(re[binHi + 2]!, im[binHi + 2]!)) * 0.5;

      for (let b = binLo; b <= binHi; b++) {
        const m = Math.hypot(re[b]!, im[b]!);
        before[r] = before[r]! + m * m;
        const newMag = m * (1 - aggressiveness) + edgeAvg * 0.35 * aggressiveness;
        after[r] = after[r]! + newMag * newMag;
        const phase = rand() * Math.PI * 2;
        re[b] = newMag * Math.cos(phase);
        im[b] = newMag * Math.sin(phase);
      }
    }

    // 重建 Hermitian 对称后做 IFFT（ifft 内部已归一化）
    for (let b = 1; b < bins; b++) {
      re[FFT_SIZE - b] = re[b]!;
      im[FFT_SIZE - b] = -im[b]!;
    }
    ifft(re, im);
    for (let i = 0; i < FFT_SIZE; i++) {
      const idx = start + i;
      if (idx >= out.length) break;
      out[idx] = out[idx]! + re[i]! * win[i]!;
      norm[idx] = norm[idx]! + win[i]! * win[i]!;
    }
  }

  for (let i = 0; i < out.length; i++) {
    const n = norm[i]!;
    // 首尾未被任何帧覆盖的采样点直接沿用原始信号，避免边缘静音
    out[i] = n > 1e-6 ? out[i]! / n : mono[i]!;
  }

  const attenuationDb = regions.map((_, i) => {
    const b = before[i]!;
    const a = after[i]!;
    if (b <= 1e-20 || a <= 1e-20) return 0;
    return Math.round(10 * Math.log10(b / a) * 10) / 10;
  });

  return { output: out, attenuationDb };
}
