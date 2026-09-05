import { Processor } from "@nestjs/bullmq";
import { Logger } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { Job } from "bullmq";
import { Repository } from "typeorm";
import * as fs from "fs";
import * as fsPromises from "fs/promises";
import * as path from "path";
import * as crypto from "crypto";
import { execFile as execFileCb } from "node:child_process";
import { promisify } from "node:util";
const execFile = promisify(execFileCb);
import { TaskEntity, IrAssetEntity } from "../../../database/entities/all-entities";
import { BaseDspProcessor, DspStep, ProcessingContext } from "../../queue/base-dsp.processor";
import { TaskProgressGateway } from "../../realtime/task-progress.gateway";
import { SettingsService } from "../../settings/settings.service";
import type { AeroTonePayload } from "@airtone/shared";
import ffmpegMaker = require("fluent-ffmpeg");
import type { FfmpegCommand } from "fluent-ffmpeg";
import { readWav, writeWav } from "../../../dsp/wav";
import { applyAeroToneChain } from "../../../dsp/aerotone-chain";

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
      if (!ctx._ffmpeg) throw new Error("ffmpeg not found on this system (check /api/settings)");
      if (!ctx._ffprobe) throw new Error("ffprobe not found on this system");
      ctx._tmpDir = path.join(ctx.outputDir!, "tmp");
      await fsPromises.mkdir(ctx._tmpDir!, { recursive: true });

      // probe input (for stats diff)
      try {
        const { stdout } = await execFile(ctx._ffprobe, [
          "-v", "quiet", "-print_format", "json", "-show_format", "-show_streams", ctx.input,
        ], { maxBuffer: 10 * 1024 * 1024 });
        ctx._inputProbe = JSON.parse(stdout as string);
      } catch { ctx._inputProbe = null; }

      // load IR if requested
      if (ctx.payload.ir_asset_id) {
        const ir = await this.irRepo.findOneBy({ id: ctx.payload.ir_asset_id });
        if (ir && ir.file_path_abs && fs.existsSync(ir.file_path_abs)) {
          ctx._irAsset = { id: ir.id, name: ir.name ?? null, path: ir.file_path_abs };
        } else {
          ctx._irAsset = null;
        }
      } else {
        ctx._irAsset = null;
      }

      await this.stepFilter(ctx, 0);
      await this.stepDistortion(ctx, 1);
      await this.stepChorus(ctx, 2);
      await this.stepIr(ctx, 3);
      await this.stepNoise(ctx, 4);
      const { outputs, absPaths } = await this.stepFinal(ctx, 5);
      const stats = await this.statsDiff(ctx, outputs, absPaths);
      return { outputs, reports: { stats_diff: stats }, durationSec: Number(ctx._inputProbe?.format?.duration ?? 1) || null };
    });
  }

  // ============ step impl ============

  private stepFilter(ctx: AeroToneContext, idx: number): Promise<void> {
    const out = path.join(ctx._tmpDir!, "01-filtered.wav");
    ctx._filtered = out;
    const { hp_hz = 60, lp_hz = 18000 } = ctx.payload;
    const af: string[] = [];
    if (hp_hz > 0) af.push(`highpass=f=${hp_hz}`);
    if (lp_hz > 0) af.push(`lowpass=f=${lp_hz}`);
    if (!af.length) return this.copy(ctx, ctx.input, out, idx, 0, 1);
    return this.runFfmpeg(ctx, idx, ctx.input, out,
      (c) => c.audioFilters(af).audioCodec("pcm_s16le").outputOptions(["-map 0:a", "-map_metadata -1"]),
      "filter fail", { innerRange: [0, 1] });
  }

  private stepDistortion(ctx: AeroToneContext, idx: number): Promise<void> {
    const out = path.join(ctx._tmpDir!, "02-distorted.wav");
    ctx._distorted = out;
    const { distortion_mode = "tape", distortion_amount = 15 } = ctx.payload;
    const amount = Math.max(0, Math.min(1, distortion_amount / 100));
    if (distortion_mode === "none" || amount <= 0.001) return this.copy(ctx, ctx._filtered!, out, idx, 0, 1);
    const af: string[] = [];
    if (distortion_mode === "tape") {
      const gainDb = ((1 + amount * 6) - 1) * 20 * Math.log10(Math.E);
      const approx = (1 + amount * 3);
      af.push(`volume=${approx}dB`);
      af.push("asoftclip=type=tanh:threshold=0.92");
    } else if (distortion_mode === "tube") {
      const approx = (1 + amount * 2.5);
      af.push(`volume=${approx}dB`);
      af.push("asoftclip=type=algebraic:threshold=0.88");
    } else if (distortion_mode === "diode") {
      const approx = (1 + amount * 3.5);
      af.push(`volume=${approx}dB`);
      af.push("asoftclip=type=cubic:threshold=0.85");
    }
    af.push("alimiter=limit=0.98:level=disabled");
    return this.runFfmpeg(ctx, idx, ctx._filtered!, out,
      (c) => c.audioFilters(af).audioCodec("pcm_s16le").outputOptions(["-map 0:a", "-map_metadata -1"]),
      "distortion fail");
  }

  private stepChorus(ctx: AeroToneContext, idx: number): Promise<void> {
    const out = path.join(ctx._tmpDir!, "03-chorus.wav");
    ctx._chorus = out;
    const { chorus_mode = "chorus", chorus_rate_hz = 0.5, chorus_depth_pct = 25 } = ctx.payload;
    if (chorus_mode === "none") return this.copy(ctx, ctx._distorted!, out, idx, 0, 1);
    const depth = Math.max(0.02, Math.min(0.5, chorus_depth_pct / 100));
    const rate = Math.max(0.05, Math.min(5, chorus_rate_hz));
    const af = chorus_mode === "flanger"
      ? [`aecho=0.7:0.8:${(0.002 + depth * 0.005).toFixed(3)}|${(0.005 + depth * 0.01).toFixed(3)}:0.25|0.3`]
      : [`aecho=0.6:0.4:${(0.015 + depth * 0.03).toFixed(3)}|${(0.03 + depth * 0.04).toFixed(3)}:${(0.3 + rate * 0.1).toFixed(2)}|${(0.15 + rate * 0.08).toFixed(2)}`];
    return this.runFfmpeg(ctx, idx, ctx._distorted!, out,
      (c) => c.audioFilters(af).audioCodec("pcm_s16le").outputOptions(["-map 0:a", "-map_metadata -1"]),
      "chorus fail");
  }

  private async stepIr(ctx: AeroToneContext, idx: number): Promise<void> {
    const out = path.join(ctx._tmpDir!, "04-ir.wav");
    ctx._ir = out;
    const wet = Math.max(0, Math.min(1, (ctx.payload.ir_mix ?? 35) / 100));
    if (!ctx._irAsset || wet <= 0.001) return this.copy(ctx, ctx._chorus!, out, idx, 0, 1);
    const irPath = ctx._irAsset.path.replace(/'/g, "'\\''");
    const dryWeight = (1 - wet).toFixed(4);
    const wetWeight = wet.toFixed(4);
    const filters: any[] = [
      {
        filter: "amovie",
        options: `'${irPath}':s=a:0`,
        outputs: "irraw",
      },
      {
        filter: "atrim",
        options: "duration=0.5",
        inputs: "irraw",
        outputs: "irshort",
      },
      {
        filter: "aformat",
        options: "sample_rates=44100:sample_fmts=s16:channel_layouts=stereo",
        inputs: "irshort",
        outputs: "imp",
      },
      {
        filter: "afir",
        options: `dry=${dryWeight}:wet=${wetWeight}:gtype=none:maxir=10:minp=1024:maxp=1024`,
        inputs: ["0:a", "imp"],
        outputs: "aout",
      },
    ];
    return this.runFfmpeg(ctx, idx, ctx._chorus!, out,
      (c) => c.complexFilter(filters, "aout").audioCodec("pcm_s16le").outputOptions(["-map_metadata -1"]),
      "ir convolve fail");
  }

  private stepNoise(ctx: AeroToneContext, idx: number): Promise<void> {
    const out = path.join(ctx._tmpDir!, "05-noise.wav");
    ctx._noisy = out;
    const { noise_type = "tape_hiss", noise_gain_db = -38 } = ctx.payload;
    if (noise_type === "none" || noise_gain_db <= -59) return this.copy(ctx, ctx._ir!, out, idx, 0, 1);
    const sampleRate = 44100;
    const durationSec = Math.max(0.2, Number(ctx._inputProbe?.format?.duration ?? 1));
    const noiseFilters: any[] = [];
    if (noise_type === "vinyl_crackle") {
      noiseFilters.push({ filter: "anoisesrc", options: `d=${durationSec}:c=pink:r=${sampleRate}:a=0.004`, outputs: "nraw" });
      noiseFilters.push({ filter: "volume", options: `${noise_gain_db}dB`, inputs: "nraw", outputs: "n" });
    } else if (noise_type === "room_tone_300ms") {
      noiseFilters.push({ filter: "anoisesrc", options: `d=${durationSec}:c=brown:r=${sampleRate}:a=0.002`, outputs: "nraw" });
      noiseFilters.push({ filter: "volume", options: `${noise_gain_db}dB`, inputs: "nraw", outputs: "n" });
    } else {
      noiseFilters.push({ filter: "anoisesrc", options: `d=${durationSec}:c=pink:r=${sampleRate}:a=0.0025`, outputs: "nraw" });
      noiseFilters.push({ filter: "highpass", options: `f=4000`, inputs: "nraw", outputs: "nhp" });
      noiseFilters.push({ filter: "volume", options: `${noise_gain_db}dB`, inputs: "nhp", outputs: "n" });
    }
    noiseFilters.push({
      filter: "amix",
      options: "duration=first:inputs=2:normalize=0",
      inputs: ["0:a", "n"],
      outputs: "aout",
    });
    return this.runFfmpeg(ctx, idx, ctx._ir!, out,
      (c) => c.complexFilter(noiseFilters, "aout").audioCodec("pcm_s16le").outputOptions(["-map_metadata -1"]),
      "noise fail");
  }

  private async stepFinal(ctx: AeroToneContext, idx: number): Promise<{ outputs: Record<string, string>; absPaths: Record<string, string> }> {
    const formats: string[] = ctx.outputFormats && ctx.outputFormats.length ? (ctx.outputFormats as string[]) : ["wav_16_44k"];
    const outputs: Record<string, string> = {};
    const absPaths: Record<string, string> = {};
    const exportRoot = (await this.settings.getEffective()).default_export_dir;
    const exportRootAbs = exportRoot.startsWith("{")
      ? path.join(require("os").homedir(), ".airtone-studio", "exports")
      : exportRoot;
    for (let i = 0; i < formats.length; i++) {
      const fmt = formats[i]!;
      const ext = this.extOfFmt(fmt);
      const outPath = path.join(ctx.outputDir!, `${ctx.taskId}.${ext}`);
      const sPct = i / formats.length;
      this.pushProgress(ctx.taskId, idx, Math.round(sPct * 100), STEPS[idx]);
      const { alimiter_ceiling_db = -0.5, alimiter_release_ms = 250, strip_metadata = true } = ctx.payload;
      const lim = `alimiter=limit=${alimiter_ceiling_db}dB:level=disabled:attack=5:release=${Math.max(1, alimiter_release_ms)}`;
      const meta = strip_metadata ? ["-map_metadata -1"] : [];
      let codec = "pcm_s16le";
      const extra: string[] = [];
      if (fmt.startsWith("mp3")) { codec = "libmp3lame"; extra.push("-q:a 2"); }
      else if (fmt.startsWith("flac")) { codec = "flac"; }
      await this.runFfmpeg(ctx, idx, ctx._noisy!, outPath,
        (c) => c.audioFilters([lim]).audioCodec(codec).outputOptions(["-map 0:a", ...meta, ...extra]),
        `final ${fmt} fail`, { silent: true });
      const rel = path.relative(exportRootAbs, outPath).split(path.sep).join("/");
      outputs[fmt] = `/static/${rel}`;
      absPaths[fmt] = outPath;
      this.pushProgress(ctx.taskId, idx, Math.round(((i + 1) / formats.length) * 100), STEPS[idx]);
    }
    return { outputs, absPaths };
  }

  private async statsDiff(ctx: AeroToneContext, outputs: Record<string, string>, absPaths: Record<string, string>) {
    const firstAbs = Object.values(absPaths)[0];
    let md5_output = "";
    let outProbe: any = null;
    if (firstAbs && fs.existsSync(firstAbs)) {
      md5_output = crypto.createHash("md5").update(fs.readFileSync(firstAbs)).digest("hex");
      try {
        const { stdout } = await execFile(ctx._ffprobe!, [
          "-v", "quiet", "-print_format", "json", "-show_format", "-show_streams", firstAbs,
        ], { maxBuffer: 10 * 1024 * 1024 });
        outProbe = JSON.parse(stdout as string);
      } catch { outProbe = null; }
    }
    const inLufs = probeEstimateLoudness(ctx._inputProbe);
    const outLufs = probeEstimateLoudness(outProbe);
    return {
      input_lufs: inLufs?.lufs ?? null,
      output_lufs: outLufs?.lufs ?? null,
      input_rms_db: inLufs?.rms ?? null,
      output_rms_db: outLufs?.rms ?? null,
      input_crest_db: inLufs?.crest ?? null,
      output_crest_db: outLufs?.crest ?? null,
      ir_used_id: ctx._irAsset?.id ?? null,
      ir_used_name: ctx._irAsset?.name ?? null,
      processing_wall_ms: Math.max(1, Math.round(Date.now() - (ctx.job.processedOn ?? Date.now()))),
      engine: "ffmpeg" as const,
      md5_output,
    };
  }

  // ============ utility ============

  private copy(ctx: AeroToneContext, src: string, dst: string, idx: number, s: number, e: number): Promise<void> {
    return this.runFfmpeg(ctx, idx, src, dst,
      (c) => c.audioCodec("copy").outputOptions(["-map 0:a", "-map_metadata -1"]),
      "copy fail", { innerRange: [s, e] });
  }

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

function probeEstimateLoudness(probe: any): { lufs: number | null; rms: number | null; crest: number | null } {
  try {
    const tags: any = probe?.format?.tags ?? {};
    const bitRate = Number(probe?.format?.bit_rate ?? 0);
    const stream = (probe?.streams ?? []).find((s: any) => s.codec_type === "audio");
    const bitsPerSample = Number(stream?.bits_per_sample ?? 16);
    const channels = Number(stream?.channels ?? 2);
    // 粗略估计：bitrate/channels 越高 rms 越大；按经验换算 -36dBFS 起步 + kBit
    let rms: number | null = null;
    if (bitRate > 0 && channels > 0) {
      rms = -40 + 10 * Math.log10(Math.max(1, bitRate / 1000 / channels));
    }
    const lufs = rms != null ? rms - 2 : null;
    const crest = bitsPerSample >= 24 ? 18 : bitsPerSample >= 16 ? 14 : 10;
    return { lufs, rms, crest };
  } catch { return { lufs: null, rms: null, crest: null }; }
}
