/**
 * 立体声场特征：L/R 相关系数、中侧能量比及其时间稳定性。
 * 生成式混音常出现“声场过于一致 / side 能量恒定”的现象。
 */
import { clamp01, std, toChannels, type FeatureOutput } from "./common";

const BLOCK_SEC = 0.25;

export function analyzeStereo(samples: Float32Array, numChannels: number, sampleRate: number): FeatureOutput {
  if (numChannels < 2) {
    return {
      score: 0.3,
      detail: "单声道素材，无法评估立体声场（该项不参与加权）",
      metrics: { mono: true },
    };
  }

  const [left, right] = toChannels(samples, numChannels);
  const block = Math.max(64, Math.round(BLOCK_SEC * sampleRate));
  const corrs: number[] = [];
  const sideRatios: number[] = [];

  for (let start = 0; start + block <= left!.length; start += block) {
    let lr = 0;
    let ll = 0;
    let rr = 0;
    let midE = 0;
    let sideE = 0;
    for (let i = start; i < start + block; i++) {
      const l = left![i]!;
      const r = right![i]!;
      lr += l * r;
      ll += l * l;
      rr += r * r;
      const m = (l + r) * 0.5;
      const s = (l - r) * 0.5;
      midE += m * m;
      sideE += s * s;
    }
    const denom = Math.sqrt(ll * rr);
    if (denom > 1e-12) corrs.push(lr / denom);
    const total = midE + sideE;
    if (total > 1e-12) sideRatios.push(sideE / total);
  }

  if (corrs.length < 4) {
    return { score: 0.35, detail: "素材过短，无法建立立体声统计", metrics: { blocks: corrs.length } };
  }

  const corrMedian = medianOf(corrs);
  const corrStd = std(corrs);
  const sideMedian = medianOf(sideRatios);
  const sideStd = std(sideRatios);

  let score: number;
  if (corrMedian > 0.985 && corrStd < 0.012) score = 0.78;
  else if (corrMedian > 0.96 && corrStd < 0.02) score = 0.62;
  else if (corrMedian > 0.92) score = 0.45;
  else score = 0.22;
  if (sideMedian < 0.004) score = Math.max(score, 0.8);

  return {
    score: clamp01(score),
    detail: `L/R 相关系数中位数 ${corrMedian.toFixed(3)}（波动 ${corrStd.toFixed(3)}）· side 能量占比 ${(sideMedian * 100).toFixed(2)}%`,
    metrics: {
      corr_median: Number(corrMedian.toFixed(4)),
      corr_std: Number(corrStd.toFixed(4)),
      side_ratio_median: Number(sideMedian.toFixed(5)),
      side_ratio_std: Number(sideStd.toFixed(5)),
      blocks: corrs.length,
    },
  };
}

function medianOf(values: number[]): number {
  if (!values.length) return 0;
  const s = values.slice().sort((a, b) => a - b);
  const mid = s.length >> 1;
  return s.length % 2 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
}
