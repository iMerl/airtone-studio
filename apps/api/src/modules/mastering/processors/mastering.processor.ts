import { Processor } from "@nestjs/bullmq";
import { Logger } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { Job } from "bullmq";
import { Repository } from "typeorm";
import * as fs from "fs/promises";
import * as fsSync from "fs";
import * as path from "path";
import * as crypto from "crypto";
import { execFile as execFileCb } from "node:child_process";
import { promisify } from "node:util";
const execFile = promisify(execFileCb);
import { TaskEntity } from "../../../database/entities/all-entities";
import { BaseDspProcessor, DspStep, ProcessingContext } from "../../queue/base-dsp.processor";
import { TaskProgressGateway } from "../../realtime/task-progress.gateway";
import { SettingsService } from "../../settings/settings.service";
import type { SmartMasteringPayload } from "@airtone/shared";
import ffmpegMaker = require("fluent-ffmpeg");
import type { FfmpegCommand } from "fluent-ffmpeg";

const STEPS: DspStep[] = [
  { key: "analyze",        label: "分析输入响度", progressStart: 0,  progressEnd: 10 },
  { key: "resample",       label: "统一采样率 44.1k", progressStart: 10, progressEnd: 20 },
  { key: "eq_compressor",  label: "EQ + 压缩器链", progressStart: 20, progressEnd: 45 },
  { key: "loudnorm",       label: "Loudnorm 双 Pass 响度归一化", progressStart: 45, progressEnd: 75 },
  { key: "export",         label: "导出 MP3/WAV/FLAC/AAC", progressStart: 75, progressEnd: 90 },
  { key: "sheet_music",    label: "可选：曲谱转谱", progressStart: 90, progressEnd: 98 },
  { key: "report",         label: "响度报告 + 入库", progressStart: 98, progressEnd: 100 },
];

interface LoudnormPass1 {
  input_i: string;
  input_tp: string;
  input_lra: string;
  input_thresh: string;
  target_offset: string;
}

