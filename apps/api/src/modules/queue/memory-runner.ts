import type { Job } from "bullmq";

/**
 * 判断是否处于“内存队列”模式（单机离线/桌面版）。
 * 该模式下 BullMQ 的 Worker 依赖 Redis 的 BZPOPMIN 阻塞命令来消费任务，
 * 而 ioredis-mock 并不支持该命令，因此需要绕过 Worker 直接在进程内执行处理器。
 */
export function isMemoryQueueMode(): boolean {
  return process.env.BULLMQ_MODE !== "redis";
}

export interface MemoryJobProcessor {
  process(job: Job): Promise<unknown>;
}

/**
 * 内存队列模式下，直接异步调用处理器的 process() 执行任务（不阻塞 HTTP 响应）。
 * 处理器内部（BaseDspProcessor.runJob）会负责任务状态流转与错误落库，
 * 此处仅兜底捕获，避免触发 unhandledRejection。
 */
export function runMemoryJob(
  processor: MemoryJobProcessor,
  jobName: string,
  jobData: Record<string, unknown>,
): void {
  const job = { id: jobName, name: jobName, data: jobData } as unknown as Job;
  setImmediate(() => {
    Promise.resolve(processor.process(job)).catch((err) => {
      const message = err instanceof Error ? err.stack ?? err.message : String(err);
      console.error(`[memory-queue] ${jobName} 处理失败: ${message}`);
    });
  });
}
