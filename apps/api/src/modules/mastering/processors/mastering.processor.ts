import { Processor } from "@nestjs/bullmq";
import { Logger } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { Job } from "bullmq";
import { Repository } from "typeorm";
import * as fs from "fs/promises";
import * as fsSync from "fs";
import * as path from "path";
import * as crypto from "crypto";
import { TaskEntity } from "../../../database/entities/all-entities";
import { BaseDspProcessor, DspStep, ProcessingContext, sanitizeFilename } from "../../queue/base-dsp.processor";
import { TaskProgressGateway } from "../../realtime/task-progress.gateway";
import { SettingsService } from "../../settings/settings.service";
import { MASTERING_PLAYBACK_PROFILES, UNIVERSAL_MASTER_SPEC, type SmartMasteringPayload } from "@airtone/shared";
import ffmpegMaker = require("fluent-ffmpeg");
import type { FfmpegCommand } from "fluent-ffmpeg";
import { readWav, writeWav } from "../../../dsp/wav";
import { compute } from "../../../workers/compute-client";
import { readFloat32Raw } from "../../../workers/raw-f32";

const STEPS: DspStep[] = [
  { key: "analyze",        label: "分析输入响度", progressStart: 0,  progressEnd: 10 },
  { key: "resample",       label: "统一采样率 44.1k", progressStart: 10, progressEnd: 20 },
  { key: "eq_compressor",  label: "EQ + 压缩器链", progressStart: 20, progressEnd: 45 },
  { key: "loudnorm",       label: "Loudnorm 双 Pass 响度归一化", progressStart: 45, progressEnd: 75 },
  { key: "export",         label: "导出 MP3/WAV/FLAC/AAC", progressStart: 75, progressEnd: 90 },
  { key: "sheet_music",    label: "可选：曲谱转谱", progressStart: 90, progressEnd: 98 },
  { key: "report",         label: "响度报告 + 入库", progressStart: 98, progressEnd: 100 },
];

interface MasteringContext extends ProcessingContext<SmartMasteringPayload> {
  _ffmpeg?: string;
  _ffprobe?: string;
  _probe?: any;
  _resampled?: string;
  _compressed?: string;
  _loudnormed?: string;
  _tmpDir?: string;
}

@Processor("mastering", {
  concurrency: Number(process.env.FFMPEG_CONCURRENCY ?? 2),
})
export class MasteringProcessor extends BaseDspProcessor<SmartMasteringPayload> {
  protected readonly logger = new Logger(MasteringProcessor.name);
  protected readonly steps = STEPS;

  constructor(
    @InjectRepository(TaskEntity) tasksRepo: Repository<TaskEntity>,
    gateway: TaskProgressGateway,
    private readonly settings: SettingsService,
  ) {
    super(tasksRepo, gateway);
  }

  async process(job: Job) {
    return super.runJob(job, async (ctxRaw) => {
      const ctx = ctxRaw as MasteringContext;
      const eff = await this.settings.getEffective();
      ctx._ffmpeg = eff.ffmpeg_path;
      ctx._ffprobe = eff.ffprobe_path;
      ctx._tmpDir = path.join(ctx.outputDir!, "tmp");
      await fs.mkdir(ctx._tmpDir!, { recursive: true });

      // 读输入（非 WAV 先用 ffmpeg 转码为 WAV）
      const prepared = await this.prepareInput(ctx);
      const inputWav = readWav(fsSync.readFileSync(prepared));
      ctx._probe = { format: { duration: inputWav.durationSec } };
      this.pushProgress(ctx.taskId, 0, 100, STEPS[0]);
      this.pushProgress(ctx.taskId, 1, 100, STEPS[1]);

      // 纯 TS Mastering 链在独立计算子进程执行：主进程事件循环保持空闲，
      // 进度经 IPC 回传后由主进程落库 + WS 推送。
      this.pushProgress(ctx.taskId, 2, 0, STEPS[2]);
      const t0 = Date.now();
      const res = await compute.run<{
        rawPath: string; integratedLufs: number; lraLu: number; truePeakDb: number;
      }>("mastering", {
        inputPath: prepared,
        payload: ctx.payload,
        outRawPath: path.join(ctx._tmpDir!, "mastered.f32le"),
      }, (pct, stage) => this.pushChainProgress(ctx.taskId, pct, stage));
      const processed = readFloat32Raw(res.rawPath);

      const { outputs, absPaths } = await this.stepExportTs(ctx, processed, inputWav.sampleRate, inputWav.numChannels);
      if (ctx.payload.enable_sheet_music) await this.stepSheetMusic(ctx, 5);
      return this.buildReportTs(inputWav, processed, outputs, absPaths, res.integratedLufs, res.lraLu, res.truePeakDb, ctx, t0);
    });
  }

