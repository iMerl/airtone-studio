import { z } from "zod";

export const AEROTONE_PRESET_LIST = [
  "default_clarity", "warm_retro", "modern_mid", "bass_focus",
  "vocal_lucidity", "broadcast_smart", "podcast_pro", "soft_air",
] as const;
export type AeroTonePreset = typeof AEROTONE_PRESET_LIST[number];

export const AEROTONE_DISTORTION_MODE = ["tape", "tube", "diode", "none"] as const;
export const AEROTONE_CHORUS_MODE = ["chorus", "flanger", "none"] as const;
export const AEROTONE_NOISE_TYPE = ["vinyl_crackle", "tape_hiss", "room_tone_300ms", "none"] as const;

export const AEROTONE_PAYLOAD_SCHEMA = z.object({
  preset: z.enum(AEROTONE_PRESET_LIST).default("default_clarity"),
  ir_asset_id: z.number().int().nullable().default(null),
  ir_mix: z.number().min(0).max(100).default(0),
  hp_hz: z.number().int().min(0).max(8000).default(60),
  lp_hz: z.number().int().min(4000).max(20000).default(18000),
  distortion_mode: z.enum(AEROTONE_DISTORTION_MODE).default("tape"),
  distortion_amount: z.number().min(0).max(100).default(15),
  chorus_mode: z.enum(AEROTONE_CHORUS_MODE).default("chorus"),
  chorus_rate_hz: z.number().min(0.05).max(5).default(0.5),
  chorus_depth_pct: z.number().min(0).max(100).default(25),
  noise_type: z.enum(AEROTONE_NOISE_TYPE).default("tape_hiss"),
  noise_gain_db: z.number().min(-60).max(0).default(-38),
  alimiter_ceiling_db: z.number().min(-2).max(0).default(-0.5),
  alimiter_release_ms: z.number().int().min(1).max(2000).default(250),
  strip_metadata: z.boolean().default(true),
});

export type AeroTonePayload = z.infer<typeof AEROTONE_PAYLOAD_SCHEMA>;

// 每个预设的差异化参数（未列出的字段沿用 AEROTONE_PAYLOAD_SCHEMA 默认值）。
// IR 卷积不默认开启：所有预设 ir_asset_id=null / ir_mix=0，由用户在前端手动选择 IR 后才生效。
export const AEROTONE_PRESET_OVERRIDES: Record<AeroTonePreset, Partial<AeroTonePayload>> = {
  default_clarity:  { ir_asset_id: null, ir_mix: 0, distortion_mode: "none", distortion_amount: 0, chorus_mode: "none", noise_type: "none" },
  warm_retro:      { ir_asset_id: null, ir_mix: 0, distortion_mode: "tape", distortion_amount: 25, chorus_mode: "chorus", chorus_rate_hz: 0.6, chorus_depth_pct: 25, noise_type: "tape_hiss", noise_gain_db: -38, lp_hz: 14000 },
  modern_mid:      { ir_asset_id: null, ir_mix: 0, distortion_mode: "tube", distortion_amount: 10, chorus_mode: "none", noise_type: "none" },
  bass_focus:      { ir_asset_id: null, ir_mix: 0, distortion_mode: "none", distortion_amount: 0, chorus_mode: "none", noise_type: "none", hp_hz: 40, lp_hz: 12000 },
  vocal_lucidity:  { ir_asset_id: null, ir_mix: 0, distortion_mode: "none", distortion_amount: 0, chorus_mode: "none", noise_type: "none", hp_hz: 80 },
  broadcast_smart: { ir_asset_id: null, ir_mix: 0, distortion_mode: "none", distortion_amount: 0, chorus_mode: "none", noise_type: "none" },
  podcast_pro:     { ir_asset_id: null, ir_mix: 0, distortion_mode: "none", distortion_amount: 0, chorus_mode: "none", noise_type: "none", lp_hz: 16000 },
  soft_air:        { ir_asset_id: null, ir_mix: 0, distortion_mode: "none", distortion_amount: 0, chorus_mode: "chorus", chorus_rate_hz: 0.4, chorus_depth_pct: 15, noise_type: "none" },
};

export function buildAeroTonePayload(preset: AeroTonePreset): AeroTonePayload {
  return AEROTONE_PAYLOAD_SCHEMA.parse({ preset, ...(AEROTONE_PRESET_OVERRIDES[preset] ?? {}) });
}

export const CREATE_AEROTONE_BODY_SCHEMA = z.object({
  title: z.string().min(1).max(255),
  input_object_key: z.string().min(1).max(512),
  output_formats: z.array(z.enum(["mp3_320", "wav_16_44k", "wav_24_48k", "flac_16_44k"])).min(1).default(["wav_16_44k", "mp3_320"]),
  payload: AEROTONE_PAYLOAD_SCHEMA,
  stats_enable: z.boolean().default(true),
});
export type CreateAeroToneBody = z.infer<typeof CREATE_AEROTONE_BODY_SCHEMA>;

export const AEROTONE_STATS_DIFF_SCHEMA = z.object({
  input_lufs: z.number().nullable(),
  output_lufs: z.number().nullable(),
  input_rms_db: z.number().nullable(),
  output_rms_db: z.number().nullable(),
  input_crest_db: z.number().nullable(),
  output_crest_db: z.number().nullable(),
  ir_used_id: z.number().int().nullable(),
  ir_used_name: z.string().nullable(),
  processing_wall_ms: z.number(),
  engine: z.enum(["ffmpeg", "native"]),
  md5_output: z.string().optional(),
});
export type AeroToneStatsDiff = z.infer<typeof AEROTONE_STATS_DIFF_SCHEMA>;
