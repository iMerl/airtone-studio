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
  ir_asset_id: z.number().int().nullable().default(1),
  ir_mix: z.number().min(0).max(100).default(35),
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
