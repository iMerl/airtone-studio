/**
 * 瞬态与微时序特征：能量包络峰间隔的抖动系数（CV）与起音锐度。
 * 真实演奏存在毫秒级不规则；完全量化的 loop 也会呈现低抖动，故权重刻意压低。
 */
import { clamp01, mean, std, type FeatureOutput } from "./common";

const HOP = 512;

export function analyzeTransient(mono: Float32Array, sampleRate: number): FeatureOutput {
  const frameCount = Math.floor(mono.length / HOP);
  if (frameCount < 32) {
    return { score: 0.4, detail: "素材过短，无法评估瞬态时序", metrics: { frames: frameCount } };
  }

  const energy = new Float64Array(frameCount);
  for (let f = 0; f < frameCount; f++) {
    let s = 0;
    const start = f * HOP;
    for (let i = start; i < start + HOP; i++) {
      const v = mono[i]!;
      s += v * v;
    }
    energy[f] = Math.sqrt(s / HOP);
  }

  const flux = new Float64Array(frameCount);
  for (let f = 1; f < frameCount; f++) flux[f] = Math.max(0, energy[f]! - energy[f - 1]!);

  const fluxMean = mean(flux);
  const fluxStd = std(flux, fluxMean);
  const peakThreshold = fluxMean + 1.6 * fluxStd;

  const peakFrames: number[] = [];
  for (let f = 2; f < frameCount - 2; f++) {
    const v = flux[f]!;
    if (v <= peakThreshold) continue;
    if (v >= flux[f - 1]! && v >= flux[f - 2]! && v >= flux[f + 1]! && v >= flux[f + 2]!) {
      peakFrames.push(f);
    }
  }

  const intervals: number[] = [];
  for (let i = 1; i < peakFrames.length; i++) {
    const dt = ((peakFrames[i]! - peakFrames[i - 1]!) * HOP) / sampleRate;
    if (dt >= 0.08 && dt <= 2.5) intervals.push(dt);
  }

  if (intervals.length < 8) {
    return {
      score: 0.38,
      detail: `检测到 ${intervals.length} 个有效节拍间隔，样本不足`,
      metrics: { intervals: intervals.length, peaks: peakFrames.length },
    };
  }

  const m = mean(intervals);
  const sd = std(intervals, m);
  const cv = m > 0 ? sd / m : 0;

  // 起音锐度：峰值帧能量相对前 3 帧均值的提升倍数
  let sharpness = 0;
  for (const f of peakFrames) {
    let prev = 0;
    for (let k = f - 3; k < f; k++) if (k >= 0) prev += energy[k]!;
    prev /= 3;
    sharpness += prev > 1e-9 ? energy[f]! / prev : 1;
  }
  sharpness = peakFrames.length ? sharpness / peakFrames.length : 1;

  let score: number;
  if (cv < 0.012) score = 0.75;
  else if (cv < 0.025) score = 0.62;
  else if (cv < 0.05) score = 0.45;
  else score = 0.2;
  if (sharpness > 3.2 && cv < 0.03) score = Math.min(0.9, score + 0.1);

  return {
    score: clamp01(score),
    detail: `节拍间隔抖动 CV ${(cv * 100).toFixed(2)}% · 起音提升 ${sharpness.toFixed(2)}×`,
    metrics: {
      interval_cv: Number(cv.toFixed(5)),
      mean_interval_sec: Number(m.toFixed(3)),
      attack_sharpness: Number(sharpness.toFixed(3)),
      intervals: intervals.length,
    },
  };
}
