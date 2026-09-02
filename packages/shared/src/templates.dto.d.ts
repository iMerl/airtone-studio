import { z } from "zod";
export declare const TEMPLATE_KIND: readonly ["mastering", "aerotone", "stem_separation", "vocal_enhance"];
export type TemplateKind = typeof TEMPLATE_KIND[number];
export declare const TEMPLATE_RO_SCHEMA: z.ZodObject<{
    id: z.ZodNumber;
    kind: z.ZodEnum<["mastering", "aerotone", "stem_separation", "vocal_enhance"]>;
    name: z.ZodString;
    description: z.ZodNullable<z.ZodString>;
    accent: z.ZodNullable<z.ZodEnum<["amber", "cobalt", "emerald", "rose"]>>;
    payload_json: z.ZodRecord<z.ZodString, z.ZodUnknown>;
    builtin: z.ZodBoolean;
    created_at: z.ZodString;
}, "strip", z.ZodTypeAny, {
    id: number;
    created_at: string;
    payload_json: Record<string, unknown>;
    kind: "aerotone" | "stem_separation" | "vocal_enhance" | "mastering";
    name: string;
    description: string | null;
    accent: "amber" | "cobalt" | "emerald" | "rose" | null;
    builtin: boolean;
}, {
    id: number;
    created_at: string;
    payload_json: Record<string, unknown>;
    kind: "aerotone" | "stem_separation" | "vocal_enhance" | "mastering";
    name: string;
    description: string | null;
    accent: "amber" | "cobalt" | "emerald" | "rose" | null;
    builtin: boolean;
}>;
export type TemplateRO = z.infer<typeof TEMPLATE_RO_SCHEMA>;
export declare const SAVE_TEMPLATE_BODY_SCHEMA: z.ZodObject<{
    kind: z.ZodEnum<["mastering", "aerotone", "stem_separation", "vocal_enhance"]>;
    name: z.ZodString;
    description: z.ZodDefault<z.ZodNullable<z.ZodString>>;
    accent: z.ZodDefault<z.ZodNullable<z.ZodEnum<["amber", "cobalt", "emerald", "rose"]>>>;
    payload_json: z.ZodRecord<z.ZodString, z.ZodUnknown>;
}, "strip", z.ZodTypeAny, {
    payload_json: Record<string, unknown>;
    kind: "aerotone" | "stem_separation" | "vocal_enhance" | "mastering";
    name: string;
    description: string | null;
    accent: "amber" | "cobalt" | "emerald" | "rose" | null;
}, {
    payload_json: Record<string, unknown>;
    kind: "aerotone" | "stem_separation" | "vocal_enhance" | "mastering";
    name: string;
    description?: string | null | undefined;
    accent?: "amber" | "cobalt" | "emerald" | "rose" | null | undefined;
}>;
export type SaveTemplateBody = z.infer<typeof SAVE_TEMPLATE_BODY_SCHEMA>;
//# sourceMappingURL=templates.dto.d.ts.map