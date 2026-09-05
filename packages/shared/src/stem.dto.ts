import { z } from "zod";

export const STEM_NAMES = ["drums", "bass", "other", "vocals"] as const;
export type StemName = typeof STEM_NAMES[number];

export const STEM_SEPARATION_PAYLOAD_SCHEMA = z.object({
  stems: z.array(z.enum(STEM_NAMES)).min(1).default(["drums", "bass", "other", "vocals"]),
});
export type StemSeparationPayload = z.infer<typeof STEM_SEPARATION_PAYLOAD_SCHEMA>;

export const CREATE_STEM_BODY_SCHEMA = z.object({
  title: z.string().min(1).max(255),
  input_object_key: z.string().min(1).max(512),
  output_formats: z.array(z.enum(["wav_16_44k"])).min(1).default(["wav_16_44k"]),
  payload: STEM_SEPARATION_PAYLOAD_SCHEMA,
});
export type CreateStemBody = z.infer<typeof CREATE_STEM_BODY_SCHEMA>;
