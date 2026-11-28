import { Processor } from "@nestjs/bullmq";
import { Logger } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { Job } from "bullmq";
import { Repository } from "typeorm";
import * as fs from "fs";
import * as fsPromises from "fs/promises";
import * as path from "path";
import * as crypto from "crypto";
import { TaskEntity, IrAssetEntity } from "../../../database/entities/all-entities";
import { BaseDspProcessor, DspStep, ProcessingContext, sanitizeFilename } from "../../queue/base-dsp.processor";
import { TaskProgressGateway } from "../../realtime/task-progress.gateway";
import { SettingsService } from "../../settings/settings.service";
import type { AeroTonePayload } from "@airtone/shared";
import ffmpegMaker = require("fluent-ffmpeg");
import type { FfmpegCommand } from "fluent-ffmpeg";
import { readWav, writeWav } from "../../../dsp/wav";
import { compute } from "../../../workers/compute-client";
import { readFloat32Raw } from "../../../workers/raw-f32";

const STEPS: DspStep[] = [
  { key: "filter",  label: "HP/LP 高低通滤波", progressStart: 0,  progressEnd: 15 },
  { key: "dist",    label: "aeval 谐波失真（磁带/胆管/二极管）", progressStart: 15, progressEnd: 35 },
  { key: "chorus",  label: "aecho Chorus / Flanger LFO", progressStart: 35, progressEnd: 50 },
  { key: "ir",      label: "aconvolve IR 脉冲混合", progressStart: 50, progressEnd: 70 },
  { key: "noise",   label: "环境噪声注入（磁带嘶声/乙烯基噼啪）", progressStart: 70, progressEnd: 85 },
  { key: "final",   label: "alimiter 峰值限制 + 元数据擦除", progressStart: 85, progressEnd: 100 },
];

interface AeroToneContext extends ProcessingContext<AeroTonePayload> {
  _ffmpeg?: string;
  _ffprobe?: string;
  _tmpDir?: string;
  _filtered?: string;
  _distorted?: string;
  _chorus?: string;
  _ir?: string;
  _noisy?: string;
  _irAsset?: { id: number; name: string | null; path: string } | null;
  _inputProbe?: any;
}

@Processor("aerotone", {
  concurrency: Number(process.env.FFMPEG_CONCURRENCY ?? 2),
})
export class AeroToneProcessor extends BaseDspProcessor<AeroTonePayload> {
  protected readonly logger = new Logger(AeroToneProcessor.name);
  protected readonly steps = STEPS;

  constructor(
    @InjectRepository(TaskEntity) tasksRepo: Repository<TaskEntity>,
    gateway: TaskProgressGateway,
    private readonly settings: SettingsService,
    @InjectRepository(IrAssetEntity) private readonly irRepo: Repository<IrAssetEntity>,
  ) {
    super(tasksRepo, gateway);
  }

  async process(job: Job) {
    return super.runJob(job, async (ctxRaw) => {
      const ctx = ctxRaw as AeroToneContext;
      const eff = await this.settings.getEffective();
      ctx._ffmpeg = eff.ffmpeg_path;
      ctx._ffprobe = eff.ffprobe_path;
      ctx._tmpDir = path.join(ctx.outputDir!, "tmp");
      await fsPromises.mkdir(ctx._tmpDir!, { recursive: true });

      // 读输入（非 WAV 先用 ffmpeg 转码为 WAV）
      const prepared = await this.prepareInput(ctx);
      const inputWav = readWav(fs.readFileSync(prepared));
      ctx._inputProbe = { format: { duration: inputWav.durationSec } };

      // load IR if requested（只解析路径与元信息，采样读取放到计算子进程）
      let irPath: string | undefined;
      if (ctx.payload.ir_asset_id) {
        const ir = await this.irRepo.findOneBy({ id: ctx.payload.ir_asset_id });
        if (ir && ir.file_path_abs && fs.existsSync(ir.file_path_abs)) {
          irPath = ir.file_path_abs;
          ctx._irAsset = { id: ir.id, name: ir.name ?? null, path: ir.file_path_abs };
        } else {
          ctx._irAsset = null;
        }
      } else {
        ctx._irAsset = null;
      }

      // 纯 TS AeroTone 链在独立计算子进程执行，主进程只负责进度/落库/WS。
      this.pushProgress(ctx.taskId, 0, 0, STEPS[0]);
      const t0 = Date.now();
      const res = await compute.run<{ rawPath: string }>("aerotone", {
        inputPath: prepared,
        payload: ctx.payload,
        irPath,
        outRawPath: path.join(ctx._tmpDir!, "aerotone.f32le"),
      }, (pct, stage) => this.pushChainProgress(ctx.taskId, pct, stage));
      const processed = readFloat32Raw(res.rawPath);

      const { outputs, absPaths } = await this.stepFinal(ctx, 5, processed, inputWav.sampleRate, inputWav.numChannels);
      const stats = this.statsDiffTs(inputWav.samples, processed, ctx, t0, absPaths);
      return { outputs, reports: { stats_diff: stats }, durationSec: inputWav.durationSec || null };
    });
  }

