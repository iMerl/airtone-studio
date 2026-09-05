/**
 * 纯 TS waveshaper（软削波），替换 ffmpeg asoftclip。
 * 支持 tanh / algebraic / cubic 三种曲线，输入输出范围 -1..1。
 * 注意：与 ffmpeg asoftclip 的精确公式有差异（本实现采用标准曲线），
 * 因此替换后 selftest 锚点需重新固化。
 */
export type WaveshaperType = "tanh" | "algebraic" | "cubic";

function tanh(x: number): number {
  return Math.tanh(x);
}

function algebraic(x: number): number {
  return x / Math.sqrt(1 + x * x);
}

function cubic(x: number): number {
  const ax = Math.abs(x);
  if (ax >= 1) return Math.sign(x) * (2 / 3);
  return x - (x * x * x) / 3;
}

/**
 * 对交错样本应用 waveshaper + 增益 + 峰值限制。
 * @param samples 交错 PCM（-1..1）
 * @param type tanh|algebraic|cubic
 * @param preGain 线性增益（在软削波前应用）
 */
export function applyWaveshaper(samples: Float32Array, type: WaveshaperType, preGain: number = 1): Float32Array {
  const fn = type === "tanh" ? tanh : type === "algebraic" ? algebraic : cubic;
  const out = new Float32Array(samples.length);
  for (let i = 0; i < samples.length; i++) {
    const v = samples[i]! * preGain;
    out[i] = Math.max(-1, Math.min(1, fn(v)));
  }
  return out;
}
