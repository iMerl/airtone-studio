/**
 * 齿音消除器（De-esser）：高频分频 + 包络检测动态衰减。
 * 用单 biquad highpass 提取齿音频段（sibilance），当短时包络超阈值时按比例衰减高频分量，
 * 无衰减时输出完美还原输入（out = x - hi*(1-gain)）。
 */
import { Biquad } from "./biquad";

export interface DeesserParams {
  crossoverHz: number;
  thresholdDb: number;
  ratio: number;
  attackMs: number;
  releaseMs: number;
}

export function applyDeesser(samples: Float32Array, sampleRate: number, params: DeesserParams): Float32Array {
  const hp = new Biquad("highpass", sampleRate, params.crossoverHz, 0.707);
  const threshold = Math.pow(10, params.thresholdDb / 20);
  const attackCoef = Math.exp(-1 / ((sampleRate * params.attackMs) / 1000));
  const releaseCoef = Math.exp(-1 / ((sampleRate * params.releaseMs) / 1000));
  const out = new Float32Array(samples.length);
  let env = 0;
  for (let i = 0; i < samples.length; i++) {
    const x = samples[i]!;
    const hi = hp.process(x);
    const absHi = Math.abs(hi);
    env = absHi > env
      ? attackCoef * env + (1 - attackCoef) * absHi
      : releaseCoef * env + (1 - releaseCoef) * absHi;
    let gain = 1;
    if (env > threshold) {
      const overDb = 20 * Math.log10(env / threshold);
      const reductionDb = overDb * (1 - 1 / params.ratio);
      gain = Math.pow(10, -reductionDb / 20);
    }
    out[i] = x - hi * (1 - gain);
  }
  return out;
}
