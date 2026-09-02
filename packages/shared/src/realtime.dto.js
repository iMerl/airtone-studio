import { z } from "zod";
export const WS_MSG_PROGRESS_SCHEMA = z.object({
    type: z.literal("progress"),
    taskId: z.string(),
    progress: z.number().min(0).max(100),
    step: z.string(),
    idx: z.number().int().min(0),
    total: z.number().int().min(0),
});
export const WS_MSG_COMPLETED_SCHEMA = z.object({
    type: z.literal("completed"),
    taskId: z.string(),
    outputUrls: z.record(z.string(), z.string()),
    report: z.record(z.string(), z.unknown()),
});
export const WS_MSG_FAILED_SCHEMA = z.object({
    type: z.literal("failed"),
    taskId: z.string(),
    errorCode: z.string(),
    errorMessage: z.string(),
});
export const WS_MSG_LOG_SCHEMA = z.object({
    type: z.literal("log"),
    taskId: z.string(),
    level: z.enum(["info", "warn", "error", "debug"]),
    message: z.string(),
    ts: z.string(),
});
export const WS_MESSAGE_SCHEMA = z.discriminatedUnion("type", [
    WS_MSG_PROGRESS_SCHEMA,
    WS_MSG_COMPLETED_SCHEMA,
    WS_MSG_FAILED_SCHEMA,
    WS_MSG_LOG_SCHEMA,
]);
//# sourceMappingURL=realtime.dto.js.map