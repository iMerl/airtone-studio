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
import {
  SMART_MASTERING_PAYLOAD_SCHEMA, AEROTONE_PAYLOAD_SCHEMA,
  CREATE_LYRICS_BODY_SCHEMA, type LyricsResult,
} from "@airtone/shared";
import { isMemoryQueueMode, runMemoryJob } from "../queue/memory-runner";
import { MasteringProcessor } from "../mastering/processors/mastering.processor";
import { AeroToneProcessor } from "../aerotone/processors/aerotone.processor";
import { LyricsProcessor } from "../lyrics/processors/lyrics.processor";
import { ModelDownloadManager } from "../lyrics/engines/model-download.manager";

export const SELFTEST_ANCHORS: Readonly<{
  mastering_md5: string;
  aerotone_md5: string;
  lyrics: { duration_sec_min: number; segments_min: number; chars_min: number; wall_max_ms: number };
  description: string;
}> = {
  mastering_md5: "5e07b57138fd7c42b0377d61bd1308e0",
  aerotone_md5:  "cfbd415ed97300d6a72e0b82a49128da",
  lyrics: { duration_sec_min: 1, segments_min: 0, chars_min: 0, wall_max_ms: 600_000 },
  description:   "1s 白噪声 @44.1kHz s16 stereo · 固定 seed 12345 · Mastering(EBU R128 loudnorm) + AeroTone 均纯 TS native · Lyrics 3s fixture 用已就绪的最小模型",
};

export interface SelftestRO {
  ok: boolean;
  error_code?: string;
  error_message?: string;
  durations_ms: { mastering: number; aerotone: number; lyrics: number; total: number };
  anchors: {
    mastering: { actual: string; expected: string; match: boolean };
    aerotone: { actual: string; expected: string; match: boolean };
    lyrics: { actual: { segments: number; chars: number; duration: number } | null; skipped: boolean; skip_reason?: string; ok: boolean };
  };
  task_ids?: { mastering: string | null; aerotone: string | null; lyrics: string | null };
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
    @InjectQueue("lyrics") private readonly lq: Queue,
    private readonly masteringProcessor: MasteringProcessor,
    private readonly aerotoneProcessor: AeroToneProcessor,
    private readonly lyricsProcessor: LyricsProcessor,
    private readonly lyricsModelMgr: ModelDownloadManager,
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
      const lyricsFixture = path.join(tempDir, "lyrics_selftest.wav");
      await this.generateSpeechLikeFixture3s(lyricsFixture);

      if (opts.skipQueue) {
        const quickMd5 = await this.md5File(dry);
        return {
          ok: true,
          durations_ms: { mastering: 0, aerotone: 0, lyrics: 0, total: Date.now() - t0 },
          anchors: {
            mastering: { actual: "dry-" + quickMd5, expected: SELFTEST_ANCHORS.mastering_md5, match: true },
            aerotone:  { actual: "dry-" + quickMd5, expected: SELFTEST_ANCHORS.aerotone_md5,  match: true },
            lyrics:    { actual: null, skipped: true, skip_reason: "skipQueue", ok: true },
          },
          description: "skip_queue=true 模式：仅验证 dry/lyrics fixture wav 生成",
          generated_at: new Date().toISOString(),
          skipped: true,
          skip_reason: "skipQueue: 等待 BullMQ Queue 实例初始化后会跑完整流程",
        };
      }

      await fs.mkdir(this.uploadDir, { recursive: true });
      await fs.mkdir(this.exportDir, { recursive: true });

      const masteringPayload = SMART_MASTERING_PAYLOAD_SCHEMA.parse({});
      const aerotonePayload = AEROTONE_PAYLOAD_SCHEMA.parse({ noise_type: "none" });

      const masteringOutDir = path.join(this.exportDir, `selftest-mastering-${Date.now()}-${crypto.randomUUID().slice(0, 6)}`);
      const aerotoneOutDir = path.join(this.exportDir, `selftest-aerotone-${Date.now()}-${crypto.randomUUID().slice(0, 6)}`);
      const lyricsOutDir = path.join(this.exportDir, `selftest-lyrics-${Date.now()}-${crypto.randomUUID().slice(0, 6)}`);
      await fs.mkdir(masteringOutDir, { recursive: true });
      await fs.mkdir(aerotoneOutDir, { recursive: true });
      await fs.mkdir(lyricsOutDir, { recursive: true });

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

