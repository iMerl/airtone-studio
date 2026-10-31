/**
 * 频谱特征：有效带宽截止、高频能量占比、滚降斜率、谱平坦度。
 * 生成式模型常见“高频过早平滑衰减”或“砖墙式截止”，但低码率有损编码也会造成同样现象，
 * 因此调用方需要结合容器编码信息做降权。
 */
import { clamp01, forEachSpectrum, powToDb, quantileSorted, type FeatureOutput } from "./common";

const FFT_SIZE = 4096;
const HOP = 2048;

export interface SpectralAnalysis extends FeatureOutput {
  nyquist: number;
  cutoffHz: number;
  hfRatio: number;
  slopeDbPerKhz: number;
  flatness: number;
  spectrumPreview: number[];
}

function movingAverage(xs: Float64Array, radius: number): Float64Array {
  const out = new Float64Array(xs.length);
  for (let i = 0; i < xs.length; i++) {
    let s = 0;
    let n = 0;
    for (let j = Math.max(0, i - radius); j <= Math.min(xs.length - 1, i + radius); j++) {
      s += xs[j]!;
      n++;
    }
    out[i] = s / Math.max(1, n);
  }
  return out;
}

function linearSlope(xs: number[], ys: number[]): number {
  const n = xs.length;
  if (n < 2) return 0;
  const mx = xs.reduce((a, b) => a + b, 0) / n;
  const my = ys.reduce((a, b) => a + b, 0) / n;
  let num = 0;
  let den = 0;
  for (let i = 0; i < n; i++) {
    num += (xs[i]! - mx) * (ys[i]! - my);
    den += (xs[i]! - mx) ** 2;
  }
  return den > 0 ? num / den : 0;
}