  /** 把计算进程的 6 级 DSP 阶段进度映射到 UI 的步骤区间 */
  private pushChainProgress(taskId: string, pct: number, stage?: string) {
    const map: Record<string, { start: number; end: number }> = {
      filter: { start: 0,  end: 15 },
      dist:   { start: 15, end: 35 },
      chorus: { start: 35, end: 50 },
      ir:     { start: 50, end: 70 },
      noise:  { start: 70, end: 85 },
      final:  { start: 85, end: 100 },
    };
    const m = stage ? map[stage] : undefined;
    if (!m) return;
    const inStage = Math.max(0, Math.min(100, pct)) / 100;
    this.pushTotalProgress(taskId, m.start + inStage * (m.end - m.start), stage!);
  }

  // 统一输入采样率到 44.1kHz（pcm_s16le），供 readWav 读取；非 WAV 一并转码
  private async prepareInput(ctx: AeroToneContext): Promise<string> {
    try {
      const w = readWav(fs.readFileSync(ctx.input));
      if (w.sampleRate === 44100) return ctx.input;
    } catch { /* 非 WAV，走转码 */ }
    const outPath = path.join(ctx._tmpDir!, "prepared.wav");
    await this.runFfmpeg(ctx, 0, ctx.input, outPath,
      (c) => c.audioCodec("pcm_s16le").audioFrequency(44100).outputOptions(["-map", "0:a"]),
      "prepare WAV fail", { silent: true });
    return outPath;
  }

  // ============ step impl（已由 applyAeroToneChain 纯 TS 链替代） ============

  private async stepFinal(ctx: AeroToneContext, idx: number, processed: Float32Array, sampleRate: number, numChannels: number): Promise<{ outputs: Record<string, string>; absPaths: Record<string, string> }> {
    const formats: string[] = ctx.outputFormats && ctx.outputFormats.length ? (ctx.outputFormats as string[]) : ["wav_16_44k"];
    const outputs: Record<string, string> = {};
    const absPaths: Record<string, string> = {};
    const exportRoot = (await this.settings.getEffective()).default_export_dir;
    const ws = process.env.AIRTONE_WORKSPACE_ROOT?.trim() ? path.resolve(process.env.AIRTONE_WORKSPACE_ROOT.trim()) : process.cwd();
    const exportRootAbs = exportRoot.startsWith("{")
      ? path.join(ws, "workspace", "exports")
      : exportRoot;
    for (let i = 0; i < formats.length; i++) {
      const fmt = formats[i]!;
      const ext = this.extOfFmt(fmt);
      const outPath = path.join(ctx.outputDir!, `${sanitizeFilename(ctx.title ?? "aerotone")}_aerotone.${ext}`);
      const sPct = i / formats.length;
      this.pushProgress(ctx.taskId, idx, Math.round(sPct * 100), STEPS[idx]);
      if (ext === "wav") {
        // 纯 TS 写 WAV（alimiter 已在链内完成）
        const bits = fmt.includes("24") ? 24 : 16;
        fs.writeFileSync(outPath, writeWav(processed, sampleRate, numChannels, bits));
      } else {
        // mp3/flac：纯 TS 生成 WAV 后用 ffmpeg 转码（编码不属于 DSP）
        const tmpWav = path.join(ctx._tmpDir!, "final-pcm.wav");
        fs.writeFileSync(tmpWav, writeWav(processed, sampleRate, numChannels, 16));
        let codec = "pcm_s16le";
        const extra: string[] = [];
        if (fmt.startsWith("mp3")) { codec = "libmp3lame"; extra.push("-q:a 2"); }
        else if (fmt.startsWith("flac")) { codec = "flac"; }
        await this.runFfmpeg(ctx, idx, tmpWav, outPath,
          (c) => c.audioCodec(codec).outputOptions(["-map 0:a", "-map_metadata -1", ...extra]),
          `final ${fmt} fail`, { silent: true });
      }
      const rel = path.relative(exportRootAbs, outPath).split(path.sep).join("/");
      outputs[fmt] = `/static/${rel}`;
      absPaths[fmt] = outPath;
      this.pushProgress(ctx.taskId, idx, Math.round(((i + 1) / formats.length) * 100), STEPS[idx]);
    }
    return { outputs, absPaths };
  }

