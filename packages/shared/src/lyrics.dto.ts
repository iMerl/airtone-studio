import { z } from "zod";

/* ============================
   枚举常量
============================ */

export const LYRICS_MODEL = [
  "tiny",
  "base",
  "small",
  "medium",
  "large-v3",
] as const;
export type LyricsModel = typeof LYRICS_MODEL[number];

export const LYRICS_GRANULARITY = [
  "segment",
  "word",
] as const;
export type LyricsGranularity = typeof LYRICS_GRANULARITY[number];

export const LYRICS_VAD_MODE = [
  "silero",
  "energy",
  "none",
] as const;
export type LyricsVadMode = typeof LYRICS_VAD_MODE[number];

/**
 * 转录语言（Whisper 语言码）。当前开放 A 档：全球主流语言。
 * 新增语言时同步更新 apps/web 的 LANG_GROUPS 与三语 lyrics.json 标签。
 */
export const LYRICS_LANGUAGE = [
  "zh", "ja", "ko",
  "id", "vi", "th",
  "hi",
  "ar", "tr",
  "en", "es", "fr", "de", "it", "pt", "nl", "pl", "ru", "uk", "sv",
  // 地区变体：Whisper 不区分地区，仅作界面标注，后端会归一化为 es / pt
  "es-419", "pt-BR",
] as const;
export type LyricsLanguage = typeof LYRICS_LANGUAGE[number];

export const LYRICS_LANGUAGE_OPTION = ["auto", ...LYRICS_LANGUAGE] as const;
export type LyricsLanguageOption = typeof LYRICS_LANGUAGE_OPTION[number];

export const LYRICS_OUTPUT_FORMAT = [
  "lrc",
  "srt",
  "vtt",
  "json",
  "txt",
] as const;
export type LyricsOutputFormat = typeof LYRICS_OUTPUT_FORMAT[number];

export const MODEL_BUILTIN_MASK: Record<LyricsModel, boolean> = {
  "tiny":     true,
  "base":     true,
  "small":    false,
  "medium":   false,
  "large-v3": false,
};

// 量化版核心文件（HF_REQUIRED_MIN：encoder_model_quantized + decoder_model_merged_quantized + 配置/分词器）实际总字节数
export const MODEL_SIZE_BYTES: Record<LyricsModel, number> = {
  "tiny":       43_624_321,
  "base":       79_680_095,
  "small":     251_877_510,
  "medium":    778_901_266,
  "large-v3": 1_563_091_551,
};

export const MODEL_REPO_ID: Record<LyricsModel, string> = {
  "tiny":     "Xenova/whisper-tiny",
  "base":     "Xenova/whisper-base",
  "small":    "Xenova/whisper-small",
  "medium":   "Xenova/whisper-medium",
  "large-v3": "Xenova/whisper-large-v3",
};
export const MODEL_MIRROR_REPO_PREFIX = "https://hf-mirror.com/";
export const MODEL_OFFICIAL_REPO_PREFIX = "https://huggingface.co/";

/* ============================
   词级 / 句级结构
============================ */

export const LYRICS_WORD_SCHEMA = z.object({
  start: z.number().min(0),
  end: z.number().min(0),
  word: z.string().min(1),
  prob: z.number().min(0).max(1),
});
export type LyricsWord = z.infer<typeof LYRICS_WORD_SCHEMA>;

export const LYRICS_SEGMENT_SCHEMA = z.object({
  id: z.number().int().min(0),
  start: z.number().min(0),
  end: z.number().min(0),
  text: z.string(),
  confidence: z.number().min(0).max(1).optional().default(1),
  words: z.array(LYRICS_WORD_SCHEMA).optional(),
});
export type LyricsSegment = z.infer<typeof LYRICS_SEGMENT_SCHEMA>;

export const LYRICS_RESULT_SCHEMA = z.object({
  task_id: z.string().optional(),
  language: z.string().min(1),
  language_probability: z.number().min(0).max(1).default(1),
  duration_sec: z.number().min(0),
  segments: z.array(LYRICS_SEGMENT_SCHEMA),
  full_text: z.string(),
});
export type LyricsResult = z.infer<typeof LYRICS_RESULT_SCHEMA>;