  /** 把计算进程的链路阶段进度映射到 UI 的步骤区间 */
  private pushChainProgress(taskId: string, pct: number, stage?: string) {
    const map: Record<string, { key: string; start: number; end: number }> = {
      eq:         { key: "eq_compressor", start: 20, end: 30 },
      deesser:    { key: "eq_compressor", start: 30, end: 36 },
      compressor: { key: "eq_compressor", start: 36, end: 45 },
      loudnorm:   { key: "loudnorm",      start: 45, end: 72 },
      limiter:    { key: "loudnorm",      start: 72, end: 75 },
    };
    const m = stage ? map[stage] : undefined;
    if (!m) return;
    const inStage = Math.max(0, Math.min(100, pct)) / 100;
    this.pushTotalProgress(taskId, m.start + inStage * (m.end - m.start), m.key);
  }

  // 统一输入采样率到 44.1kHz（pcm_s16le），供 readWav 读取；非 WAV 一并转码
  private async prepareInput(ctx: MasteringContext): Promise<string> {
    try {
      const w = readWav(fsSync.readFileSync(ctx.input));
      if (w.sampleRate === 44100) return ctx.input;
    } catch { /* 非 WAV，走转码 */ }
    const outPath = path.join(ctx._tmpDir!, "prepared.wav");
    await this.runFfmpeg(ctx, 0, ctx.input, outPath,
      (c) => c.audioCodec("pcm_s24le").audioFrequency(44100).outputOptions(["-map", "0:a"]),
      "prepare WAV fail", { silent: true });
    return outPath;
  }

  // ============ Step helpers（已由 applyMasteringChain 纯 TS 链替代） ============

  private async stepSheetMusic(ctx: MasteringContext, idx: number) {
    // 占位：P2 集成 basic-pitch / m2cgen
    this.pushProgress(ctx.taskId, idx, 0, STEPS[idx]);
    await new Promise(r => setTimeout(r, 120));
    this.pushProgress(ctx.taskId, idx, 100, STEPS[idx]);
  }

  private async stepExportTs(ctx: MasteringContext, processed: Float32Array, sampleRate: number, numChannels: number): Promise<{ outputs: Record<string, string>; absPaths: Record<string, string> }> {
    const formats = ctx.outputFormats && ctx.outputFormats.length ? (ctx.outputFormats as string[]) : ["wav_16_44k"];
    const outputs: Record<string, string> = {};
    const absPaths: Record<string, string> = {};
    const exportRoot = (await this.settings.getEffective()).default_export_dir;
    const ws = process.env.AIRTONE_WORKSPACE_ROOT?.trim() ? path.resolve(process.env.AIRTONE_WORKSPACE_ROOT.trim()) : process.cwd();
    const exportRootAbs = exportRoot.startsWith("{")
      ? path.join(ws, "workspace", "exports")
      : exportRoot;
    for (const fmt of formats) {
      const ext = this.extOfFmt(fmt);
      const outPath = path.join(ctx.outputDir!, `${sanitizeFilename(ctx.title ?? "mastering")}_mastering.${ext}`);
      if (ext === "wav") {
        const bits = fmt.includes("24") ? 24 : 16;
        // 16-bit 交付件做 TPDF 抖动；24-bit 不需要
        fsSync.writeFileSync(outPath, writeWav(processed, sampleRate, numChannels, bits, { dither: bits === 16 }));
      } else {
        // 中间 PCM 用 24-bit，避免有损编码前先降位深
        const tmpWav = path.join(ctx._tmpDir!, "final-pcm.wav");
        fsSync.writeFileSync(tmpWav, writeWav(processed, sampleRate, numChannels, 24));
        const acodec = this.codecOfFmt(fmt);
        const extra = acodec === "libmp3lame"
          ? (fmt === "mp3_V0" ? ["-q:a", "0"] : ["-b:a", "320k"])
          : acodec === "aac" ? ["-b:a", "256k"] : [];
        await this.runFfmpeg(ctx, 4, tmpWav, outPath,
          (cmd) => cmd.audioCodec(acodec).audioFrequency(44100).audioChannels(2).outputOptions(["-map 0:a", "-map_metadata -1", ...extra]),
          `export ${fmt} fail`, { silent: true });
      }
      const rel = path.relative(exportRootAbs, outPath).split(path.sep).join("/");
      outputs[fmt] = `/static/${rel}`;
      absPaths[fmt] = outPath;
    }
    return { outputs, absPaths };
  }

