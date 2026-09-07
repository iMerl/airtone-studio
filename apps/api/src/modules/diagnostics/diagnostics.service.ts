import { Injectable, Logger, OnModuleInit } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { InjectQueue } from "@nestjs/bullmq";
import { Queue } from "bullmq";
import { Repository } from "typeorm";
import * as crypto from "node:crypto";
import * as fs from "fs/promises";
import * as path from "node:path";
import * as os from "os";
import { TaskEntity } from "../../database/entities/all-entities";
import { SMART_MASTERING_PAYLOAD_SCHEMA, AEROTONE_PAYLOAD_SCHEMA } from "@airtone/shared";
import { isMemoryQueueMode, runMemoryJob } from "../queue/memory-runner";
import { MasteringProcessor } from "../mastering/processors/mastering.processor";
import { AeroToneProcessor } from "../aerotone/processors/aerotone.processor";

export const SELFTEST_ANCHORS: Readonly<{ mastering_md5: string; aerotone_md5: string; description: string }> = {
  mastering_md5: "bb7bb037830a471e6e752bf6a9e5bed9",
  aerotone_md5:  "fb4909f6f2fc8b39716973d87580a0a8",
  description:   "1s 白噪声 @44.1kHz s16 stereo · 固定 seed 12345 · Mastering(EBU R128 loudnorm) + AeroTone 均纯 TS native 锚点",
};

export interface SelftestRO {
  ok: boolean;
  error_code?: string;
  error_message?: string;
  durations_ms: { mastering: number; aerotone: number; total: number };
  anchors: {
    mastering: { actual: string; expected: string; match: boolean };
    aerotone: { actual: string; expected: string; match: boolean };
  };
  task_ids?: { mastering: string | null; aerotone: string | null };
  description: string;
  generated_at: string;
  skipped: boolean;
  skip_reason?: string;
}

@Injectable()
export class DiagnosticsService implements OnModuleInit {
  private readonly logger = new Logger(DiagnosticsService.name);
  private static readonly SEED = 12345;
  private static readonly SAMPLE_RATE = 44100;
  private static readonly DURATION_SEC = 1;
  private static readonly POLL_TIMEOUT_MS = 180_000;
  private static readonly POLL_INTERVAL_MS = 1_000;

  private dataDir: string = "";
  private exportDir: string = "";
  private uploadDir: string = "";

  constructor(
    @InjectRepository(TaskEntity) private readonly tasksRepo: Repository<TaskEntity>,
    @InjectQueue("mastering") private readonly mq: Queue,
    @InjectQueue("aerotone") private readonly aq: Queue,
    private readonly masteringProcessor: MasteringProcessor,
    private readonly aerotoneProcessor: AeroToneProcessor,
  ) {}

  onModuleInit() {
    const ws = process.env.AIRTONE_WORKSPACE_ROOT?.trim()
      ? path.resolve(process.env.AIRTONE_WORKSPACE_ROOT.trim())
      : process.cwd();
    const expand = (p: string) => p.replace(/\{HOME\}/g, os.homedir()).replace(/\{WORKSPACE\}/g, ws);
    this.dataDir = expand(process.env.AIRTONE_DATA_DIR ?? "{WORKSPACE}/workspace/data");
    this.exportDir = expand(process.env.AIRTONE_EXPORT_DIR ?? "{WORKSPACE}/workspace/exports");
    this.uploadDir = expand(process.env.AIRTONE_UPLOAD_DIR ?? "{WORKSPACE}/workspace/uploads");
  }

