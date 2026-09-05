/**
 * Demucs 音乐源分离（纯 TS 推理）。
 * 基于 onnxruntime-node + StemSplitio/demucs-onnx 的 fp32 `htdemucs.onnx` 模型。
 * 输入：stereo 44.1kHz 时域 PCM（interleaved Float32Array）。
 * 输出：4 条 stem（drums/bass/other/vocals，interleaved Float32Array）。
 * 模型固定输入 7.8s（343980 样本），长音频用 chunked overlap-add + 三角窗拼接。
 */
import * as ort from "onnxruntime-node";
import * as path from "path";

const SAMPLE_RATE = 44100;
const N_SAMPLES = Math.round(7.8 * SAMPLE_RATE); // 343,980
const OVERLAP = Math.floor(N_SAMPLES / 4);
const STRIDE = N_SAMPLES - OVERLAP;

export const DEMUCS_MODEL_PATH =
  process.env.DEMUCS_MODEL_PATH ?? path.resolve(__dirname, "../../../model/htdemucs.onnx");

export interface DemucsStems {
  drums: Float32Array;
  bass: Float32Array;
  other: Float32Array;
  vocals: Float32Array;
}

let cachedSession: ort.InferenceSession | null = null;
let cachedPath = "";

async function getSession(modelPath: string): Promise<ort.InferenceSession> {
  if (cachedSession && cachedPath === modelPath) return cachedSession;
  cachedSession = await ort.InferenceSession.create(modelPath);
  cachedPath = modelPath;
  return cachedSession;
}

function makeTransitionWindow(seg: number, overlap: number): Float32Array {
  const w = new Float32Array(seg).fill(1);
  for (let i = 0; i < overlap; i++) {
    w[i] = i / overlap;
    w[seg - 1 - i] = i / overlap;
  }
  return w;
}

export async function separateStems(
  mix: Float32Array,
  modelPath: string = DEMUCS_MODEL_PATH,
  onProgress?: (chunkIndex: number, totalChunks: number) => void,
): Promise<DemucsStems> {
  const total = Math.floor(mix.length / 2);
  const mixL = new Float32Array(total);
  const mixR = new Float32Array(total);
  for (let i = 0; i < total; i++) {
    mixL[i] = mix[i * 2]!;
    mixR[i] = mix[i * 2 + 1]!;
  }

  const session = await getSession(modelPath);

  const outL = [new Float32Array(total), new Float32Array(total), new Float32Array(total), new Float32Array(total)];
  const outR = [new Float32Array(total), new Float32Array(total), new Float32Array(total), new Float32Array(total)];
  const weight = new Float32Array(total);
  const win = makeTransitionWindow(N_SAMPLES, OVERLAP);
  const chunkBuf = new Float32Array(2 * N_SAMPLES);
  const nChunks = Math.ceil(total / STRIDE);

  for (let i = 0; i < nChunks; i++) {
    const start = i * STRIDE;
    const end = Math.min(start + N_SAMPLES, total);
    const clen = end - start;
    chunkBuf.fill(0);
    chunkBuf.set(mixL.subarray(start, end), 0);
    chunkBuf.set(mixR.subarray(start, end), N_SAMPLES);

    const results = await session.run({ mix: new ort.Tensor("float32", chunkBuf, [1, 2, N_SAMPLES]) });
    const stemsTensor = results.stems;
    if (!stemsTensor) throw new Error("model output 'stems' missing");
    const stems = stemsTensor.data as Float32Array;

    for (let row = 0; row < 4; row++) {
      const rowOffset = row * 2 * N_SAMPLES;
      for (let c = 0; c < 2; c++) {
        const target = c === 0 ? outL[row]! : outR[row]!;
        for (let s = 0; s < clen; s++) {
          target[start + s] = (target[start + s] ?? 0) + stems[rowOffset + c * N_SAMPLES + s]! * win[s]!;
        }
      }
    }
    for (let s = 0; s < clen; s++) weight[start + s] = (weight[start + s] ?? 0) + win[s]!;
    onProgress?.(i + 1, nChunks);
  }

  const names = ["drums", "bass", "other", "vocals"] as const;
  const result = {} as DemucsStems;
  for (let row = 0; row < 4; row++) {
    const out = new Float32Array(total * 2);
    for (let s = 0; s < total; s++) {
      const w = Math.max(weight[s]!, 1e-8);
      out[s * 2] = outL[row]![s]! / w;
      out[s * 2 + 1] = outR[row]![s]! / w;
    }
    result[names[row]!] = out;
  }
  return result;
}
