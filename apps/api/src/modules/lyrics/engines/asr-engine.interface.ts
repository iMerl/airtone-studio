import type { LyricsGranularity, LyricsResult, LyricsWord } from "@airtone/shared";

export interface TranscribeOpts {
  /** 16kHz mono 16-bit PCM wav 的 buffer（或 fs 绝对路径，优先 buffer） */
  wavBuffer?: Buffer;
  wavAbsPath?: string;
  /** seconds，0..totalDuration */
  startSec?: number;
  endSec?: number;
  /** null/undefined = auto */
  language?: string | null;
  granularity?: LyricsGranularity;
  /** 仅当 VAD_MODE = "silero_onnx" 或 chunk 切分用；ASR 里可以二次断句 */
  minSegmentSec?: number;
  maxSegmentSec?: number;
  enablePunctuation?: boolean;
  enableWordTimestamp?: boolean;
  onProgress?: (pct: number, substep: string) => void;
}

export interface AsrEngine {
  readonly kind: "transformers" | "whispercpp";
  /** 模型 ID，例如 "tiny"/"base" */
  readonly modelId: string;
  /** 实际加载的模型根目录（用于调试） */
  readonly resolvedDir: string;
  /** 预热（非必须，调用前触发） */
  warmup(): Promise<void>;
  /** 推理 */
  transcribe(opts: TranscribeOpts): Promise<LyricsResult>;
  /** 强制卸载模型（可选） */
  unload(): Promise<void>;
}

/* ---- Silero VAD（D3 实现） ---- */
export interface VadSpeechChunk {
  startSec: number;
  endSec: number;
  /** 该段平均最大概率 0..1 */
  confidence: number;
}
export interface VadSileroOptions {
  threshold?: number;
  minSpeechLenMs?: number;
  maxSpeechLenMs?: number;
  minSilenceMs?: number;
}
export interface VadEngine {
  readonly kind: "silero_onnx";
  detect(wavFloat32: Float32Array, sampleRate: 16000, opts?: VadSileroOptions): Promise<VadSpeechChunk[]>;
  unload(): Promise<void>;
}

export type { LyricsWord };