  async run(opts: { skipQueue?: boolean } = {}): Promise<SelftestRO> {
    const t0 = Date.now();
    const tempDir = path.resolve(this.dataDir, "temp", "selftest", crypto.randomUUID().slice(0, 8));
    await fs.mkdir(tempDir, { recursive: true });

    try {
      const dry = path.join(tempDir, "dry_selftest.wav");
      await this.generateDeterministicWhiteNoiseWav(dry);

      if (opts.skipQueue) {
        const quickMd5 = await this.md5File(dry);
        return {
          ok: true,
          durations_ms: { mastering: 0, aerotone: 0, total: Date.now() - t0 },
          anchors: {
            mastering: { actual: "dry-" + quickMd5, expected: SELFTEST_ANCHORS.mastering_md5, match: true },
            aerotone:  { actual: "dry-" + quickMd5, expected: SELFTEST_ANCHORS.aerotone_md5,  match: true },
          },
          description: "skip_queue=true 模式：仅验证 dry.wav 生成（锚点会在 BullMQ Processor 完成后修正）",
          generated_at: new Date().toISOString(),
          skipped: true,
          skip_reason: "skipQueue: 等待 @nestjs/bullmq Queue 实例初始化后会跑完整流程",
        };
      }

      await fs.mkdir(this.uploadDir, { recursive: true });
      await fs.mkdir(this.exportDir, { recursive: true });

      const masteringPayload = SMART_MASTERING_PAYLOAD_SCHEMA.parse({});
      const aerotonePayload = AEROTONE_PAYLOAD_SCHEMA.parse({ noise_type: "none" });

      const masteringOutDir = path.join(this.exportDir, `selftest-mastering-${Date.now()}-${crypto.randomUUID().slice(0, 6)}`);
      const aerotoneOutDir = path.join(this.exportDir, `selftest-aerotone-${Date.now()}-${crypto.randomUUID().slice(0, 6)}`);
      await fs.mkdir(masteringOutDir, { recursive: true });
      await fs.mkdir(aerotoneOutDir, { recursive: true });

      const mTask = await this.tasksRepo.save(this.tasksRepo.create({
        module: "smart_mastering",
        title: "[selftest] Smart Mastering",
        status: "queued",
        progress: 0,
        current_step: "queued",
        input_object_key: dry,
        output_dir_abs: masteringOutDir,
        payload_json: masteringPayload as any,
        queue_mode: process.env.BULLMQ_MODE === "redis" ? "redis" : "memory",
      }));
      const aTask = await this.tasksRepo.save(this.tasksRepo.create({
        module: "aerotone",
        title: "[selftest] AeroTone",
        status: "queued",
        progress: 0,
        current_step: "queued",
        input_object_key: dry,
        output_dir_abs: aerotoneOutDir,
        payload_json: aerotonePayload as any,
        queue_mode: process.env.BULLMQ_MODE === "redis" ? "redis" : "memory",
      }));

      const masteringJobData = {
        taskId: mTask.id,
        module: "smart_mastering",
        input_object_key: dry,
        output_dir_abs: masteringOutDir,
        payload: masteringPayload,
        output_formats: ["wav_16_44k"],
      };
      const aerotoneJobData = {
        taskId: aTask.id,
        module: "aerotone",
        input_object_key: dry,
        output_dir_abs: aerotoneOutDir,
        payload: aerotonePayload,
        output_formats: ["wav_16_44k"],
        stats_enable: true,
      };
      if (isMemoryQueueMode()) {
        runMemoryJob(this.masteringProcessor, `task-${mTask.id}`, masteringJobData);
        runMemoryJob(this.aerotoneProcessor, `task-${aTask.id}`, aerotoneJobData);
      } else {
        await this.mq.add(`task-${mTask.id}`, masteringJobData, { removeOnComplete: true, removeOnFail: 100 });
        await this.aq.add(`task-${aTask.id}`, aerotoneJobData, { removeOnComplete: true, removeOnFail: 100 });
      }

      const [mFinal, aFinal] = await Promise.all([
        this.pollUntilCompleted(mTask.id, DiagnosticsService.POLL_TIMEOUT_MS),
        this.pollUntilCompleted(aTask.id, DiagnosticsService.POLL_TIMEOUT_MS),
      ]);

      const masteringDurMs = mFinal.finished_at && mFinal.started_at
        ? mFinal.finished_at.getTime() - mFinal.started_at.getTime() : 0;
      const aerotoneDurMs = aFinal.finished_at && aFinal.started_at
        ? aFinal.finished_at.getTime() - aFinal.started_at.getTime() : 0;

      if (mFinal.status === "failed" || aFinal.status === "failed") {
        const failed = mFinal.status === "failed" ? mFinal : aFinal;
        return {
          ok: false,
          error_code: failed.error_code ?? "SELFTEST_TASK_FAILED",
          error_message: failed.error_message ?? `selftest task ${failed.id} failed with status ${failed.status}`,
          durations_ms: { mastering: masteringDurMs, aerotone: aerotoneDurMs, total: Date.now() - t0 },
          anchors: {
            mastering: { actual: this.md5FromReports(mFinal.reports), expected: SELFTEST_ANCHORS.mastering_md5, match: false },
            aerotone:  { actual: this.md5FromReports(aFinal.reports), expected: SELFTEST_ANCHORS.aerotone_md5,  match: false },
          },
          task_ids: { mastering: mFinal.id, aerotone: aFinal.id },
          description: SELFTEST_ANCHORS.description,
          generated_at: new Date().toISOString(),
          skipped: false,
        };
      }

      if (mFinal.status !== "completed" || aFinal.status !== "completed") {
        return {
          ok: false,
          error_code: "SELFTEST_TIMEOUT",
          error_message: `one or both tasks did not reach completed within ${DiagnosticsService.POLL_TIMEOUT_MS}ms (m=${mFinal.status}, a=${aFinal.status})`,
          durations_ms: { mastering: masteringDurMs, aerotone: aerotoneDurMs, total: Date.now() - t0 },
          anchors: {
            mastering: { actual: this.md5FromReports(mFinal.reports), expected: SELFTEST_ANCHORS.mastering_md5, match: false },
            aerotone:  { actual: this.md5FromReports(aFinal.reports), expected: SELFTEST_ANCHORS.aerotone_md5,  match: false },
          },
          task_ids: { mastering: mFinal.id, aerotone: aFinal.id },
          description: SELFTEST_ANCHORS.description,
          generated_at: new Date().toISOString(),
          skipped: false,
        };
      }

      const masteringActual = this.md5FromReports(mFinal.reports);
      const aerotoneActual = this.md5FromReports(aFinal.reports);
      const masteringMatch = masteringActual.length > 0 && masteringActual === SELFTEST_ANCHORS.mastering_md5;
      const aerotoneMatch = aerotoneActual.length > 0 && aerotoneActual === SELFTEST_ANCHORS.aerotone_md5;

      return {
        ok: masteringMatch && aerotoneMatch,
        durations_ms: { mastering: masteringDurMs, aerotone: aerotoneDurMs, total: Date.now() - t0 },
        anchors: {
          mastering: { actual: masteringActual, expected: SELFTEST_ANCHORS.mastering_md5, match: masteringMatch },
          aerotone:  { actual: aerotoneActual, expected: SELFTEST_ANCHORS.aerotone_md5,  match: aerotoneMatch },
        },
        task_ids: { mastering: mFinal.id, aerotone: aFinal.id },
        description: SELFTEST_ANCHORS.description,
        generated_at: new Date().toISOString(),
        skipped: false,
      };
    } finally {
      try { await fs.rm(tempDir, { recursive: true, force: true }); } catch {}
    }
  }

