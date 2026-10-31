/**
 * 响度与动态特征：EBU R128 集成响度 / LRA / 真峰值 / crest factor，
 * 以及短时响度波动。生成式母带常出现“过度标准化、动态过平”。
 */
import { measureLoudness } from "../lufs";
import { clamp01, std, type FeatureOutput } from "./common";

export function analyzeLoudness(samples: Float32Array, numChannels: number, sampleRate: number): FeatureOutput {
  const { integratedLufs, lraLu, truePeakDb } = measureLoudness(samples, numChannels, sampleRate);
  const crest = truePeakDb - integratedLufs;

  // 0.5 秒短时 RMS 波动（不重复 K-weighting，仅作相对量）
  const frames = Math.floor(samples.length / numChannels);
  const block = Math.max(1, Math.round(0.5 * sampleRate));
  const shortDb: number[] = [];
  for (let start = 0; start + block <= frames; start += block) {
    let s = 0;
    for (let i = start; i < start + block; i++) {
      for (let c = 0; c < numChannels; c++) {
        const v = samples[i * numChannels + c]!;
        s += v * v;
      }
    }
    const rms = Math.sqrt(s / (block * numChannels));
    if (rms > 1e-6) shortDb.push(20 * Math.log10(rms));
  }
  const shortStd = std(shortDb);

  let score: number;
  if (lraLu < 1.8 && crest < 7) score = 0.72;
  else if (lraLu < 3.0) score = 0.55;
  else if (lraLu < 5.0) score = 0.4;
  else score = 0.2;
  if (integratedLufs > -8.5) score = Math.min(0.9, score + 0.1);

  return {
    score: clamp01(score),
    detail: `集成响度 ${integratedLufs.toFixed(1)} LUFS · LRA ${lraLu.toFixed(1)} LU · crest ${crest.toFixed(1)} dB`,
    metrics: {
      integrated_lufs: Number(integratedLufs.toFixed(2)),
      lra_lu: Number(lraLu.toFixed(2)),
      true_peak_db: Number(truePeakDb.toFixed(2)),
      crest_db: Number(crest.toFixed(2)),
      short_term_std_db: Number(shortStd.toFixed(2)),
    },
  };
}
