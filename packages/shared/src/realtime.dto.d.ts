import { z } from "zod";
export declare const WS_MSG_PROGRESS_SCHEMA: z.ZodObject<{
    type: z.ZodLiteral<"progress">;
    taskId: z.ZodString;
    progress: z.ZodNumber;
    step: z.ZodString;
    idx: z.ZodNumber;
    total: z.ZodNumber;
}, "strip", z.ZodTypeAny, {
    type: "progress";
    progress: number;
    total: number;
    taskId: string;
    step: string;
    idx: number;
}, {
    type: "progress";
    progress: number;
    total: number;
    taskId: string;
    step: string;
    idx: number;
}>;
export declare const WS_MSG_COMPLETED_SCHEMA: z.ZodObject<{
    type: z.ZodLiteral<"completed">;
    taskId: z.ZodString;
    outputUrls: z.ZodRecord<z.ZodString, z.ZodString>;
    report: z.ZodRecord<z.ZodString, z.ZodUnknown>;
}, "strip", z.ZodTypeAny, {
    type: "completed";
    taskId: string;
    outputUrls: Record<string, string>;
    report: Record<string, unknown>;
}, {
    type: "completed";
    taskId: string;
    outputUrls: Record<string, string>;
    report: Record<string, unknown>;
}>;
export declare const WS_MSG_FAILED_SCHEMA: z.ZodObject<{
    type: z.ZodLiteral<"failed">;
    taskId: z.ZodString;
    errorCode: z.ZodString;
    errorMessage: z.ZodString;
}, "strip", z.ZodTypeAny, {
    type: "failed";
    taskId: string;
    errorCode: string;
    errorMessage: string;
}, {
    type: "failed";
    taskId: string;
    errorCode: string;
    errorMessage: string;
}>;
export declare const WS_MSG_LOG_SCHEMA: z.ZodObject<{
    type: z.ZodLiteral<"log">;
    taskId: z.ZodString;
    level: z.ZodEnum<["info", "warn", "error", "debug"]>;
    message: z.ZodString;
    ts: z.ZodString;
}, "strip", z.ZodTypeAny, {
    message: string;
    type: "log";
    taskId: string;
    level: "info" | "warn" | "error" | "debug";
    ts: string;
}, {
    message: string;
    type: "log";
    taskId: string;
    level: "info" | "warn" | "error" | "debug";
    ts: string;
}>;
export declare const WS_MESSAGE_SCHEMA: z.ZodDiscriminatedUnion<"type", [z.ZodObject<{
    type: z.ZodLiteral<"progress">;
    taskId: z.ZodString;
    progress: z.ZodNumber;
    step: z.ZodString;
    idx: z.ZodNumber;
    total: z.ZodNumber;
}, "strip", z.ZodTypeAny, {
    type: "progress";
    progress: number;
    total: number;
    taskId: string;
    step: string;
    idx: number;
}, {
    type: "progress";
    progress: number;
    total: number;
    taskId: string;
    step: string;
    idx: number;
}>, z.ZodObject<{
    type: z.ZodLiteral<"completed">;
    taskId: z.ZodString;
    outputUrls: z.ZodRecord<z.ZodString, z.ZodString>;
    report: z.ZodRecord<z.ZodString, z.ZodUnknown>;
}, "strip", z.ZodTypeAny, {
    type: "completed";
    taskId: string;
    outputUrls: Record<string, string>;
    report: Record<string, unknown>;
}, {
    type: "completed";
    taskId: string;
    outputUrls: Record<string, string>;
    report: Record<string, unknown>;
}>, z.ZodObject<{
    type: z.ZodLiteral<"failed">;
    taskId: z.ZodString;
    errorCode: z.ZodString;
    errorMessage: z.ZodString;
}, "strip", z.ZodTypeAny, {
    type: "failed";
    taskId: string;
    errorCode: string;
    errorMessage: string;
}, {
    type: "failed";
    taskId: string;
    errorCode: string;
    errorMessage: string;
}>, z.ZodObject<{
    type: z.ZodLiteral<"log">;
    taskId: z.ZodString;
    level: z.ZodEnum<["info", "warn", "error", "debug"]>;
    message: z.ZodString;
    ts: z.ZodString;
}, "strip", z.ZodTypeAny, {
    message: string;
    type: "log";
    taskId: string;
    level: "info" | "warn" | "error" | "debug";
    ts: string;
}, {
    message: string;
    type: "log";
    taskId: string;
    level: "info" | "warn" | "error" | "debug";
    ts: string;
}>]>;
export type WSMessage = z.infer<typeof WS_MESSAGE_SCHEMA>;
//# sourceMappingURL=realtime.dto.d.ts.map