interface LoudnormReport {
  integrated_lufs: number;
  lra_lu: number;
  true_peak_db: number;
}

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
      if (!ctx._ffmpeg) throw new Error("ffmpeg not found on this system (check Settings /api/settings)");
      if (!ctx._ffprobe) throw new Error("ffprobe not found on this system");
      ctx._tmpDir = path.join(ctx.outputDir!, "tmp");
      await fs.mkdir(ctx._tmpDir!, { recursive: true });

      await this.stepAnalyze(ctx, 0);
      await this.stepResample(ctx, 1);
      await this.stepEqCompressor(ctx, 2);
      const lnReport = await this.stepLoudnorm(ctx, 3);
      const outputs = await this.stepExport(ctx, 4);
      if (ctx.payload.enable_sheet_music) await this.stepSheetMusic(ctx, 5);
      return this.stepReport(ctx, outputs, lnReport, 6);
    });
  }

  // ============ Step helpers ============

  private progressFor(taskId: string, idx: number, innerT: number, maxT: number) {
    const pct = maxT <= 0 ? 100 : Math.max(0, Math.min(100, (innerT / maxT) * 100));
    this.pushProgress(taskId, idx, pct, STEPS[idx]);
  }

  private async stepAnalyze(ctx: MasteringContext, idx: number) {
    this.progressFor(ctx.taskId, idx, 1, 4);
    try {
      const { stdout } = await execFile(ctx._ffprobe!, [
        "-v", "quiet", "-print_format", "json", "-show_format", "-show_streams", ctx.input,
      ], { maxBuffer: 10 * 1024 * 1024 });
      ctx._probe = JSON.parse(stdout as string);
    } catch (e) {
      ctx._probe = null;
      this.logger.warn(`[${ctx.taskId}] ffprobe failed (${e instanceof Error ? e.message : String(e)}); treat as 1s 44100Hz stereo fallback`);
    }
    this.progressFor(ctx.taskId, idx, 4, 4);
  }

  private stepResample(ctx: MasteringContext, idx: number): Promise<void> {
    const out = path.join(ctx._tmpDir!, "01-resampled.wav");
    ctx._resampled = out;
    return this.runFfmpeg(ctx, idx, ctx.input, out,
      (cmd) => cmd
        .audioCodec("pcm_s16le")
        .audioFrequency(44100)
        .audioChannels(2)
        .outputOptions(["-map 0:a", "-map_metadata -1"]),
      "resample fail");
  }

  private stepEqCompressor(ctx: MasteringContext, idx: number): Promise<void> {
    const out = path.join(ctx._tmpDir!, "02-compressed.wav");
    ctx._compressed = out;
    const { preset = "default", dynamic_amount = 50, eq_low_shelf_db = 0, eq_mid_peak_db = 0, eq_high_shelf_db = 0.5, makeup_gain_db = 1.5, enable_deesser = true } = ctx.payload;
    const compressor_strength = Math.max(0, Math.min(1, Number(dynamic_amount) / 100));
    let eq: string[] = [];
    switch (preset) {
      case "pop_bright":
        eq = ["lowpass=f=18000", "equalizer=f=3000:t=q:w=1:g=2", "equalizer=f=10000:t=q:w=0.8:g=3"]; break;
      case "hiphop_punch":
        eq = ["equalizer=f=80:t=q:w=1:g=3", "equalizer=f=120:t=q:w=1.2:g=2", "equalizer=f=3500:t=q:w=1:g=1"]; break;
      case "warm_vintage":
        eq = ["lowpass=f=14000", "equalizer=f=150:t=q:w=1.2:g=2", "equalizer=f=2000:t=q:w=1:g=-1"]; break;
      case "vocal_focus":
        eq = ["highpass=f=80", "equalizer=f=2500:t=q:w=2:g=3", "equalizer=f=5000:t=q:w=1:g=1.5"]; break;
      case "punch_drums":
        eq = ["equalizer=f=60:t=q:w=1:g=4", "equalizer=f=180:t=q:w=1:g=2", "equalizer=f=5000:t=q:w=0.8:g=1"]; break;
      case "cinematic_huge":
        eq = ["equalizer=f=40:t=q:w=0.8:g=3", "equalizer=f=1000:t=q:w=1:g=-1", "equalizer=f=8000:t=q:w=0.6:g=2"]; break;
      case "classical_balance":
        eq = ["highpass=f=30", "equalizer=f=2000:t=q:w=1:g=0.5"]; break;
      case "default":
      default:
        eq = ["equalizer=f=120:t=q:w=1.2:g=1", "equalizer=f=2500:t=q:w=1:g=0.5", "equalizer=f=9000:t=q:w=0.8:g=1"];
    }
    if (eq_low_shelf_db) eq.push(`equalizer=f=200:t=q:w=0.5:g=${eq_low_shelf_db}`);
    if (eq_mid_peak_db) eq.push(`equalizer=f=2000:t=q:w=1.5:g=${eq_mid_peak_db}`);
    if (eq_high_shelf_db) eq.push(`equalizer=f=8000:t=q:w=0.5:g=${eq_high_shelf_db}`);
    if (enable_deesser) eq.push(`afftdn=nf=-20`);
    if (makeup_gain_db) eq.push(`volume=${makeup_gain_db}dB`);
    const attackMs = Math.max(1, Math.round(20 - 15 * compressor_strength));
    const releaseMs = Math.round(150 + 200 * compressor_strength);
    const points = `0/-${Math.round(30 - 15 * compressor_strength)}|${Math.round(15)}/-${Math.round(25 - 10 * compressor_strength)}|30/-15|50/-6|80/-3`;
    const compand = `compand=attacks=${attackMs / 1000}:decays=${releaseMs / 1000}:points=${points}:soft-knee=6:gain=2`;
    const af = [...eq, compand].join(",");
    return this.runFfmpeg(ctx, idx, ctx._resampled!, out,
      (cmd) => cmd.audioFilters(af).audioCodec("pcm_s16le").outputOptions(["-map 0:a", "-map_metadata -1"]),
      "eq_compressor fail");
  }

  private async stepLoudnorm(ctx: MasteringContext, idx: number): Promise<LoudnormReport> {
    const { target_lufs = -16, ceiling_db = -1 } = ctx.payload;
    const I = Math.max(-24, Math.min(-10, Number(target_lufs) || -16));
    const TP = Math.max(-6, Math.min(0, Number(ceiling_db) || -1));
    const LRA = 11;

    this.progressFor(ctx.taskId, idx, 1, 3);

    // Pass1: measure
    const pass1 = await new Promise<LoudnormPass1>((resolve, reject) => {
      let stderrBuf = "";
      let exited = false;
      const cmd = this.makeCmd(ctx, ctx._compressed!)
        .format("null")
        .outputOptions([`-af loudnorm=I=${I}:TP=${TP}:LRA=${LRA}:print_format=json`])
        .on("stderr", (line: string) => { stderrBuf += line + "\n"; })
        .on("end", () => {
          if (exited) return;
          exited = true;
          try {
            const m = stderrBuf.match(/\{[\s\S]*"input_i"[\s\S]*?\}/);
            if (!m) throw new Error("loudnorm pass1 JSON not found");
            resolve(JSON.parse(m[0]));
          } catch (e) { reject(e); }
        })
        .on("error", (e) => {
          if (exited) return;
          exited = true;
          reject(e);
        });
      cmd.save("/dev/null");
    });

    this.progressFor(ctx.taskId, idx, 2, 3);

    // Pass2: apply linear normalization
    const out = path.join(ctx._tmpDir!, "03-loudnorm.wav");
    ctx._loudnormed = out;
    const af2 = `loudnorm=I=${I}:TP=${TP}:LRA=${LRA}:measured_I=${pass1.input_i}:measured_TP=${pass1.input_tp}:measured_LRA=${pass1.input_lra}:measured_thresh=${pass1.input_thresh}:offset=${pass1.target_offset}:linear=true:print_format=summary`;
    await this.runFfmpeg(ctx, idx, ctx._compressed!, out,
      (cmd) => cmd.audioFilters(af2).audioCodec("pcm_s16le").outputOptions(["-map 0:a", "-map_metadata -1"]),
      "loudnorm pass2 fail",
      { innerRange: [2, 3] },
    );

    this.progressFor(ctx.taskId, idx, 3, 3);

    return {
      integrated_lufs: Number(pass1.input_i) + Number(pass1.target_offset) - 0,
      lra_lu: Number(pass1.input_lra) || 7,
      true_peak_db: Number(pass1.input_tp) || TP,
    };
  }

  private async stepExport(ctx: MasteringContext, idx: number): Promise<Record<string, string>> {
    await fs.mkdir(ctx.outputDir!, { recursive: true });
    const outputs: Record<string, string> = {};
    const formats: string[] = ctx.outputFormats && ctx.outputFormats.length ? (ctx.outputFormats as string[]) : ["wav"];
    for (let i = 0; i < formats.length; i++) {
      const fmt = formats[i]!;
      const ext = this.extOfFmt(fmt);
      const outPath = path.join(ctx.outputDir!, `${ctx.taskId}.${ext}`);
      const start = i / formats.length;
      const end = (i + 1) / formats.length;
      const fakeProgress = Math.round(start * 100);
      this.pushProgress(ctx.taskId, idx, fakeProgress, STEPS[idx]);
      const acodec = this.codecOfFmt(fmt);
      await this.runFfmpeg(ctx, idx, ctx._loudnormed!, outPath,
        (cmd) => cmd.audioCodec(acodec).audioFrequency(44100).audioChannels(2).outputOptions(["-map 0:a", "-map_metadata -1"].concat(acodec === "libmp3lame" ? ["-q:a 2"] : acodec === "aac" ? ["-b:a 256k"] : [])),
        `export ${fmt} fail`,
        { silent: true },
      );
      outputs[fmt] = `/static/${path.basename(outPath)}`;
      this.pushProgress(ctx.taskId, idx, Math.round(end * 100), STEPS[idx]);
    }
    return outputs;
  }

  private async stepSheetMusic(ctx: MasteringContext, idx: number) {
    // 占位：P2 集成 basic-pitch / m2cgen
    this.pushProgress(ctx.taskId, idx, 0, STEPS[idx]);
    await new Promise(r => setTimeout(r, 120));
    this.pushProgress(ctx.taskId, idx, 100, STEPS[idx]);
  }

  private async stepReport(ctx: MasteringContext, outputs: Record<string, string>, ln: LoudnormReport, idx: number): Promise<{ outputs: Record<string, string>; reports: Record<string, unknown>; durationSec: number | null }> {
    this.pushProgress(ctx.taskId, idx, 50, STEPS[idx]);
    const probes: any[] = [];
    for (const key of Object.keys(outputs)) {
      const p = `/static/${path.basename(outputs[key]!)}`;
      // resolve absolute
      const exportDir = await this.settings.getEffective().then(s => s.default_export_dir);
      const abs = path.join(exportDir.startsWith("{") ? path.join(require("os").homedir(), ".airtone-studio", "exports") : exportDir, path.basename(outputs[key]!));
      try {
        const { stdout } = await execFile(ctx._ffprobe!, [
          "-v", "quiet", "-print_format", "json", "-show_format", "-show_streams", abs,
        ], { maxBuffer: 10 * 1024 * 1024 });
        probes.push(JSON.parse(stdout as string));
      } catch { /* noop */ }
    }
    let durationSec: number | null = null;
    try { durationSec = Number(ctx._probe?.format?.duration) || null; } catch {}
    const per_platform = [
      { platform: "spotify", integrated_lufs: ln.integrated_lufs, lra: ln.lra_lu, true_peak_db: ln.true_peak_db,
        passed: ln.integrated_lufs >= -20 && ln.integrated_lufs <= -12 && ln.true_peak_db <= -1 },
      { platform: "apple",   integrated_lufs: ln.integrated_lufs, lra: ln.lra_lu, true_peak_db: ln.true_peak_db,
        passed: ln.integrated_lufs >= -20 && ln.integrated_lufs <= -13 },
      { platform: "youtube", integrated_lufs: ln.integrated_lufs, lra: ln.lra_lu, true_peak_db: ln.true_peak_db,
        passed: ln.integrated_lufs >= -20 && ln.integrated_lufs <= -12 },
      { platform: "tiktok",  integrated_lufs: ln.integrated_lufs, lra: ln.lra_lu, true_peak_db: ln.true_peak_db,
        passed: ln.true_peak_db <= -1 },
    ];
    let md5_output = "";
    try {
      const firstAbs = Object.values(outputs)[0];
      if (firstAbs) {
        const exportRoot = (await this.settings.getEffective()).default_export_dir;
        const rootAbs = exportRoot.startsWith("{")
          ? path.join(require("os").homedir(), ".airtone-studio", "exports")
          : exportRoot;
        const absPath = path.join(rootAbs, path.basename(firstAbs));
        md5_output = crypto.createHash("md5").update(await fs.readFile(absPath)).digest("hex");
      }
    } catch {}
    const loudness = {
      input_duration_sec: durationSec,
      output_duration_sec: durationSec,
      integrated_lufs: ln.integrated_lufs,
      lra_lu: ln.lra_lu,
      true_peak_db: ln.true_peak_db,
      per_platform,
      processing_wall_ms: Math.max(1, Math.round(Date.now() - (ctx.job.processedOn ?? Date.now()))),
      engine: "ffmpeg",
      md5_output,
      probes_note: `probes=${probes.length}`,
    };
    this.pushProgress(ctx.taskId, idx, 100, STEPS[idx]);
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