  private statsDiffTs(inputSamples: Float32Array, outputSamples: Float32Array, ctx: AeroToneContext, t0: number, absPaths: Record<string, string>) {
    const calc = (samples: Float32Array) => {
      let sumSq = 0;
      let peak = 0;
      for (let i = 0; i < samples.length; i++) {
        const v = samples[i]!;
        sumSq += v * v;
        if (Math.abs(v) > peak) peak = Math.abs(v);
      }
      const rms = Math.sqrt(sumSq / Math.max(1, samples.length));
      const rmsDb = 20 * Math.log10(rms + 1e-9);
      const crestDb = 20 * Math.log10((peak + 1e-9) / (rms + 1e-9));
      return { rmsDb, crestDb, lufs: rmsDb };
    };
    const inStats = calc(inputSamples);
    const outStats = calc(outputSamples);
    const firstAbs = Object.values(absPaths)[0];
    let md5_output = "";
    if (firstAbs && fs.existsSync(firstAbs)) {
      md5_output = crypto.createHash("md5").update(fs.readFileSync(firstAbs)).digest("hex");
    }
    return {
      input_lufs: inStats.lufs,
      output_lufs: outStats.lufs,
      input_rms_db: inStats.rmsDb,
      output_rms_db: outStats.rmsDb,
      input_crest_db: inStats.crestDb,
      output_crest_db: outStats.crestDb,
      ir_used_id: ctx._irAsset?.id ?? null,
      ir_used_name: ctx._irAsset?.name ?? null,
      processing_wall_ms: Math.max(1, Math.round(Date.now() - t0)),
      engine: "native" as const,
      md5_output,
    };
  }

  // ============ utility ============

  private makeCmd(ctx: AeroToneContext, input: string): FfmpegCommand {
    const cmd = ffmpegMaker(input) as FfmpegCommand;
    (cmd as any).setFfmpegPath?.(ctx._ffmpeg!);
    (cmd as any).setFfprobePath?.(ctx._ffprobe!);
    return cmd;
  }

  private runFfmpeg(ctx: AeroToneContext, idx: number, input: string, outPath: string, setup: (c: FfmpegCommand) => FfmpegCommand, errLabel: string, opts: { innerRange?: [number, number]; silent?: boolean } = {}): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      const start = Date.now();
      const [innerS = 0, innerE = 100] = opts.innerRange ?? [0, 100];
      let stderrTail = "";
      let cmd: FfmpegCommand;
      let progressTimer: NodeJS.Timeout | null = null;
      const clearTimer = () => { if (progressTimer !== null) { clearInterval(progressTimer); progressTimer = null; } };
      try { cmd = setup(this.makeCmd(ctx, input).on("stderr", (l: string) => { stderrTail = (stderrTail + l).slice(-2500); })); }
      catch (e) { return reject(new Error(`${errLabel} setup: ${e instanceof Error ? e.message : String(e)}`)); }
      cmd
        .on("start", () => {
          progressTimer = setInterval(() => {
            const p = innerS + Math.min(1, (Date.now() - start) / 8000) * (innerE - innerS);
            this.pushProgress(ctx.taskId, idx, p, STEPS[idx]);
          }, 250);
        })
        .on("error", (e: any) => {
          clearTimer();
          reject(new Error(`${errLabel}: ${e?.message ?? String(e)}\n---- stderr tail ----\n${stderrTail}`));
        })
        .on("end", () => {
          clearTimer();
          if (!fs.existsSync(outPath) || fs.statSync(outPath).size < 44) {
            reject(new Error(`${errLabel}: output ${outPath} missing or too small`));
            return;
          }
          this.pushProgress(ctx.taskId, idx, innerE, STEPS[idx]);
          resolve();
        })
        .save(outPath);
    });
  }

  private extOfFmt(fmt: string) {
    if (fmt.startsWith("mp3")) return "mp3";
    if (fmt.startsWith("flac")) return "flac";
    return "wav";
  }
}