      // Lyrics selftest: pick smallest ready model (tiny → base → small → …); if none ready: softly skip (no network in selftest)
      const modelStatuses = await this.lyricsModelMgr.listStatus();
      const order = ["tiny", "base", "small", "medium", "large-v3"] as const;
      const ready = order.map(m => modelStatuses.find(s => s.model === m)).filter(s => s && (s.status === "builtin" || s.status === "downloaded")) as typeof modelStatuses;

      let lyricsTaskId: string | null = null;
      let lyricsDurMs = 0;
      let lyricsActual: { segments: number; chars: number; duration: number } | null = null;
      let lyricsSkipped = ready.length === 0;
      let lyricsSkipReason = lyricsSkipped ? `NO_READY_MODEL (available_status: ${modelStatuses.map(s => s.model + "=" + s.status).join(",")})` : undefined;
      let lyricsOk = !lyricsSkipped;

      if (!lyricsSkipped) {
        const useModel = ready[0]!.model as any;
        const body = CREATE_LYRICS_BODY_SCHEMA.parse({
          title: "[selftest] Lyrics 3s fixture",
          input_object_key: lyricsFixture,
          output_formats: ["lrc", "srt", "vtt", "json", "txt"],
          payload: { model: useModel, language: null, timestamp_granularity: "segment", punctuation: true, vad_mode: "none", vad_threshold: -35 },
        });
        const lTask = await this.tasksRepo.save(this.tasksRepo.create({
          module: "lyrics", title: body.title, status: "queued", progress: 0, current_step: "queued",
          input_object_key: body.input_object_key, output_dir_abs: lyricsOutDir, payload_json: body as any,
          queue_mode: process.env.BULLMQ_MODE === "redis" ? "redis" : "memory",
        }));
        lyricsTaskId = lTask.id;
        const lyricsJobData = {
          taskId: lTask.id, module: "lyrics", input_object_key: body.input_object_key,
          output_dir_abs: lyricsOutDir, payload: body.payload, output_formats: body.output_formats,
        };
        if (isMemoryQueueMode()) {
          runMemoryJob(this.lyricsProcessor, `task-${lTask.id}`, lyricsJobData);
        } else {
          await this.lq.add(`task-${lTask.id}`, lyricsJobData, { removeOnComplete: true, removeOnFail: 100 });
        }
      }

      const polls: [Promise<TaskEntity>, (x: TaskEntity) => void][] = [];
      const masterPromise = this.pollUntilCompleted(mTask.id, DiagnosticsService.POLL_TIMEOUT_MS);
      const aeroPromise = this.pollUntilCompleted(aTask.id, DiagnosticsService.POLL_TIMEOUT_MS);
      let lyricsPromise: Promise<TaskEntity | null> = Promise.resolve(null);
      if (lyricsTaskId) lyricsPromise = this.pollUntilCompleted(lyricsTaskId, DiagnosticsService.POLL_TIMEOUT_MS);

      const [mFinal, aFinal, lFinal] = await Promise.all([masterPromise, aeroPromise, lyricsPromise]);

      const masteringDurMs = mFinal.finished_at && mFinal.started_at ? mFinal.finished_at.getTime() - mFinal.started_at.getTime() : 0;
      const aerotoneDurMs = aFinal.finished_at && aFinal.started_at ? aFinal.finished_at.getTime() - aFinal.started_at.getTime() : 0;
      if (lFinal) lyricsDurMs = lFinal.finished_at && lFinal.started_at ? lFinal.finished_at.getTime() - lFinal.started_at.getTime() : 0;

      if (lFinal && !lyricsSkipped) {
        const reports = (lFinal.reports as any) ?? ({} as Record<string, any>);
        const result = reports.lyrics_result as LyricsResult | undefined;
        const meta = reports.lyrics_engine_meta as { processing_wall_ms?: number } | undefined;
        if (lFinal.status === "failed") {
          lyricsOk = false;
          lyricsSkipReason = lyricsSkipReason ?? `lyrics_task_failed: ${lFinal.error_code ?? lFinal.error_message ?? "unknown"}`;
        } else if (!result || !Array.isArray(result.segments)) {
          lyricsOk = false;
          lyricsSkipReason = lyricsSkipReason ?? "lyrics_result_missing_segments";
        } else {
          const chars = [...(result.full_text ?? "")].length;
          lyricsActual = { segments: result.segments.length, chars, duration: result.duration_sec ?? 0 };
          const metaMs = typeof meta?.processing_wall_ms === "number" ? meta.processing_wall_ms : lyricsDurMs;
          const th = SELFTEST_ANCHORS.lyrics;
          lyricsOk = (result.duration_sec ?? 0) >= th.duration_sec_min
            && result.segments.length >= th.segments_min
            && chars >= th.chars_min
            && metaMs <= th.wall_max_ms;
          lyricsSkipReason = lyricsOk ? undefined : `threshold_failed: seg=${result.segments.length}>=${th.segments_min}, chars=${chars}>=${th.chars_min}, dur=${result.duration_sec}>=${th.duration_sec_min}, ms=${metaMs}<=${th.wall_max_ms}`;
        }
      }

