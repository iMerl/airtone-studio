/**
 * 结构复制特征：以 1 秒为单位的 8 段对数频带向量，检测长距离“整段复制”。
 * 生成音频常见段落严格复制；loop 类电子乐同样会触发，需在结论中提示。
 */
import { clamp01, cosineSimilarity, forEachSpectrum, type FeatureOutput } from "./common";

const FFT_SIZE = 2048;
const HOP = 2048;
const BAND_EDGES = [100, 200, 400, 800, 1600, 3200, 6400, 12000, 20000];

export function analyzeStructure(mono: Float32Array, sampleRate: number): FeatureOutput {
  const binHz = sampleRate / FFT_SIZE;
  const blocks: number[][] = [];
  let currentSecond = -1;
  let acc: number[] = [];
  let accFrames = 0;

  forEachSpectrum(mono, FFT_SIZE, HOP, (mag, _idx, startSample) => {
    const second = Math.floor(startSample / sampleRate);
    if (second !== currentSecond) {
      if (accFrames > 0) blocks.push(acc.map(v => v / accFrames));
      acc = new Array(BAND_EDGES.length - 1).fill(0);
      accFrames = 0;
      currentSecond = second;
    }
    for (let b = 0; b < acc.length; b++) {
      const lo = Math.max(1, Math.floor(BAND_EDGES[b]! / binHz));
      const hi = Math.max(lo, Math.min(mag.length - 1, Math.ceil(BAND_EDGES[b + 1]! / binHz)));
      let s = 0;
      for (let i = lo; i <= hi; i++) s += mag[i]! * mag[i]!;
      acc[b] = acc[b]! + s;
    }
    accFrames++;
  });
  if (accFrames > 0) blocks.push(acc.map(v => v / accFrames));

  if (blocks.length < 16) {
    return { score: 0.4, detail: "素材过短，无法建立结构重复统计", metrics: { blocks: blocks.length } };
  }

  let duplicated = 0;
  const maxSimilarities: number[] = [];
  for (let i = 0; i < blocks.length; i++) {
    let best = 0;
    for (let j = i + 6; j < blocks.length; j++) {
      const sim = cosineSimilarity(blocks[i]!, blocks[j]!);
      if (sim > best) best = sim;
    }
    maxSimilarities.push(best);
    if (best > 0.9985) duplicated++;
  }

  const ratio = duplicated / blocks.length;
  const avgBest = maxSimilarities.reduce((a, b) => a + b, 0) / maxSimilarities.length;

  let score: number;
  if (ratio > 0.55) score = 0.8;
  else if (ratio > 0.36) score = 0.62;
  else if (ratio > 0.2) score = 0.45;
  else score = 0.18;

  return {
    score: clamp01(score),
    detail: `近重复秒块占比 ${(ratio * 100).toFixed(1)}% · 平均最高相似度 ${avgBest.toFixed(4)}`,
    metrics: {
      duplicate_ratio: Number(ratio.toFixed(4)),
      avg_best_similarity: Number(avgBest.toFixed(5)),
      analyzed_seconds: blocks.length,
    },
  };
}
