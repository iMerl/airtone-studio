/** 读取计算子进程写出的原始 Float32 交错 PCM 文件。 */
import * as fs from "fs";

export function readFloat32Raw(file: string): Float32Array {
  const buf = fs.readFileSync(file);
  const out = new Float32Array(buf.byteLength >> 2);
  Buffer.from(out.buffer, out.byteOffset, out.byteLength).set(buf);
  return out;
}
