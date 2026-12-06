import { z } from "zod";
import presetsDataRaw from "./mastering-presets.json";

// ===== 类型锚点（编译时已知的字面量 key，供 zod enum 与类型推断使用）=====
export const MASTERING_PRESET_LIST = [
  "default", "pop_bright", "hiphop_punch", "warm_vintage",
  "vocal_focus", "punch_drums", "cinematic_huge", "classical_balance",
] as const;
export type MasteringPreset = typeof MASTERING_PRESET_LIST[number];

const PLATFORM_KEYS = ["spotify", "apple", "youtube", "tiktok", "broadcast", "podcast", "custom"] as const;
export type MasteringPlatformKey = typeof PLATFORM_KEYS[number];

// ===== 通用单版交付规格（一次导出服务所有主流平台）=====
// 取各平台归一目标中最响的一档（-14 LUFS），平台只会衰减、不会提升；
// 真峰值取 -1.0 dBTP，在满足平台归一化要求的同时，为 AAC/Opus/Vorbis 有损转码的 intersample 过冲留出安全余量。
export const UNIVERSAL_MASTER_SPEC = {
  target_lufs: -14,
  ceiling_db: -1.0,
  sample_rate: 44100,
  bit_depth: 16,
  max_lra_lu: 8,
  lufs_tolerance: 0.5,
  true_peak_limit_db: -1.0,
} as const;

// 各平台播放端的响度归一目标与转码格式（用于交付报告中的处理矩阵）
export const MASTERING_PLAYBACK_PROFILES = [
  { key: "spotify", name: "Spotify", normalization_lufs: -14, codec: "Vorbis/AAC" },
  { key: "apple", name: "Apple Music", normalization_lufs: -16, codec: "AAC" },
  { key: "youtube", name: "YouTube", normalization_lufs: -14, codec: "Opus/AAC" },
  { key: "tiktok", name: "抖音 / TikTok / 视频号", normalization_lufs: -14, codec: "AAC" },
] as const;
export type MasteringPlaybackProfile = typeof MASTERING_PLAYBACK_PROFILES[number];

// ===== JSON 数据源校验 =====
export const EQ_BAND_SCHEMA = z.object({
  type: z.enum(["peaking", "lowpass", "highpass", "lowshelf", "highshelf"]),
  freq_hz: z.number().positive(),
  q: z.number().optional(),
  gain_db: z.number().optional(),
});
export type EqBand = z.infer<typeof EQ_BAND_SCHEMA>;

const MASTERING_PRESETS_DATA_SCHEMA = z.object({
  schema_version: z.string(),
  title: z.string(),
  presets: z.array(z.object({
    key: z.enum(MASTERING_PRESET_LIST),
    label_en: z.string(),
    label_zh: z.string(),
    description: z.string(),
    accent: z.boolean().optional(),
    params: z.object({
      air_db: z.number(),
      dynamic_amount: z.number(),
      makeup_gain_db: z.number(),
      eq_low_shelf_db: z.number(),
      eq_mid_peak_db: z.number(),
      eq_high_shelf_db: z.number(),
      enable_deesser: z.boolean(),
    }),
    eq_curve: z.array(EQ_BAND_SCHEMA),
  })),
  platform_targets: z.array(z.object({
    key: z.enum(PLATFORM_KEYS),
    name: z.string(),
    target_lufs: z.number(),
    ceiling_db: z.number(),
    channel_count: z.number().int(),
  })),
  param_schema: z.record(z.unknown()),
});

const PRESETS_DATA = MASTERING_PRESETS_DATA_SCHEMA.parse(presetsDataRaw);

// ===== payload schema =====
export const SMART_MASTERING_PAYLOAD_SCHEMA = z.object({
  preset: z.enum(MASTERING_PRESET_LIST).default("default"),
  air_db: z.number().min(0).max(5).default(1.5),
  dynamic_amount: z.number().min(0).max(100).default(50),
  makeup_gain_db: z.number().min(0).max(6).default(1.5),
  target_lufs: z.number().min(-24).max(-5).default(UNIVERSAL_MASTER_SPEC.target_lufs),
  ceiling_db: z.number().min(-2).max(-0.1).default(UNIVERSAL_MASTER_SPEC.ceiling_db),
  eq_low_shelf_db: z.number().min(-6).max(6).default(0.0),
  eq_mid_peak_db: z.number().min(-6).max(6).default(0.0),
  eq_high_shelf_db: z.number().min(-6).max(6).default(0.5),
  enable_deesser: z.boolean().default(true),
  enable_sheet_music: z.boolean().default(false),
});

