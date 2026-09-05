/**
 * 纯 TS IR 卷积（FFT Overlap-Add），替换 ffmpeg afir。
 * 使用自研迭代 radix-2 FFT（无递归栈溢出），输入/IR 均为交错 Float32Array。
 */
import { fft, ifft } from "./fft";

function nextPow2(n: number): number {
  let p = 1;
  while (p < n) p <<= 1;
  return p;
}

/**
 * 对输入做 IR 卷积（仅返回卷积干信号，长度 = 输入长度，截断尾部）。
 * @param samples 输入交错 PCM
 * @param ir 脉冲响应交错 PCM（长度应远小于输入）
 */
export function applyConvolver(samples: Float32Array, ir: Float32Array): Float32Array {
  const irLen = ir.length;
  if (irLen === 0) return new Float32Array(samples.length);
  const fftSize = nextPow2(irLen * 2);
  const blockSize = Math.max(1, fftSize - irLen + 1);

  // IR 补零并 FFT（只需一次）
  const irRe = new Array<number>(fftSize).fill(0);
  const irIm = new Array<number>(fftSize).fill(0);
  for (let i = 0; i < irLen; i++) irRe[i] = ir[i]!;
  fft(irRe, irIm);

  const out = new Float32Array(samples.length);
  const re = new Array<number>(fftSize);
  const im = new Array<number>(fftSize);

  for (let pos = 0; pos < samples.length; pos += blockSize) {
    const len = Math.min(blockSize, samples.length - pos);
    for (let i = 0; i < fftSize; i++) { re[i] = 0; im[i] = 0; }
    for (let i = 0; i < len; i++) re[i] = samples[pos + i]!;
    fft(re, im);

    // 复数相乘
    for (let k = 0; k < fftSize; k++) {
      const ar = re[k]!;
      const ai = im[k]!;
      const br = irRe[k]!;
      const bi = irIm[k]!;
      re[k] = ar * br - ai * bi;
      im[k] = ar * bi + ai * br;
    }
    ifft(re, im);

    // Overlap-Add（截断到输入长度）
    const remaining = samples.length - pos;
    for (let i = 0; i < Math.min(fftSize, remaining); i++) {
      out[pos + i] = out[pos + i]! + re[i]!;
    }
  }
  return out;
}
