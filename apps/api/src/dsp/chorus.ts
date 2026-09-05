/**
 * 纯 TS chorus / flanger（LFO 调制的变延迟 + 干湿混合），替换 ffmpeg aecho。
 */
export interface ChorusParams {
  rateHz: number;      // LFO 频率
  baseDelayMs: number; // 基础延迟
  depthMs: number;     // 延迟调制深度（幅度）
  wet: number;         // 湿信号增益（0..1）
  dry: number;         // 干信号增益（0..1）
}

export function applyChorus(samples: Float32Array, sampleRate: number, p: ChorusParams): Float32Array {
  const maxDelaySamples = Math.ceil(((p.baseDelayMs + p.depthMs) / 1000) * sampleRate) + 2;
  const buf = new Float32Array(maxDelaySamples);
  const n = samples.length;
  const out = new Float32Array(n);
  let writeIdx = 0;

  for (let i = 0; i < n; i++) {
    const x = samples[i]!;
    buf[writeIdx] = x;
    writeIdx = (writeIdx + 1) % maxDelaySamples;

    const lfo = Math.sin((2 * Math.PI * p.rateHz * i) / sampleRate);
    const delay = ((p.baseDelayMs + p.depthMs * lfo) / 1000) * sampleRate;
    // 环形读取索引（相对 writeIdx 回退 delay 个样本）
    let readPos = writeIdx - delay;
    readPos = ((readPos % maxDelaySamples) + maxDelaySamples) % maxDelaySamples;
    const i0 = Math.floor(readPos);
    const frac = readPos - i0;
    const i1 = (i0 + 1) % maxDelaySamples;
    const delayed = buf[i0]! * (1 - frac) + buf[i1]! * frac;

    out[i] = x * p.dry + delayed * p.wet;
  }
  return out;
}
