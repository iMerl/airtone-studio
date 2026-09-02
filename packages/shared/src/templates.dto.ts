import { z } from "zod";

export const TEMPLATE_KIND = [
  "mastering",
  "aerotone",
  "stem_separation",
  "vocal_enhance",
] as const;
export type TemplateKind = typeof TEMPLATE_KIND[number];

export const TEMPLATE_RO_SCHEMA = z.object({
  id: z.number().int(),
  kind: z.enum(TEMPLATE_KIND),
  name: z.string(),
  description: z.string().nullable(),
  accent: z.enum(["amber", "cobalt", "emerald", "rose"]).nullable(),
  payload_json: z.record(z.string(), z.unknown()),
  builtin: z.boolean(),
  created_at: z.string(),
});
export type TemplateRO = z.infer<typeof TEMPLATE_RO_SCHEMA>;

export const SAVE_TEMPLATE_BODY_SCHEMA = z.object({
  kind: z.enum(TEMPLATE_KIND),
  name: z.string().min(1).max(64),
  description: z.string().max(255).nullable().default(null),
  accent: z.enum(["amber", "cobalt", "emerald", "rose"]).nullable().default("amber"),
  payload_json: z.record(z.string(), z.unknown()),
});
export type SaveTemplateBody = z.infer<typeof SAVE_TEMPLATE_BODY_SCHEMA>;
