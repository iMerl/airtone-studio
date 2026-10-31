/** 共享窗函数（带缓存），供频谱分析与谱修补复用。 */
const cache = new Map<number, Float32Array>();

export function hannWindow(size: number): Float32Array {
  const hit = cache.get(size);
  if (hit) return hit;
  const w = new Float32Array(size);
  for (let i = 0; i < size; i++) w[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / size);
  cache.set(size, w);
  return w;
}