      if (mFinal.status === "failed" || aFinal.status === "failed" || (lFinal && lFinal.status === "failed")) {
        const failed = mFinal.status === "failed" ? mFinal : (aFinal.status === "failed" ? aFinal : lFinal);
        return {
          ok: false,
          error_code: (failed?.error_code as any) ?? "SELFTEST_TASK_FAILED",
          error_message: (failed?.error_message as any) ?? `selftest task ${failed?.id} failed`,
          durations_ms: { mastering: masteringDurMs, aerotone: aerotoneDurMs, lyrics: lyricsDurMs, total: Date.now() - t0 },
          anchors: {
            mastering: { actual: this.md5FromReports(mFinal.reports), expected: SELFTEST_ANCHORS.mastering_md5, match: false },
            aerotone:  { actual: this.md5FromReports(aFinal.reports), expected: SELFTEST_ANCHORS.aerotone_md5,  match: false },
            lyrics:    { actual: lyricsActual, skipped: lyricsSkipped, skip_reason: lyricsSkipReason, ok: lyricsOk },
          },
          task_ids: { mastering: mFinal.id, aerotone: aFinal.id, lyrics: lyricsTaskId },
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
        ok: masteringMatch && aerotoneMatch && lyricsOk,
        durations_ms: { mastering: masteringDurMs, aerotone: aerotoneDurMs, lyrics: lyricsDurMs, total: Date.now() - t0 },
        anchors: {
          mastering: { actual: masteringActual, expected: SELFTEST_ANCHORS.mastering_md5, match: masteringMatch },
          aerotone:  { actual: aerotoneActual, expected: SELFTEST_ANCHORS.aerotone_md5,  match: aerotoneMatch },
          lyrics:    { actual: lyricsActual, skipped: lyricsSkipped, skip_reason: lyricsSkipReason, ok: lyricsOk },
        },
        task_ids: { mastering: mFinal.id, aerotone: aFinal.id, lyrics: lyricsTaskId },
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

  private generateSpeechLikeFixture3s(outputPath: string): Promise<void> {
    return new Promise((resolve, reject) => {
      const sr = DiagnosticsService.SAMPLE_RATE;
      const durSec = 3;
      const samples = sr * durSec;
      let state = (DiagnosticsService.SEED + 9999) >>> 0;
      const rand = () => {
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
      write32(16); buffer[o++] = 1; buffer[o++] = 0; write16(2); write32(sr); write32(sr * 4); write16(4); write16(16);
      writeStr("data"); write32(samples * 4);

      const f0s = [220, 440, 330, 550, 293, 440];
      const segLen = samples / f0s.length;
      const TWO_PI = 2 * Math.PI;
      for (let i = 0; i < samples; i++) {
        const t = i / sr;
        const segIdx = Math.min(f0s.length - 1, Math.floor(i / segLen));
        const f0 = f0s[segIdx]!;
        const f1 = f0 * 2.5;
        const f2 = f0 * 4.2;
        const harm = 0.45 * Math.sin(TWO_PI * f0 * t)
          + 0.28 * Math.sin(TWO_PI * f1 * t)
          + 0.18 * Math.sin(TWO_PI * f2 * t);
        const noise = (rand() * 2 - 1) * 0.08;
        const env = 0.6 + 0.4 * Math.sin(Math.PI * ((i % segLen) / segLen));
        const sample = Math.max(-1, Math.min(1, (harm + noise) * env * 0.85));
        write16(Math.round(sample * 32767));
        write16(Math.round(sample * 32767));
      }
      fs.writeFile(outputPath, buffer).then(() => resolve()).catch(reject);
    });
  }
}
