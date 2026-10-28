import { z } from "zod";

export const APP_VERSION_DTO_SCHEMA = z.object({
  version: z.string(),
  build_date: z.string().nullable(),
  platform: z.string(),
  arch: z.string(),
});

export type AppVersionDto = z.infer<typeof APP_VERSION_DTO_SCHEMA>;

export const UPDATE_NOTES_SCHEMA = z.object({
  zh: z.string().optional(),
  en: z.string().optional(),
  ja: z.string().optional(),
});

export type UpdateNotesDto = z.infer<typeof UPDATE_NOTES_SCHEMA>;

export const UPDATE_CHECK_DTO_SCHEMA = z.object({
  current: z.string(),
  latest: z.string(),
  has_update: z.boolean(),
  notes: UPDATE_NOTES_SCHEMA,
  released_at: z.string().nullable(),
  download_url: z.string().nullable(),
  download_page_url: z.string(),
  source: z.enum(["official", "github", "none"]),
});

export type UpdateCheckDto = z.infer<typeof UPDATE_CHECK_DTO_SCHEMA>;