/* ============================
   Payload（用户参数）
============================ */

export const LYRICS_PAYLOAD_SCHEMA = z.object({
  model: z.enum(LYRICS_MODEL).default("base"),
  language: z.enum(LYRICS_LANGUAGE_OPTION).nullable().default("auto"),
  timestamp_granularity: z.enum(LYRICS_GRANULARITY).default("segment"),
  punctuation: z.boolean().default(true),
  vad_mode: z.enum(LYRICS_VAD_MODE).default("silero"),
  vad_threshold: z.number().min(-50).max(-10).default(-30),
  initial_prompt: z.string().max(512).optional(),
});
export type LyricsPayload = z.infer<typeof LYRICS_PAYLOAD_SCHEMA>;

/* ============================
   Create Body
============================ */

export const CREATE_LYRICS_BODY_SCHEMA = z.object({
  title: z.string().min(1).max(255),
  input_object_key: z.string().min(1).max(512),
  audio_original_stem: z.string().min(1).max(255).optional(),
  output_formats: z.array(z.enum(LYRICS_OUTPUT_FORMAT)).min(1)
    .default(["lrc", "srt", "json", "txt", "vtt"]),
  payload: LYRICS_PAYLOAD_SCHEMA,
});
export type CreateLyricsBody = z.infer<typeof CREATE_LYRICS_BODY_SCHEMA>;

/* ============================
   Save Edits（保存用户修订）
============================ */

export const SAVE_LYRICS_EDITS_SCHEMA = z.object({
  segments: z.array(LYRICS_SEGMENT_SCHEMA),
});
export type SaveLyricsEditsBody = z.infer<typeof SAVE_LYRICS_EDITS_SCHEMA>;

/* ============================
   Reports（存入 TaskEntity.reports.lyrics
============================ */

export const LYRICS_REPORT_SCHEMA = z.object({
  engine: z.literal("transformers.js"),
  model: z.enum(LYRICS_MODEL),
  model_path: z.string().optional(),
  detected_language: z.string(),
  language_probability: z.number().min(0).max(1),
  segment_count: z.number().int().min(0),
  word_count: z.number().int().min(0),
  avg_confidence: z.number().min(0).max(1),
  low_confidence_ratio: z.number().min(0).max(1),
  processing_wall_ms: z.number().int().min(0),
  realtime_factor: z.number().min(0),
  vad_speech_ratio: z.number().min(0).max(1).optional(),
});
export type LyricsReport = z.infer<typeof LYRICS_REPORT_SCHEMA>;

/* ============================
   模型管理 API
============================ */

export const LYRICS_MODEL_STATUS = [
  "builtin",
  "downloaded",
  "downloading",
  "not_downloaded",
  "error",
] as const;
export type LyricsModelStatus = typeof LYRICS_MODEL_STATUS[number];

export const LYRICS_MODEL_STATUS_SCHEMA = z.object({
  model: z.enum(LYRICS_MODEL),
  repo_id: z.string(),
  status: z.enum(LYRICS_MODEL_STATUS),
  size_bytes: z.number().int().min(0),
  downloaded_bytes: z.number().int().min(0).nullable(),
  progress: z.number().min(0).max(100).nullable(),
  speed_kbps: z.number().min(0).nullable(),
  eta_sec: z.number().int().min(0).nullable(),
  error_message: z.string().nullable(),
  is_builtin: z.boolean(),
  disk_free_bytes: z.number().int().min(0).nullable(),
  target_dir: z.string(),
  manual_import_available: z.boolean(),
});
export type LyricsModelStatusRO = z.infer<typeof LYRICS_MODEL_STATUS_SCHEMA>;

export const LYRICS_DOWNLOAD_MODEL_BODY_SCHEMA = z.object({
  mirror: z.boolean().default(false),
});
export type LyricsDownloadModelBody = z.infer<typeof LYRICS_DOWNLOAD_MODEL_BODY_SCHEMA>;