export type SmartMasteringPayload = z.infer<typeof SMART_MASTERING_PAYLOAD_SCHEMA>;

// ===== 从 JSON 派生导出（替代硬编码）=====

export const MASTERING_PLATFORM_TARGETS = PRESETS_DATA.platform_targets.map((t) => ({
  key: t.key,
  name: t.name,
  target_lufs: t.target_lufs,
  ceiling: t.ceiling_db,
  channel_count: t.channel_count,
}));

export const MASTERING_PRESET_OVERRIDES: Record<MasteringPreset, Partial<SmartMasteringPayload>> = PRESETS_DATA.presets.reduce(
  (acc, p) => {
    acc[p.key] = p.params;
    return acc;
  },
  {} as Record<MasteringPreset, Partial<SmartMasteringPayload>>,
);

export interface MasteringPresetMeta {
  key: MasteringPreset;
  label_en: string;
  label_zh: string;
  description: string;
  accent: boolean;
}

export const MASTERING_PRESET_META: MasteringPresetMeta[] = PRESETS_DATA.presets.map((p) => ({
  key: p.key,
  label_en: p.label_en,
  label_zh: p.label_zh,
  description: p.description,
  accent: p.accent ?? false,
}));

export const MASTERING_PRESET_EQ: Record<MasteringPreset, EqBand[]> = PRESETS_DATA.presets.reduce(
  (acc, p) => {
    acc[p.key] = p.eq_curve;
    return acc;
  },
  {} as Record<MasteringPreset, EqBand[]>,
);

// 生成某个预设的完整 payload（含 preset 专属参数；target_lufs / ceiling_db 由目标平台决定，需调用方覆盖）。
export function buildMasteringPayload(preset: MasteringPreset, overrides?: Partial<SmartMasteringPayload>): SmartMasteringPayload {
  return SMART_MASTERING_PAYLOAD_SCHEMA.parse({ preset, ...(MASTERING_PRESET_OVERRIDES[preset] ?? {}), ...(overrides ?? {}) });
}

export const EXPORT_FORMAT_SCHEMA = z.enum([
  "mp3_320", "mp3_V0", "aac_256",
  "wav_16_44k", "wav_24_48k", "wav_24_96k",
  "flac_16_44k", "flac_24_96k",
  "stem_zip",
]);
export type ExportFormat = z.infer<typeof EXPORT_FORMAT_SCHEMA>;

export const CREATE_MASTERING_BODY_SCHEMA = z.object({
  title: z.string().min(1).max(255),
  input_object_key: z.string().min(1).max(512),
  output_formats: z.array(EXPORT_FORMAT_SCHEMA).min(1).default(["mp3_320", "wav_16_44k"]),
  payload: SMART_MASTERING_PAYLOAD_SCHEMA,
});

export type CreateMasteringBody = z.infer<typeof CREATE_MASTERING_BODY_SCHEMA>;

export const LOUDNESS_REPORT_PER_PLATFORM_SCHEMA = z.object({
  platform: z.string(),
  platform_name: z.string().optional(),
  // 该平台播放端的响度归一目标，以及本文件会被调整的增益（负数=衰减）
  normalization_lufs: z.number().nullable().optional(),
  gain_applied_db: z.number().nullable().optional(),
  codec: z.string().optional(),
  integrated_lufs: z.number().nullable(),
  lra: z.number().nullable(),
  true_peak_db: z.number().nullable(),
  passed: z.boolean(),
});

export const LOUDNESS_REPORT_SCHEMA = z.object({
  input_duration_sec: z.number(),
  output_duration_sec: z.number(),
  integrated_lufs: z.number(),
  lra_lu: z.number(),
  true_peak_db: z.number(),
  per_platform: z.array(LOUDNESS_REPORT_PER_PLATFORM_SCHEMA),
  universal_compliant: z.boolean().optional(),
  sheet_music_pdf_path: z.string().optional(),
  sheet_music_mid_path: z.string().optional(),
  processing_wall_ms: z.number(),
  engine: z.enum(["ffmpeg", "native"]),
  md5_output: z.string().optional(),
});

export type LoudnessReport = z.infer<typeof LOUDNESS_REPORT_SCHEMA>;