  private buildReportTs(inputWav: { durationSec: number }, processed: Float32Array, outputs: Record<string, string>, absPaths: Record<string, string>, integratedLufs: number, lraLu: number, truePeakDb: number, ctx: MasteringContext, t0: number): { outputs: Record<string, string>; reports: Record<string, unknown>; durationSec: number | null } {
    const durationSec = inputWav.durationSec || null;
    const firstAbs = Object.values(absPaths)[0];
    let md5_output = "";
    if (firstAbs && fsSync.existsSync(firstAbs)) {
      md5_output = crypto.createHash("md5").update(fsSync.readFileSync(firstAbs)).digest("hex");
    }
    // 单版交付：报告不再伪装成“分别通过了各平台”，而是给出该文件在各平台的实际处理结果。
    // 硬性判定：真峰值不高于平台硬门槛（-1 dBTP，且本文件按 -2.0 dBTP 交付留足转码余量），
    // 集成响度落在通用规格容差内；平台归一增益只可能为负（衰减），衰减后的有效真峰值同样校验。
    const spec = UNIVERSAL_MASTER_SPEC;
    const loudnessOk = Math.abs(integratedLufs - spec.target_lufs) <= spec.lufs_tolerance;
    const per_platform = MASTERING_PLAYBACK_PROFILES.map((prof) => {
      const gainApplied = prof.normalization_lufs - integratedLufs;
      // 平台可能衰减也可能提升；提升后的有效真峰值同样要守住 -1 dBTP
      const effectiveTp = truePeakDb + gainApplied;
      return {
        platform: prof.key,
        platform_name: prof.name,
        normalization_lufs: prof.normalization_lufs,
        gain_applied_db: Math.round(gainApplied * 10) / 10,
        codec: prof.codec,
        integrated_lufs: Math.round(integratedLufs * 10) / 10,
        lra: Math.round(lraLu * 10) / 10,
        true_peak_db: Math.round(truePeakDb * 100) / 100,
        passed: loudnessOk && effectiveTp <= spec.true_peak_limit_db,
      };
    });
    const universalCompliant = per_platform.every((p) => p.passed);
    const loudness = {
      input_duration_sec: durationSec ?? 0,
      output_duration_sec: durationSec ?? 0,
      integrated_lufs: integratedLufs,
      lra_lu: lraLu,
      true_peak_db: truePeakDb,
      per_platform,
      universal_compliant: universalCompliant,
      processing_wall_ms: Math.max(1, Math.round(Date.now() - t0)),
      engine: "native",
      md5_output,
      probes_note: "native",
    };
    return { outputs, reports: { loudness }, durationSec };
  }

  // ============ utility ============

  private makeCmd(ctx: MasteringContext, input: string): FfmpegCommand {
    const cmd = ffmpegMaker(input) as FfmpegCommand;
    (cmd as any).setFfmpegPath?.(ctx._ffmpeg!);
    (cmd as any).setFfprobePath?.(ctx._ffprobe!);
    return cmd;
  }

  private runFfmpeg(ctx: MasteringContext, idx: number, input: string, outPath: string, setup: (cmd: FfmpegCommand) => FfmpegCommand, errLabel: string, opts: { innerRange?: [number, number]; silent?: boolean } = {}): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      const start = Date.now();
      const [innerStart = 0, innerEnd = 100] = opts.innerRange ?? [0, 100];
      let stderrBuf = "";
      let cmd: FfmpegCommand;
      let progressTimer: NodeJS.Timeout | null = null;
      const clearTimer = () => { if (progressTimer !== null) { clearInterval(progressTimer); progressTimer = null; } };
      try {
        cmd = setup(this.makeCmd(ctx, input).on("stderr", (l: string) => { stderrBuf += l.slice(-2000); }));
      } catch (e) {
        return reject(new Error(`${errLabel} setup: ${e instanceof Error ? e.message : String(e)}`));
      }
      cmd
        .on("start", () => {
          progressTimer = setInterval(() => {
            const pct = Math.min(100, Math.max(0, innerStart + ((innerEnd - innerStart) * Math.min(1, (Date.now() - start) / 6000))));
            this.pushProgress(ctx.taskId, idx, pct, STEPS[idx]);
          }, 250);
        })
        .on("error", (e: any) => {
          clearTimer();
          const msg = `${errLabel}: ${e?.message ?? String(e)}\n---- stderr tail ----\n${stderrBuf}`;
          reject(new Error(msg));
        })
        .on("end", () => {
          clearTimer();
          if (!fsSync.existsSync(outPath) || fsSync.statSync(outPath).size < 44) {
            reject(new Error(`${errLabel}: output ${outPath} missing or too small`));
            return;
          }
          this.pushProgress(ctx.taskId, idx, innerEnd, STEPS[idx]);
          resolve();
        })
        .save(outPath);
    });
  }

  private extOfFmt(fmt: string): string {
    if (fmt.startsWith("wav")) return "wav";
    if (fmt.startsWith("mp3")) return "mp3";
    if (fmt.startsWith("flac")) return "flac";
    if (fmt.startsWith("aac")) return "aac";
    return "bin";
  }
  private codecOfFmt(fmt: string): string {
    if (fmt.startsWith("mp3")) return "libmp3lame";
    if (fmt.startsWith("flac")) return "flac";
    if (fmt.startsWith("aac")) return "aac";
    return "pcm_s16le";
  }
}
