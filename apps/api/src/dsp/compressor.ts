/**
 * 纯 TS 动态压缩器（soft-knee），替换 ffmpeg compand 的压缩部分。
 * 标准 feed-forward 压缩器：包络跟随 → dB 域增益衰减 → makeup gain。
 */
export interface CompressorParams {
  thresholdDb: number;   // 阈值 dB
  ratio: number;          // 压缩比（>1）
  attackMs: number;
  releaseMs: number;
  kneeDb: number;         // soft-knee 宽度 dB
  makeupGainDb: number;
}

export function applyCompressor(samples: Float32Array, sampleRate: number, p: CompressorParams): Float32Array {
  const attackCoef = Math.exp(-1 / (Math.max(0.001, p.attackMs / 1000) * sampleRate));
  const releaseCoef = Math.exp(-1 / (Math.max(0.001, p.releaseMs / 1000) * sampleRate));
  const makeup = Math.pow(10, p.makeupGainDb / 20);
  const out = new Float32Array(samples.length);

  let env = 0;
  for (let i = 0; i < samples.length; i++) {
    const x = samples[i]!;
    const ax = Math.abs(x);
    env = ax > env ? attackCoef * env + (1 - attackCoef) * ax : releaseCoef * env + (1 - releaseCoef) * ax;
    const envDb = 20 * Math.log10(env + 1e-9);
    let gainDb = 0;
    if (p.kneeDb > 0 && envDb > p.thresholdDb - p.kneeDb / 2 && envDb < p.thresholdDb + p.kneeDb / 2) {
      const over = envDb - p.thresholdDb + p.kneeDb / 2;
      gainDb = -(((1 / p.ratio - 1) * over * over) / (2 * p.kneeDb));
    } else if (envDb >= p.thresholdDb) {
      gainDb = (p.thresholdDb - envDb) * (1 - 1 / p.ratio);
    }
    const g = Math.pow(10, gainDb / 20) * makeup;
    out[i] = x * g;
  }
  return out;
}
