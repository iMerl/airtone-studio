/**
 * 纯 TS look-ahead 峰值限制器，替换 ffmpeg alimiter。
 * 用单调队列（O(n)）计算前瞻窗口峰值，再平滑增益衰减至 ceiling。
 */
export interface LimiterParams {
  ceilingDb: number;   // 峰值上限 dB（如 -0.5）
  attackMs: number;    // 增益下降速度
  releaseMs: number;   // 增益恢复速度
  lookaheadMs: number; // 前瞻窗口
}

export function applyLimiter(samples: Float32Array, sampleRate: number, p: LimiterParams): Float32Array {
  const ceiling = Math.pow(10, p.ceilingDb / 20);
  const releaseCoef = Math.exp(-1 / (Math.max(0.001, p.releaseMs / 1000) * sampleRate));
  const lookahead = Math.max(1, Math.round((p.lookaheadMs / 1000) * sampleRate));
  const n = samples.length;
  const out = new Float32Array(n);

  // 反转数组 + 正向滑动窗口最大（单调队列），得到每个 i 的「未来 lookahead 窗口」峰值
  const rev = new Float32Array(n);
  for (let i = 0; i < n; i++) rev[i] = Math.abs(samples[n - 1 - i]!);
  const revPeak = new Float32Array(n);
  const q: number[] = new Array(n);
  let head = 0, tail = 0;
  for (let i = 0; i < n; i++) {
    while (head < tail && q[head]! <= i - lookahead) head++;
    while (head < tail && rev[q[tail - 1]!]! <= rev[i]!) tail--;
    q[tail++] = i;
    revPeak[i] = rev[q[head]!]!;
  }
  const peak = new Float32Array(n);
  for (let i = 0; i < n; i++) peak[i] = revPeak[n - 1 - i]!;

  let gain = 1;
  for (let i = 0; i < n; i++) {
    const desired = peak[i]! > ceiling ? ceiling / peak[i]! : 1;
    // 下降瞬时（look-ahead 已提前预知峰值，当前样本尚小时增益即已到位，不会产生 click），恢复用 release 平滑
    gain = desired < gain ? desired : releaseCoef * gain + (1 - releaseCoef) * desired;
    out[i] = samples[i]! * gain;
  }
  return out;
}