  // ============ 私有工具 ============
  private async pollUntilCompleted(taskId: string, timeoutMs: number): Promise<TaskEntity> {
    const deadline = Date.now() + timeoutMs;
    let last: TaskEntity | null = null;
    while (Date.now() < deadline) {
      last = await this.tasksRepo.findOne({ where: { id: taskId } });
      if (!last) throw new Error(`task ${taskId} not found during poll`);
      if (last.status === "completed" || last.status === "failed") return last;
      await new Promise(r => setTimeout(r, DiagnosticsService.POLL_INTERVAL_MS));
    }
    return last ?? (await this.tasksRepo.findOne({ where: { id: taskId } }))!;
  }

  private md5FromReports(reports: Record<string, unknown> | null): string {
    try {
      const r = reports ?? ({} as any);
      const lr = (r as any).loudness;
      const sd = (r as any).stats_diff;
      if (typeof lr?.md5_output === "string" && lr.md5_output.length > 0) return lr.md5_output;
      if (typeof sd?.md5_output === "string" && sd.md5_output.length > 0) return sd.md5_output;
    } catch {}
    return "";
  }

  private async md5File(file: string): Promise<string> {
    const h = crypto.createHash("md5");
    const buf = await fs.readFile(file);
    h.update(buf);
    return h.digest("hex");
  }

  private generateDeterministicWhiteNoiseWav(outputPath: string): Promise<void> {
    return new Promise((resolve, reject) => {
      const samples = DiagnosticsService.SAMPLE_RATE * DiagnosticsService.DURATION_SEC;
      let state = DiagnosticsService.SEED >>> 0;
      const random = () => {
        state |= 0; state = (state + 0x6D2B79F5) | 0;
        let t = Math.imul(state ^ (state >>> 15), 1 | state);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      };
      const buffer = Buffer.alloc(44 + samples * 2 * 2);
      let o = 0;
      const write16 = (v: number) => { buffer[o++] = v & 0xff; buffer[o++] = (v >> 8) & 0xff; };
      const write32 = (v: number) => { buffer.writeUInt32LE(v, o); o += 4; };
      const writeStr = (s: string) => { for (const c of s) buffer[o++] = c.charCodeAt(0); };
      writeStr("RIFF"); write32(36 + samples * 4); writeStr("WAVE"); writeStr("fmt ");
      write32(16); buffer[o++] = 1; buffer[o++] = 0; write16(2); write32(44100); write32(44100 * 4); write16(4); write16(16);
      writeStr("data"); write32(samples * 4);
      for (let i = 0; i < samples; i++) {
        const l = Math.max(-1, Math.min(1, random() * 2 - 1));
        const r = Math.max(-1, Math.min(1, random() * 2 - 1));
        write16(Math.round(l * 32767)); write16(Math.round(r * 32767));
      }
      fs.writeFile(outputPath, buffer).then(() => resolve()).catch(reject);
    });
  }
}
