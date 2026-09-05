import { z } from "zod";

export const MASTERING_PLATFORM_TARGETS = [
  { key: "spotify",   name: "Spotify",         target_lufs: -14, ceiling: -1.0, channel_count: 2 },
  { key: "apple",     name: "Apple Music",     target_lufs: -16, ceiling: -1.0, channel_count: 2 },
  { key: "youtube",   name: "YouTube",         target_lufs: -14, ceiling: -1.0, channel_count: 2 },
  { key: "tiktok",    name: "短视频 (抖音/视频号)", target_lufs: -14, ceiling: -0.8, channel_count: 2 },
  { key: "broadcast", name: "广播电视 EBU R128",target_lufs: -23, ceiling: -1.0, channel_count: 2 },
  { key: "podcast",   name: "播客 (Audible)",  target_lufs: -16, ceiling: -1.0, channel_count: 1 },
  { key: "custom",    name: "自定义",          target_lufs: -14, ceiling: -1.0, channel_count: 2 },
] as const;

export type MasteringPlatformKey = typeof MASTERING_PLATFORM_TARGETS[number]["key"];

export const MASTERING_PRESET_LIST = [
  "default", "pop_bright", "hiphop_punch", "warm_vintage",
  "vocal_focus", "punch_drums", "cinematic_huge", "classical_balance",
] as const;
export type MasteringPreset = typeof MASTERING_PRESET_LIST[number];

export const SMART_MASTERING_PAYLOAD_SCHEMA = z.object({
  preset: z.enum(MASTERING_PRESET_LIST).default("default"),
  air_db: z.number().min(0).max(5).default(1.5),
  dynamic_amount: z.number().min(0).max(100).default(50),
  makeup_gain_db: z.number().min(0).max(6).default(1.5),
  target_lufs: z.number().min(-24).max(-5).default(-14),
  ceiling_db: z.number().min(-2).max(-0.1).default(-1.0),
  eq_low_shelf_db: z.number().min(-6).max(6).default(0.0),
  eq_mid_peak_db: z.number().min(-6).max(6).default(0.0),
  eq_high_shelf_db: z.number().min(-6).max(6).default(0.5),
  enable_deesser: z.boolean().default(true),
  enable_sheet_music: z.boolean().default(false),
});

export type SmartMasteringPayload = z.infer<typeof SMART_MASTERING_PAYLOAD_SCHEMA>;

// 每个母带预设绑定的前端可见参数（air / dynamics / makeup / EQ / deesser），
// 让「预设切换」在高级参数面板上有直观反馈，并让不同预设的听感差异更明显。
export const MASTERING_PRESET_OVERRIDES: Record<MasteringPreset, Partial<SmartMasteringPayload>> = {
  default:            { air_db: 1.5, dynamic_amount: 50, makeup_gain_db: 1.5, eq_low_shelf_db: 0.0, eq_mid_peak_db: 0.0, eq_high_shelf_db: 0.5, enable_deesser: true },
  pop_bright:         { air_db: 3.0, dynamic_amount: 55, makeup_gain_db: 2.0, eq_low_shelf_db: 0.0, eq_mid_peak_db: 1.0, eq_high_shelf_db: 3.0, enable_deesser: true },
  hiphop_punch:       { air_db: 1.0, dynamic_amount: 65, makeup_gain_db: 2.5, eq_low_shelf_db: 3.0, eq_mid_peak_db: -0.5, eq_high_shelf_db: 0.5, enable_deesser: false },
  warm_vintage:       { air_db: 0.5, dynamic_amount: 45, makeup_gain_db: 2.0, eq_low_shelf_db: 1.5, eq_mid_peak_db: -1.5, eq_high_shelf_db: -1.0, enable_deesser: true },
  vocal_focus:        { air_db: 2.5, dynamic_amount: 50, makeup_gain_db: 2.0, eq_low_shelf_db: -1.5, eq_mid_peak_db: 3.0, eq_high_shelf_db: 1.5, enable_deesser: true },
  punch_drums:        { air_db: 0.5, dynamic_amount: 70, makeup_gain_db: 2.0, eq_low_shelf_db: 4.0, eq_mid_peak_db: 0.0, eq_high_shelf_db: 1.0, enable_deesser: false },
  cinematic_huge:     { air_db: 1.5, dynamic_amount: 60, makeup_gain_db: 2.5, eq_low_shelf_db: 3.5, eq_mid_peak_db: -1.0, eq_high_shelf_db: 1.5, enable_deesser: true },
  classical_balance:  { air_db: 1.0, dynamic_amount: 35, makeup_gain_db: 1.0, eq_low_shelf_db: 0.5, eq_mid_peak_db: 0.5, eq_high_shelf_db: 0.5, enable_deesser: true },
};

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
  sheet_music_pdf_path: z.string().optional(),
  sheet_music_mid_path: z.string().optional(),
  processing_wall_ms: z.number(),
  engine: z.enum(["ffmpeg", "native"]),
  md5_output: z.string().optional(),
});

export type LoudnessReport = z.infer<typeof LOUDNESS_REPORT_SCHEMA>;
