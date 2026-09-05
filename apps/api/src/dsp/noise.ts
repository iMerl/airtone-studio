/**
 * 纯 TS 加噪（确定性，可 seed），替换 ffmpeg anoisesrc + amix。
 * 支持 white / pink / brown 三种噪声。
 */
export type NoiseType = "white" | "pink" | "brown";

/** 线性同余生成器（确定性） */
function lcg(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function whiteNoise(n: number, rng: () => number): Float32Array {
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) out[i] = rng() * 2 - 1;
  return out;
}

function brownNoise(n: number, rng: () => number): Float32Array {
  const out = new Float32Array(n);
  let acc = 0;
  for (let i = 0; i < n; i++) {
    const w = rng() * 2 - 1;
    acc = (acc + 0.02 * w) / 1.02;
    out[i] = acc * 3.5; // 归一化
  }
  return out;
}

function pinkNoise(n: number, rng: () => number): Float32Array {
  // Voss-McCartney：多个 octave 的白噪声平均（近似 1/f）
  const out = new Float32Array(n);
  const rows = 6;
  const counters = new Array<number>(rows).fill(0);
  const values = new Array<number>(rows).fill(0);
  for (let i = 0; i < n; i++) {
    let sum = 0;
    for (let r = 0; r < rows; r++) {
      counters[r] = counters[r]! + 1;
      if (counters[r]! >= (1 << r)) {
        counters[r] = 0;
        values[r] = rng() * 2 - 1;
      }
      sum += values[r]!;
    }
    out[i] = sum / rows;
  }
  return out;
}

export function generateNoise(type: NoiseType, n: number, seed: number = 12345): Float32Array {
  const rng = lcg(seed);
  if (type === "pink") return pinkNoise(n, rng);
  if (type === "brown") return brownNoise(n, rng);
  return whiteNoise(n, rng);
}

/**
 * 将噪声叠加到信号上。
 * @param samples 输入交错 PCM
 * @param type 噪声类型
 * @param gainDb 噪声增益（dB，负值表示更低）
 * @param seed 确定性 seed
 */
export function applyNoise(samples: Float32Array, type: NoiseType, gainDb: number, seed: number = 12345): Float32Array {
  const gain = Math.pow(10, gainDb / 20);
  const noise = generateNoise(type, samples.length, seed);
  const out = new Float32Array(samples.length);
  for (let i = 0; i < samples.length; i++) {
    out[i] = samples[i]! + noise[i]! * gain;
  }
  return out;
}