export function analyzeSpectrum(mono: Float32Array, sampleRate: number): SpectralAnalysis {
  const bins = FFT_SIZE >> 1;
  const avgPower = new Float64Array(bins);
  let frames = 0;

  forEachSpectrum(mono, FFT_SIZE, HOP, (mag) => {
    for (let b = 1; b < bins; b++) {
      const m = mag[b]!;
      avgPower[b] = avgPower[b]! + m * m;
    }
    frames++;
  });

  const nyquist = sampleRate / 2;
  if (frames === 0) {
    return {
      score: 0.4,
      detail: "音频过短，无法建立频谱统计",
      metrics: { frames: 0 },
      nyquist,
      cutoffHz: 0,
      hfRatio: 0,
      slopeDbPerKhz: 0,
      flatness: 0,
      spectrumPreview: [],
    };
  }

  const avgDb = new Float64Array(bins);
  for (let b = 1; b < bins; b++) avgDb[b] = powToDb(avgPower[b]! / frames);
  const smoothDb = movingAverage(avgDb, 2);

  // 参考峰值：300 Hz – 8 kHz（避开 DC 与超高频）
  const loBin = Math.max(1, Math.floor((300 / nyquist) * bins));
  const hiBin = Math.min(bins - 1, Math.ceil((8000 / nyquist) * bins));
  let peakDb = -Infinity;
  for (let b = loBin; b <= hiBin; b++) peakDb = Math.max(peakDb, smoothDb[b]!);
  const threshold = peakDb - 50;

  // 有效带宽截止：从最高频向下找第一个超过阈值的平滑点
  let cutoffHz = nyquist;
  for (let b = bins - 1; b >= 1; b--) {
    if (smoothDb[b]! > threshold) {
      cutoffHz = (b / bins) * nyquist;
      break;
    }
  }

  let totalPower = 0;
  let hfPower = 0;
  const hfBin = Math.ceil((16000 / nyquist) * bins);
  for (let b = 1; b < bins; b++) {
    const p = avgPower[b]!;
    totalPower += p;
    if (b >= hfBin) hfPower += p;
  }
  const hfRatio = totalPower > 0 ? hfPower / totalPower : 0;

  // 8 kHz 以上每 kHz 的衰减斜率（dB/kHz）
  const xs: number[] = [];
  const ys: number[] = [];
  const startBin = Math.max(1, Math.floor((8000 / nyquist) * bins));
  const endBin = Math.min(bins - 1, Math.ceil((Math.min(20000, nyquist) / nyquist) * bins));
  for (let b = startBin; b <= endBin; b++) {
    xs.push((b / bins) * nyquist / 1000);
    ys.push(smoothDb[b]!);
  }
  const slopeDbPerKhz = linearSlope(xs, ys);

  // 谱平坦度（1k–8 kHz）：几何均值 / 算术均值
  let logSum = 0;
  let linSum = 0;
  let count = 0;
  const fLo = Math.max(1, Math.floor((1000 / nyquist) * bins));
  const fHi = Math.min(bins - 1, Math.ceil((8000 / nyquist) * bins));
  for (let b = fLo; b <= fHi; b++) {
    const p = avgPower[b]! / frames;
    logSum += Math.log(Math.max(p, 1e-20));
    linSum += p;
    count++;
  }
  const geo = count ? Math.exp(logSum / count) : 0;
  const ari = count ? linSum / count : 0;
  const flatness = ari > 0 ? geo / ari : 0;

  // 频谱预览：96 段对数频段
  const preview: number[] = [];
  const previewBands = 96;
  const fMin = 30;
  const fMax = Math.max(nyquist, 100);
  for (let i = 0; i < previewBands; i++) {
    const f0 = fMin * Math.pow(fMax / fMin, i / previewBands);
    const f1 = fMin * Math.pow(fMax / fMin, (i + 1) / previewBands);
    const b0 = Math.max(1, Math.floor((f0 / nyquist) * bins));
    const b1 = Math.max(b0, Math.min(bins - 1, Math.ceil((f1 / nyquist) * bins)));
    let s = 0;
    for (let b = b0; b <= b1; b++) s += avgPower[b]! / frames;
    const dbv = powToDb(s / Math.max(1, b1 - b0 + 1));
    preview.push(Math.round(Math.max(-100, Math.min(0, dbv - peakDb)) * 10) / 10);
  }

  let score: number;
  if (nyquist < 16000) {
    score = 0.35;
  } else if (nyquist >= 21000) {
    if (cutoffHz < 16500) score = 0.9;
    else if (cutoffHz < 18200) score = 0.7;
    else if (hfRatio < 0.0015) score = 0.75;
    else if (hfRatio < 0.005) score = 0.6;
    else if (hfRatio < 0.012) score = 0.4;
    else score = 0.18;
  } else {
    score = 0.4;
  }
  // 极平坦且一直延伸到 Nyquist：常见于噪声填充/上采样，稍微抬一点
  if (slopeDbPerKhz > -0.6 && cutoffHz > 19000) score = Math.max(score, 0.55);

  return {
    score: clamp01(score),
    detail: `有效带宽截止 ${Math.round(cutoffHz)} Hz · 16 kHz 以上能量占比 ${(hfRatio * 100).toFixed(2)}% · 8 kHz 以上斜率 ${slopeDbPerKhz.toFixed(2)} dB/kHz`,
    metrics: {
      cutoff_hz: Math.round(cutoffHz),
      hf_ratio: Number(hfRatio.toFixed(5)),
      slope_db_per_khz: Number(slopeDbPerKhz.toFixed(2)),
      spectral_flatness: Number(flatness.toFixed(5)),
      nyquist_hz: Math.round(nyquist),
      analyzed_frames: frames,
    },
    nyquist,
    cutoffHz,
    hfRatio,
    slopeDbPerKhz,
    flatness,
    spectrumPreview: preview,
  };
}

/** 给前端或调试用的分位数辅助（保留导出，避免重复实现） */
export function spectrumPercentile(values: number[], p: number): number {
  return quantileSorted(values.slice().sort((a, b) => a - b), p);
}
