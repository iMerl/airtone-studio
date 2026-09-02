import { z } from "zod";
export const TEMPLATE_KIND = [
    "mastering",
    "aerotone",
    "stem_separation",
    "vocal_enhance",
];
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
export const SAVE_TEMPLATE_BODY_SCHEMA = z.object({
    kind: z.enum(TEMPLATE_KIND),
    name: z.string().min(1).max(64),
    description: z.string().max(255).nullable().default(null),
    accent: z.enum(["amber", "cobalt", "emerald", "rose"]).nullable().default("amber"),
    payload_json: z.record(z.string(), z.unknown()),
});
//# sourceMappingURL=templates.dto.js.map