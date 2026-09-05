/**
 * RBJ biquad 滤波器（Audio EQ Cookbook）。
 * 用于替换 ffmpeg 的 highpass/lowpass/equalizer 滤镜。
 * 支持 lowpass / highpass / peaking / lowshelf / highshelf。
 */
export type BiquadType = "lowpass" | "highpass" | "peaking" | "lowshelf" | "highshelf";

export class Biquad {
  readonly type: BiquadType;
  private readonly b0: number;
  private readonly b1: number;
  private readonly b2: number;
  private readonly a1: number;
  private readonly a2: number;
  private x1: number;
  private x2: number;
  private y1: number;
  private y2: number;

  constructor(type: BiquadType, sampleRate: number, freqHz: number, q: number = 0.707, gainDb: number = 0) {
    this.type = type;
    const A = Math.pow(10, gainDb / 40);
    const w = (2 * Math.PI * freqHz) / sampleRate;
    const cs = Math.cos(w);
    const sn = Math.sin(w);
    let alpha: number;
    if (type === "lowshelf" || type === "highshelf") {
      // shelf slope S = 1 → alpha = (sn/2) * sqrt((A + 1/A)*(1/S - 1) + 2) = (sn/2) * sqrt(2)
      alpha = (sn / 2) * Math.sqrt(2);
    } else {
      alpha = sn / (2 * q);
    }

    let b0: number, b1: number, b2: number, a0: number, a1: number, a2: number;
    const sqrtA = Math.sqrt(A);
    switch (type) {
      case "lowpass":
        b0 = (1 - cs) / 2; b1 = 1 - cs; b2 = (1 - cs) / 2;
        a0 = 1 + alpha; a1 = -2 * cs; a2 = 1 - alpha;
        break;
      case "highpass":
        b0 = (1 + cs) / 2; b1 = -(1 + cs); b2 = (1 + cs) / 2;
        a0 = 1 + alpha; a1 = -2 * cs; a2 = 1 - alpha;
        break;
      case "peaking":
        b0 = 1 + alpha * A; b1 = -2 * cs; b2 = 1 - alpha * A;
        a0 = 1 + alpha / A; a1 = -2 * cs; a2 = 1 - alpha / A;
        break;
      case "lowshelf":
        b0 = A * ((A + 1) - (A - 1) * cs + 2 * sqrtA * alpha);
        b1 = 2 * A * ((A - 1) - (A + 1) * cs);
        b2 = A * ((A + 1) - (A - 1) * cs - 2 * sqrtA * alpha);
        a0 = (A + 1) + (A - 1) * cs + 2 * sqrtA * alpha;
        a1 = -2 * ((A - 1) + (A + 1) * cs);
        a2 = (A + 1) + (A - 1) * cs - 2 * sqrtA * alpha;
        break;
      case "highshelf":
        b0 = A * ((A + 1) + (A - 1) * cs + 2 * sqrtA * alpha);
        b1 = -2 * A * ((A - 1) + (A + 1) * cs);
        b2 = A * ((A + 1) + (A - 1) * cs - 2 * sqrtA * alpha);
        a0 = (A + 1) - (A - 1) * cs + 2 * sqrtA * alpha;
        a1 = 2 * ((A - 1) - (A + 1) * cs);
        a2 = (A + 1) - (A - 1) * cs - 2 * sqrtA * alpha;
        break;
      default:
        throw new Error(`unknown biquad type ${type}`);
    }
    // normalize by a0
    this.b0 = b0 / a0; this.b1 = b1 / a0; this.b2 = b2 / a0;
    this.a1 = a1 / a0; this.a2 = a2 / a0;
    this.x1 = 0; this.x2 = 0; this.y1 = 0; this.y2 = 0;
  }

  process(x: number): number {
    const y = this.b0 * x + this.b1 * this.x1 + this.b2 * this.x2 - this.a1 * this.y1 - this.a2 * this.y2;
    this.x2 = this.x1; this.x1 = x;
    this.y2 = this.y1; this.y1 = y;
    return y;
  }
}

/**
 * 对交错样本应用一串 biquad（串行），返回新的 Float32Array。
 * @param samples 交错 PCM（-1..1）
 * @param filters 按顺序串行应用的 Biquad 实例
 */
export function applyBiquad(samples: Float32Array, filters: Biquad[]): Float32Array {
  if (!filters.length) return samples;
  const out = new Float32Array(samples.length);
  for (let i = 0; i < samples.length; i++) {
    let v = samples[i]!;
    for (let f = 0; f < filters.length; f++) v = filters[f]!.process(v);
    out[i] = v;
  }
  return out;
}
