import { Logger } from "@nestjs/common";
import { Processor } from "@nestjs/bullmq";
import { InjectRepository } from "@nestjs/typeorm";
import { Job } from "bullmq";
import { Repository } from "typeorm";
import * as fs from "fs/promises";
import * as path from "path";
import { TaskEntity } from "../../../database/entities/all-entities";
import { BaseDspProcessor, DspStep, ProcessingContext, sanitizeFilename } from "../../queue/base-dsp.processor";
import { TaskProgressGateway } from "../../realtime/task-progress.gateway";
import { SettingsService } from "../../settings/settings.service";
import { analyzeAudio } from "../../../dsp/forensics/analyze";
import type { ForensicsDetectPayload, ForensicsFeatureKey } from "@airtone/shared";
import { ensureWav, exportRootAbs, probeMedia, readHeadTail, readWavFile, toStaticUrl } from "../audio-io";

const STEPS: DspStep[] = [
  { key: "decode", label: "解码与容器探测", progressStart: 0, progressEnd: 15 },
  { key: "spectrum", label: "频谱与有效带宽分析", progressStart: 15, progressEnd: 40 },
  { key: "rhythm_structure", label: "节奏 / 结构 / 动态分析", progressStart: 40, progressEnd: 75 },
  { key: "score_report", label: "证据汇总与报告", progressStart: 75, progressEnd: 100 },
];

const QUICK_FEATURES: ForensicsFeatureKey[] = [
  "hf_rolloff",
  "stereo_coherence",
  "loudness_dynamics",
  "edge_fade",
  "container_meta",
];

@Processor("forensics", { concurrency: 2 })
export class ForensicsProcessor extends BaseDspProcessor<ForensicsDetectPayload> {
  protected readonly logger = new Logger(ForensicsProcessor.name);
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
      const ctx = ctxRaw as ProcessingContext<ForensicsDetectPayload>;
      const eff = await this.settings.getEffective();
      const tmpDir = path.join(ctx.outputDir!, "tmp");
      await fs.mkdir(tmpDir, { recursive: true });

      this.pushProgress(ctx.taskId, 0, 10, STEPS[0]);
      const probe = await probeMedia(ctx.input, eff.ffprobe_path);
      const prepared = await ensureWav(ctx.input, tmpDir, eff.ffmpeg_path);
      const wav = readWavFile(prepared);
      const { head, tail } = await readHeadTail(ctx.input);
      this.pushProgress(ctx.taskId, 0, 100, STEPS[0]);

      this.pushProgress(ctx.taskId, 1, 20, STEPS[1]);
      this.pushProgress(ctx.taskId, 2, 40, STEPS[2]);

      const features = ctx.payload.features?.length
        ? ctx.payload.features
        : (ctx.payload.mode === "quick" ? QUICK_FEATURES : undefined);

      const report = analyzeAudio({
        samples: wav.samples,
        sampleRate: wav.sampleRate,
        numChannels: wav.numChannels,
        durationSec: wav.durationSec,
        containerHead: head,
        containerTail: tail,
        probe,
        features,
      });

      this.pushProgress(ctx.taskId, 2, 100, STEPS[2]);
      this.pushProgress(ctx.taskId, 3, 40, STEPS[3]);

      const jsonPath = path.join(ctx.outputDir!, `${sanitizeFilename(ctx.title ?? "forensics")}_forensics.json`);
      await fs.writeFile(jsonPath, JSON.stringify(report, null, 2), "utf8");
      const exportRoot = exportRootAbs(eff.default_export_dir);
      const outputs = { report_json: toStaticUrl(exportRoot, jsonPath) };

      this.pushProgress(ctx.taskId, 3, 100, STEPS[3]);
      return { outputs, reports: { forensics: report }, durationSec: wav.durationSec };
    });
  }
}
