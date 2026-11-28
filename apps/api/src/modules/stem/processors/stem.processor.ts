import { Processor } from "@nestjs/bullmq";
import { Logger } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { Job } from "bullmq";
import { Repository } from "typeorm";
import * as fs from "fs";
import * as fsPromises from "fs/promises";
import * as path from "path";
import * as os from "os";
import { TaskEntity } from "../../../database/entities/all-entities";
import { BaseDspProcessor, DspStep, ProcessingContext, sanitizeFilename } from "../../queue/base-dsp.processor";
import { TaskProgressGateway } from "../../realtime/task-progress.gateway";
import { SettingsService } from "../../settings/settings.service";
import type { StemSeparationPayload } from "@airtone/shared";
import ffmpegMaker = require("fluent-ffmpeg");
import type { FfmpegCommand } from "fluent-ffmpeg";
import { readWav, writeWav } from "../../../dsp/wav";
import { compute } from "../../../workers/compute-client";
import { readFloat32Raw } from "../../../workers/raw-f32";

const STEPS: DspStep[] = [
  { key: "prepare",   label: "准备输入（44.1kHz stereo）", progressStart: 0,  progressEnd: 5 },
  { key: "separate",  label: "Demucs 分轨（drums/bass/other/vocals）", progressStart: 5,  progressEnd: 95 },
  { key: "export",    label: "写出分轨 WAV", progressStart: 95, progressEnd: 100 },
];

interface StemContext extends ProcessingContext<StemSeparationPayload> {
  _ffmpeg?: string;
  _tmpDir?: string;
}

@Processor("stem", { concurrency: 1 })
export class StemProcessor extends BaseDspProcessor<StemSeparationPayload> {
  protected readonly logger = new Logger(StemProcessor.name);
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
      const ctx = ctxRaw as StemContext;
      const eff = await this.settings.getEffective();
      ctx._ffmpeg = eff.ffmpeg_path;
      ctx._tmpDir = path.join(ctx.outputDir!, "tmp");
      await fsPromises.mkdir(ctx._tmpDir!, { recursive: true });

      // 1. 准备输入：统一 44.1kHz stereo 16bit WAV
      this.pushProgress(ctx.taskId, 0, 0, STEPS[0]);
      const prepared = await this.prepareInput(ctx);
      const inputWav = readWav(fs.readFileSync(prepared));
      this.pushProgress(ctx.taskId, 0, 100, STEPS[0]);

      // 2. Demucs 分轨（独立计算子进程执行，避免阻塞 API 事件循环）
      this.pushProgress(ctx.taskId, 1, 0, STEPS[1]);
      const t0 = Date.now();
      const requested = (ctx.payload.stems ?? ["drums", "bass", "other", "vocals"]) as string[];
      const res = await compute.run<{ files: Record<string, string> }>("demucs", {
        inputPath: prepared,
        outDir: ctx._tmpDir!,
        stems: requested,
      }, (pct) => this.pushProgress(ctx.taskId, 1, pct, STEPS[1]));
      const wallMs = Math.max(1, Date.now() - t0);
      this.pushProgress(ctx.taskId, 1, 100, STEPS[1]);

      // 3. 写出分轨 WAV
      const outputs: Record<string, string> = {};
      const exportRoot = eff.default_export_dir;
      const ws = process.env.AIRTONE_WORKSPACE_ROOT?.trim() ? path.resolve(process.env.AIRTONE_WORKSPACE_ROOT.trim()) : process.cwd();
      const exportRootAbs = exportRoot.startsWith("{")
        ? path.join(ws, "workspace", "exports")
        : exportRoot;
      for (let i = 0; i < requested.length; i++) {
        const name = requested[i]!;
        const rawPath = res.files[name];
        if (!rawPath) continue;
        const samples = readFloat32Raw(rawPath);
        const outPath = path.join(ctx.outputDir!, `${sanitizeFilename(ctx.title ?? "stem")}_stem_${name}.wav`);
        fs.writeFileSync(outPath, writeWav(samples, 44100, 2, 16));
        const rel = path.relative(exportRootAbs, outPath).split(path.sep).join("/");
        outputs[name] = `/static/${rel}`;
        this.pushProgress(ctx.taskId, 2, ((i + 1) / requested.length) * 100, STEPS[2]);
      }

      const reports = {
        stems: {
          stems: requested,
          engine: "native",
          model: "htdemucs",
          model_fp32: true,
          processing_wall_ms: wallMs,
        },
      };
      return { outputs, reports, durationSec: inputWav.durationSec || null };
    });
  }

  private async prepareInput(ctx: StemContext): Promise<string> {
    try {
      const wav = readWav(fs.readFileSync(ctx.input));
      if (wav.sampleRate === 44100 && wav.numChannels === 2) return ctx.input;
    } catch {
      // 非 WAV 或读取失败 → 走 ffmpeg 转码
    }
    const outPath = path.join(ctx._tmpDir!, "prepared-44100.wav");
    await this.runFfmpeg(ctx, ctx.input, outPath,
      (c) => c.audioFrequency(44100).audioChannels(2).audioCodec("pcm_s16le").outputOptions(["-map", "0:a"]),
      "prepare 44.1kHz stereo fail");
    return outPath;
  }

  private makeCmd(ctx: StemContext, input: string): FfmpegCommand {
    const cmd = ffmpegMaker(input) as FfmpegCommand;
    (cmd as any).setFfmpegPath?.(ctx._ffmpeg!);
    return cmd;
  }

  private runFfmpeg(ctx: StemContext, input: string, outPath: string, setup: (c: FfmpegCommand) => FfmpegCommand, errLabel: string): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      let stderrTail = "";
      let cmd: FfmpegCommand;
      try {
        cmd = setup(this.makeCmd(ctx, input).on("stderr", (l: string) => { stderrTail = (stderrTail + l).slice(-2500); }));
      } catch (e) {
        return reject(new Error(`${errLabel} setup: ${e instanceof Error ? e.message : String(e)}`));
      }
      cmd
        .on("error", (e: any) => reject(new Error(`${errLabel}: ${e?.message ?? String(e)}\n---- stderr tail ----\n${stderrTail}`)))
        .on("end", () => {
          if (!fs.existsSync(outPath) || fs.statSync(outPath).size < 44) {
            reject(new Error(`${errLabel}: output ${outPath} missing or too small`));
            return;
          }
          resolve();
        })
        .save(outPath);
    });
  }
}
