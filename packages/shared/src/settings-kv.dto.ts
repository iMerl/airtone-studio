import { z } from "zod";

export const OUTPUT_PATH_VARS = ["{HOME}", "{DATE}", "{PROJECT}", "{USER}", "{AIRTONE_HOME}", "{WORKSPACE}"] as const;

export const SETTINGS_READONLY_KEYS = [
  "db_path",
  "app_version",
  "ffmpeg_path",
  "ffprobe_path",
  "build_timestamp",
  "workspace_root",
] as const;

export const FACTORY_SETTINGS_SCHEMA = z.object({
  workspace_root: z.string().default(""),
  data_dir: z.string().min(1).default("{WORKSPACE}/workspace/data"),
  upload_dir: z.string().min(1).default("{WORKSPACE}/workspace/uploads"),
  project_root: z.string().min(1).default("{WORKSPACE}/workspace/projects"),
  default_export_dir: z.string().min(1).default("{WORKSPACE}/workspace/exports"),
  preview_sample_rate_hz: z.number().int().min(8000).max(192000).default(44100),
  default_ir_id: z.number().int().nullable().default(1),
  default_mastering_preset: z.string().default("default"),
  default_aerotone_preset: z.string().default("default_clarity"),
  ui_theme: z.enum(["dark", "light", "sony-industrial"]).default("sony-industrial"),
  ui_accent: z.enum(["amber", "cobalt", "emerald", "rose"]).default("amber"),
  ui_primary_font: z.string().default("\"Inter\", system-ui, sans-serif"),
  ui_mono_font: z.string().default("\"JetBrains Mono\", ui-monospace, SFMono-Regular, monospace"),
  ui_scale: z.number().min(0.8).max(1.5).default(1.0),
  enable_preview_sound: z.boolean().default(true),
  enable_visual_glow: z.boolean().default(true),
  language: z.enum(["en", "zh", "ja"]).default("zh"),
  notify_on_task: z.boolean().default(true),
  notify_on_error: z.boolean().default(true),
  notify_sound: z.boolean().default(false),
  ffmpeg_concurrency: z.number().int().min(1).max(16).default(2),
  dsp_engine: z.enum(["ffmpeg", "native"]).default("ffmpeg"),
  loudnorm_pass_2_windows: z.number().int().min(1).max(15).default(10),
  deesser_freq_hz: z.number().int().min(2000).max(20000).default(5500),
  dsp_backup_native_on_fail: z.boolean().default(true),
  export_meta_write_bwf: z.boolean().default(true),
  export_meta_write_id3v2: z.boolean().default(true),
  export_default_formats: z.array(z.string()).default(["mp3_320", "wav_16_44k"]),
  api_key_protect: z.string().default(""),
  data_retention_days: z.number().int().min(-1).max(3650).default(30),
  backup_dir: z.string().default("{WORKSPACE}/workspace/backups"),
  db_path: z.string().default("{WORKSPACE}/workspace/data/airtone.db"),
  app_version: z.string().default("0.1.0"),
  ffmpeg_path: z.string().default(""),
  ffprobe_path: z.string().default(""),
  build_timestamp: z.string().default(""),
  dsp_regression_records: z.string().max(1024 * 1024).default("[]"),
});

export type FactorySettings = z.infer<typeof FACTORY_SETTINGS_SCHEMA>;

export const SETTINGS_DTO_SCHEMA = FACTORY_SETTINGS_SCHEMA;
export type SettingsDTO = z.infer<typeof SETTINGS_DTO_SCHEMA>;

export const SETTINGS_PATCH_DTO_SCHEMA = FACTORY_SETTINGS_SCHEMA.partial().omit(
  Object.fromEntries(SETTINGS_READONLY_KEYS.map(k => [k, true])) as Record<typeof SETTINGS_READONLY_KEYS[number], true>
);
export type SettingsPatchDTO = z.infer<typeof SETTINGS_PATCH_DTO_SCHEMA>;

export const FACTORY_SETTINGS: FactorySettings = FACTORY_SETTINGS_SCHEMA.parse({});
