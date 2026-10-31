import { z } from "zod";

/**
 * AI 音乐取证（Forensics）与可听水印净化（Cleanup）的共享契约。
 * 注意：检测结果只输出“疑似度 + 证据”，不构成创作归属认定。
 */

export const FORENSICS_FEATURE_KEYS = [
  "hf_rolloff",
  "stereo_coherence",
  "transient_microtiming",
  "structure_repetition",
  "loudness_dynamics",
  "edge_fade",
  "container_meta",
] as const;
export type ForensicsFeatureKey = typeof FORENSICS_FEATURE_KEYS[number];

export const FORENSICS_MODE = ["quick", "full"] as const;
export type ForensicsMode = typeof FORENSICS_MODE[number];

export const FORENSICS_CONFIDENCE = ["low", "medium", "high"] as const;
export type ForensicsConfidence = typeof FORENSICS_CONFIDENCE[number];

export const FORENSICS_LEAN = ["human_leaning", "inconclusive", "ai_leaning"] as const;
export type ForensicsLean = typeof FORENSICS_LEAN[number];

export const FORENSICS_DETECT_PAYLOAD_SCHEMA = z.object({
  mode: z.enum(FORENSICS_MODE).default("full"),
  features: z.array(z.enum(FORENSICS_FEATURE_KEYS)).optional(),
});
export type ForensicsDetectPayload = z.infer<typeof FORENSICS_DETECT_PAYLOAD_SCHEMA>;

export const CREATE_FORENSICS_BODY_SCHEMA = z.object({
  title: z.string().min(1).max(255),
  input_object_key: z.string().min(1).max(512),
  payload: FORENSICS_DETECT_PAYLOAD_SCHEMA.default({ mode: "full" }),
});
export type CreateForensicsBody = z.infer<typeof CREATE_FORENSICS_BODY_SCHEMA>;

/** 单条证据。score 越高表示越“像生成音频”，仅作排序与展示用。 */
export interface ForensicsSignal {
  id: ForensicsFeatureKey;
  score: number;
  weight: number;
  detail: string;
  metrics: Record<string, number | string | boolean | null>;
}

export interface ForensicsProvenance {
  c2pa: boolean;
  synthid: "detected" | "absent" | "unknown";
  encoder: string | null;
  format_name: string | null;
  tags: Record<string, string>;
}

export interface ForensicsReport {
  report_version: 1;
  engine: "dsp_heuristic_v1";
  duration_sec: number;
  sample_rate: number;
  num_channels: number;
  suspicion: number;
  confidence: ForensicsConfidence;
  lean: ForensicsLean;
  signals: ForensicsSignal[];
  provenance: ForensicsProvenance;
  /** 96 段对数频段能量（dB 归一化），供前端绘制频谱预览 */
  spectrum_preview: number[];
  limitations: string[];
  processed_at: string;
}

export const CLEANUP_METHOD = ["auto_narrowband", "manual_region"] as const;
export type CleanupMethod = typeof CLEANUP_METHOD[number];

export const CLEANUP_REGION_SCHEMA = z.object({
  start_sec: z.number().min(0),
  end_sec: z.number().min(0),
  low_hz: z.number().min(20).max(22000).optional(),
  high_hz: z.number().min(20).max(22000).optional(),
});
export type CleanupRegion = z.infer<typeof CLEANUP_REGION_SCHEMA>;

export const CLEANUP_PAYLOAD_SCHEMA = z.object({
  method: z.enum(CLEANUP_METHOD).default("auto_narrowband"),
  regions: z.array(CLEANUP_REGION_SCHEMA).max(32).default([]),
  /** 0.3 保守 → 1.0 激进，控制掩蔽深度 */
  aggressiveness: z.number().min(0.3).max(1).default(0.7),
  output_format: z.enum(["wav_24", "wav_16"]).default("wav_24"),
});
export type CleanupPayload = z.infer<typeof CLEANUP_PAYLOAD_SCHEMA>;

export const CREATE_CLEANUP_BODY_SCHEMA = z.object({
  title: z.string().min(1).max(255),
  input_object_key: z.string().min(1).max(512),
  payload: CLEANUP_PAYLOAD_SCHEMA.default({ method: "auto_narrowband", regions: [], aggressiveness: 0.7, output_format: "wav_24" }),
});
export type CreateCleanupBody = z.infer<typeof CREATE_CLEANUP_BODY_SCHEMA>;

export interface CleanupRegionResult {
  start_sec: number;
  end_sec: number;
  low_hz: number;
  high_hz: number;
  attenuation_db: number;
}

export interface CleanupReport {
  report_version: 1;
  engine: "dsp_spectral_repair_v1";
  duration_sec: number;
  sample_rate: number;
  num_channels: number;
  method: CleanupMethod;
  regions: CleanupRegionResult[];
  /** 自动模式未找到任何可听水印时为 true，此时不会生成新的音频文件 */
  no_watermark_detected: boolean;
  residual_db: number | null;
  notes: string[];
  processed_at: string;
}
