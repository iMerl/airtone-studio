import { z } from "zod";

export const TASK_MODULE = [
  "smart_mastering",
  "aerotone",
  "stem_separation",
  "vocal_enhance",
  "music_remaster",
  "stem_studio",
  "lyrics",
  "forensics",
  "cleanup",
] as const;
export type TaskModule = typeof TASK_MODULE[number];

export const TASK_STATUS = ["pending", "queued", "processing", "completed", "failed", "cancelled"] as const;
export type TaskStatus = typeof TASK_STATUS[number];

export const LIST_TASK_QUERY_SCHEMA = z.object({
  module: z.enum(TASK_MODULE).optional(),
  status: z.enum(TASK_STATUS).optional(),
  title_like: z.string().min(1).max(64).optional(),
  page: z.coerce.number().int().min(1).default(1),
  page_size: z.coerce.number().int().min(1).max(100).default(20),
});

export type ListTaskQuery = z.infer<typeof LIST_TASK_QUERY_SCHEMA>;

export const TASK_RO_SCHEMA = z.object({
  id: z.string(),
  module: z.enum(TASK_MODULE),
  title: z.string(),
  status: z.enum(TASK_STATUS),
  progress: z.number().min(0).max(100),
  current_step: z.string().nullable(),
  duration_sec: z.number().int().min(0).nullable(),
  duration_fmt: z.string().nullable(),
  outputs: z.record(z.string(), z.string()).default({}),
  reports: z.record(z.string(), z.unknown()).default({}),
  error_code: z.string().nullable(),
  error_message: z.string().nullable(),
  created_at: z.string(),
  started_at: z.string().nullable(),
  finished_at: z.string().nullable(),
  payload_json: z.record(z.string(), z.unknown()).nullable(),
  output_dir_abs: z.string().nullable(),
  input_object_key: z.string().nullable(),
});

export type TaskRO = z.infer<typeof TASK_RO_SCHEMA>;

export const TASK_LIST_RO_SCHEMA = z.object({
  items: z.array(TASK_RO_SCHEMA),
  total: z.number().int(),
  page: z.number().int(),
  page_size: z.number().int(),
});
export type TaskListRO = z.infer<typeof TASK_LIST_RO_SCHEMA>;
