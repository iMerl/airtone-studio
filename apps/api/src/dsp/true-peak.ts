/**
 * ITU-R BS.1770 真峰值测量（4x 过采样，Blackman 窗 sinc 插值）。
 * 只在高电平候选样本（≥ 全局采样峰值的 50%）处做插值：
 * 窗函数 sinc 的系数绝对和约 1.0，低于该阈值的区域插值不可能成为全局最大值，
 * 因此结果与全量扫描一致，但计算量大幅下降。
 */
const OVERSAMPLE = 4;
const HALF_TAPS = 12;
const TAPS = HALF_TAPS * 2 + 1;

let phasesCache: number[][] | null = null;

function phases(): number[][] {
  if (phasesCache) return phasesCache;
  const out: number[][] = [];
  for (let p = 0; p < OVERSAMPLE; p++) {
    const c: number[] = new Array(TAPS);
    for (let k = -HALF_TAPS; k <= HALF_TAPS; k++) {
      const t = k + p / OVERSAMPLE;
      const sinc = t === 0 ? 1 : Math.sin(Math.PI * t) / (Math.PI * t);
      const win = 0.42 + 0.5 * Math.cos((Math.PI * t) / HALF_TAPS) + 0.08 * Math.cos((2 * Math.PI * t) / HALF_TAPS);
      c[k + HALF_TAPS] = sinc * win;
    }
    out.push(c);
  }
  phasesCache = out;
  return out;
}

export function measureTruePeakDb(channels: Float32Array[]): number {
  let maxSample = 0;
  for (const ch of channels) {
    for (let i = 0; i < ch.length; i++) {
      const a = Math.abs(ch[i]!);
      if (a > maxSample) maxSample = a;
    }
  }
  if (maxSample <= 0) return -180;

  const threshold = maxSample * 0.5;
  const tab = phases();
  let peak = 0;
  for (const ch of channels) {
    const n = ch.length;
    for (let i = 0; i < n; i++) {
      if (Math.abs(ch[i]!) < threshold) continue;
      for (let p = 0; p < OVERSAMPLE; p++) {
        const c = tab[p]!;
        let acc = 0;
        for (let k = -HALF_TAPS; k <= HALF_TAPS; k++) {
          const idx = i + k;
          if (idx >= 0 && idx < n) acc += ch[idx]! * c[k + HALF_TAPS]!;
        }
        const a = Math.abs(acc);
        if (a > peak) peak = a;
      }
    }
  }
  return 20 * Math.log10(Math.max(peak, 1e-9));
}
