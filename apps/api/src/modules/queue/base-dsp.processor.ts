import { Logger } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { Repository } from "typeorm";
import { Job } from "bullmq";
import { WorkerHost } from "@nestjs/bullmq";
import { TaskEntity } from "../../database/entities/all-entities";
import { TaskProgressGateway } from "../realtime/task-progress.gateway";

export interface DspStep {
  key: string;
  label: string;
  progressStart: number;
  progressEnd: number;
}

export abstract class BaseDspProcessor<TPayload extends object> extends WorkerHost {
  protected abstract readonly logger: Logger;
  protected abstract readonly steps: DspStep[];
  private readonly lastDbWrite = new Map<string, { pct: number; at: number }>();

  constructor(
    @InjectRepository(TaskEntity) protected readonly tasksRepo: Repository<TaskEntity>,
    protected readonly gateway: TaskProgressGateway,
  ) {
    super();
  }

  protected async runJob(job: Job, handler: (ctx: ProcessingContext) => Promise<{ outputs: Record<string, string>; reports: Record<string, unknown>; durationSec: number | null }>) {
    const ctx: ProcessingContext = {
      job,
      taskId: job.data.taskId,
      input: job.data.input_object_key as string,
      outputDir: job.data.output_dir_abs as string | undefined ?? undefined,
      payload: job.data.payload as TPayload,
      outputFormats: job.data.output_formats ?? [],
    };
    const task = await this.tasksRepo.findOne({ where: { id: ctx.taskId } });
    if (!task) throw new Error(`task ${ctx.taskId} not found`);
    ctx.title = task.title;

    task.status = "processing";
    task.started_at = new Date();
    task.current_step = this.steps[0]?.key ?? "processing";
    task.progress = 0;
    await this.tasksRepo.save(task);
    this.pushProgress(ctx.taskId, 0, 0, this.steps[0]);

    try {
      const result = await handler(ctx);
      task.status = "completed";
      task.progress = 100;
      task.current_step = "completed";
      task.finished_at = new Date();
      task.outputs = result.outputs;
      task.reports = result.reports;
      const durSec = result.durationSec != null ? Math.round(result.durationSec) : null;
      task.duration_sec = durSec;
      task.duration_fmt = durSec != null ? fmtDur(durSec) : null;
      await this.tasksRepo.save(task);
      this.gateway?.push(ctx.taskId, "completed", {
        outputUrls: result.outputs as Record<string, string>,
        report: result.reports as Record<string, unknown>,
      });
      this.logger.log(`[${ctx.taskId}] 处理完成`);
    } catch (e: any) {
      task.status = "failed";
      task.error_code = (e?.code as string) ?? "DSP_FAILED";
      task.error_message = e?.message ?? "unknown";
      task.finished_at = new Date();
      task.current_step = "failed";
      await this.tasksRepo.save(task);
      this.gateway?.push(ctx.taskId, "failed", {
        errorCode: (e?.code as string) ?? "DSP_FAILED",
        errorMessage: e?.message ?? "unknown",
      });
      this.logger.error(`[${ctx.taskId}] 处理失败`, e?.stack ?? String(e));
      throw e;
    }
  }

  protected pushProgress(taskId: string, idx: number, progressInStepPct: number, step?: DspStep) {
    const s = step ?? this.steps[idx] ?? this.steps[this.steps.length - 1];
    if (!s) return;
    const total = s.progressStart + Math.min(1, Math.max(0, progressInStepPct / 100)) * (s.progressEnd - s.progressStart);
    this.pushTotalProgress(taskId, total, s.key, idx);
  }

  /**
   * 以“总进度百分比”推送进度（供 worker 阶段回调直接映射总体进度）。
   * DB 写入做节流：进度变化 <1% 且距上次写入 <1s 时只推 WS，不落库，
   * 避免 sql.js 每次全库落盘拖慢处理。
   */
  protected pushTotalProgress(taskId: string, totalPct: number, stepKey: string, idx?: number) {
    const total = Math.max(0, Math.min(100, totalPct));
    const stepIdx = idx ?? this.steps.findIndex(s => s.key === stepKey);
    this.gateway?.push(taskId, "progress", {
      progress: total, step: stepKey, idx: stepIdx < 0 ? 0 : stepIdx, total: this.steps.length,
    });
    const prev = this.lastDbWrite.get(taskId);
    const now = Date.now();
    if (total >= 100 || !prev || Math.abs(total - prev.pct) >= 1 || now - prev.at >= 1000) {
      this.lastDbWrite.set(taskId, { pct: total, at: now });
      void this.tasksRepo.update({ id: taskId }, { progress: total, current_step: stepKey }).catch(() => {});
    }
  }
}

export interface ProcessingContext<TPayload extends object = any> {
  job: Job;
  taskId: string;
  input: string;
  outputDir?: string;
  payload: TPayload;
  outputFormats: string[];
  title?: string;
}

function fmtDur(s: number): string {
  const m = Math.floor(s / 60); const r = Math.floor(s % 60);
  return `${m}:${String(r).padStart(2, "0")}`;
}

export function sanitizeFilename(name: string): string {
  return String(name || "").replace(/[<>:"/\\|?*\u0000-\u001f]/g, "_").slice(0, 120) || "audio";
}
