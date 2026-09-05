/**
 * 纯 TS IR 卷积（FFT Overlap-Add），替换 ffmpeg afir。
 * 依赖 fftjs（radix-2 FFT），输入/IR 均为交错 Float32Array。
 */
// eslint-disable-next-line @typescript-eslint/no-var-requires
const fftjs = require("fftjs") as { fft: (s: number[] | { real: number[]; imag?: number[] }) => { real: number[]; imag: number[] }; ifft: (p: { real: number[]; imag: number[] }) => { real: number[]; imag: number[] } };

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
  const irPadded = new Array<number>(fftSize).fill(0);
  for (let i = 0; i < irLen; i++) irPadded[i] = ir[i]!;
  const irSpec = fftjs.fft(irPadded);

  const out = new Float32Array(samples.length);
  const block = new Array<number>(fftSize).fill(0);

  for (let pos = 0; pos < samples.length; pos += blockSize) {
    const len = Math.min(blockSize, samples.length - pos);
    block.fill(0, 0, fftSize);
    for (let i = 0; i < len; i++) block[i] = samples[pos + i]!;
    const blockSpec = fftjs.fft(block);

    const prodReal = new Array<number>(fftSize);
    const prodImag = new Array<number>(fftSize);
    for (let k = 0; k < fftSize; k++) {
      const ar = blockSpec.real[k]!;
      const ai = blockSpec.imag[k]!;
      const br = irSpec.real[k]!;
      const bi = irSpec.imag[k]!;
      prodReal[k] = ar * br - ai * bi;
      prodImag[k] = ar * bi + ai * br;
    }
    const conv = fftjs.ifft({ real: prodReal, imag: prodImag });

    // Overlap-Add（截断到输入长度）
    const remaining = samples.length - pos;
    for (let i = 0; i < Math.min(fftSize, remaining); i++) {
      out[pos + i] = out[pos + i]! + conv.real[i]!;
    }
  }
  return out;
}
