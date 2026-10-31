/**
 * 首尾处理特征：淡入淡出长度、线性程度、静音边界。
 * 生成器常套用固定时长、严格线性的淡入淡出。
 */
import { clamp01, type FeatureOutput } from "./common";

const ROUND_FADES = [0.1, 0.25, 0.5, 0.75, 1, 1.5, 2, 3, 4];
const BLOCK_SEC = 0.02;

export function analyzeEdges(mono: Float32Array, sampleRate: number): FeatureOutput {
  const threshold = 0.001; // -60 dBFS
  let first = -1;
  let last = -1;
  for (let i = 0; i < mono.length; i++) {
    if (Math.abs(mono[i]!) > threshold) { first = i; break; }
  }
  for (let i = mono.length - 1; i >= 0; i--) {
    if (Math.abs(mono[i]!) > threshold) { last = i; break; }
  }
  if (first < 0 || last <= first) {
    return { score: 0.5, detail: "未检测到有效音频内容", metrics: { silent: true } };
  }

  const fadeInSec = first / sampleRate;
  const fadeOutSec = (mono.length - 1 - last) / sampleRate;
  const inFit = linearFitQuality(mono, 0, first, sampleRate);
  const outFit = linearFitQuality(mono, last, mono.length, sampleRate);

  const inRound = nearestRound(fadeInSec);
  const outRound = nearestRound(fadeOutSec);
  const hasRoundFade = (inRound !== null && inFit.r2 > 0.97) || (outRound !== null && outFit.r2 > 0.97);

  let score: number;
  if (hasRoundFade) score = 0.72;
  else if ((inRound !== null || outRound !== null) && Math.max(inFit.r2, outFit.r2) > 0.9) score = 0.55;
  else if (fadeInSec < 0.005 && fadeOutSec < 0.005) score = 0.45;
  else score = 0.2;

  return {
    score: clamp01(score),
    detail: `淡入 ${fadeInSec.toFixed(3)}s（线性度 ${inFit.r2.toFixed(2)}）· 淡出 ${fadeOutSec.toFixed(3)}s（线性度 ${outFit.r2.toFixed(2)}）`,
    metrics: {
      fade_in_sec: Number(fadeInSec.toFixed(3)),
      fade_out_sec: Number(fadeOutSec.toFixed(3)),
      fade_in_r2: Number(inFit.r2.toFixed(3)),
      fade_out_r2: Number(outFit.r2.toFixed(3)),
      fade_in_round: inRound,
      fade_out_round: outRound,
    },
  };
}

function nearestRound(sec: number): number | null {
  if (sec <= 0.008) return 0;
  for (const r of ROUND_FADES) {
    if (Math.abs(sec - r) <= 0.015) return r;
  }
  return null;
}

/** 用 20ms 块包络对时间做线性回归，返回 R² */
function linearFitQuality(mono: Float32Array, startSample: number, endSample: number, sampleRate: number): { r2: number } {
  const block = Math.max(1, Math.round(BLOCK_SEC * sampleRate));
  const xs: number[] = [];
  const ys: number[] = [];
  for (let s = startSample; s + block <= endSample; s += block) {
    let peak = 0;
    for (let i = s; i < s + block; i++) peak = Math.max(peak, Math.abs(mono[i]!));
    xs.push((s - startSample) / sampleRate);
    ys.push(peak);
  }
  if (xs.length < 4) return { r2: 0 };
  const n = xs.length;
  const mx = xs.reduce((a, b) => a + b, 0) / n;
  const my = ys.reduce((a, b) => a + b, 0) / n;
  let num = 0;
  let den = 0;
  let ssTot = 0;
  for (let i = 0; i < n; i++) {
    num += (xs[i]! - mx) * (ys[i]! - my);
    den += (xs[i]! - mx) ** 2;
    ssTot += (ys[i]! - my) ** 2;
  }
  if (den <= 0 || ssTot <= 0) return { r2: 0 };
  const slope = num / den;
  const intercept = my - slope * mx;
  let ssRes = 0;
  for (let i = 0; i < n; i++) {
    const pred = slope * xs[i]! + intercept;
    ssRes += (ys[i]! - pred) ** 2;
  }
  return { r2: Math.max(0, 1 - ssRes / ssTot) };
}
