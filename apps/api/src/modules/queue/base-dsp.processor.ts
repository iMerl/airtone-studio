import { Logger } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { Repository } from "typeorm";
import { Job } from "bullmq";
import { WorkerHost } from "@nestjs/bullmq";
import { TaskEntity } from "../../database/entities/all-entities";
import { TaskProgressGateway } from "../realtime/task-progress.gateway";
import type { WSMessage } from "@airtone/shared";
import { LicenseService } from "../license/license.service";
import type { LicenseStatus } from "@airtone/shared";

class LicenseGateError extends Error {
  override name = "LicenseGateError";
  code: string;
  constructor(message: string, code = "LICENSE_EXPIRED") {
    super(message);
    this.code = code;
  }
}

export function ensureDspLicensed(status: LicenseStatus, reason?: string): void {
  if (status === "activated" || status === "trial") return;
  const msg = reason === "TRIAL_EXPIRED"
    ? "免费试用期已到期。请到【音乐发行 → 全球发行 → 激活码】页面，或加入官方微信社群凭机器码领取永久免费激活码。"
    : `授权验证失败（${reason ?? "UNKNOWN"}），请重新激活或联系官方社群获取免费激活码。`;
  throw new LicenseGateError(msg, `LICENSE_${status.toUpperCase()}`);
}

export interface DspStep {
  key: string;
  label: string;
  progressStart: number;
  progressEnd: number;
}

export abstract class BaseDspProcessor<TPayload extends object> extends WorkerHost {
  protected abstract readonly logger: Logger;
  protected abstract readonly steps: DspStep[];

  constructor(
    @InjectRepository(TaskEntity) protected readonly tasksRepo: Repository<TaskEntity>,
    protected readonly gateway: TaskProgressGateway,
    protected readonly licenseService: LicenseService,
  ) {
    super();
  }

  protected async runJob(job: Job, handler: (ctx: ProcessingContext) => Promise<{ outputs: Record<string, string>; reports: Record<string, unknown>; durationSec: number | null }>) {
    const gate = await this.licenseService.requireActivatedOrTrial();
    ensureDspLicensed(gate.status, gate.reason);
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
    this.gateway?.push(taskId, "progress", { progress: total, step: s.key, idx, total: this.steps.length });
    // 同步写回 DB，确保 WS 断开时 HTTP 轮询仍能拿到中间进度（避免进度条“假死”）
    void this.tasksRepo.update({ id: taskId }, { progress: total, current_step: s.key }).catch(() => {});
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
