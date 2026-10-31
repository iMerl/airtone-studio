import { Logger } from "@nestjs/common";
import { Processor } from "@nestjs/bullmq";
import { InjectRepository } from "@nestjs/typeorm";
import { Job } from "bullmq";
import { Repository } from "typeorm";
import * as fs from "fs/promises";
import * as fsSync from "fs";
import * as path from "path";
import { TaskEntity } from "../../../database/entities/all-entities";
import { BaseDspProcessor, DspStep, ProcessingContext, sanitizeFilename } from "../../queue/base-dsp.processor";
import { TaskProgressGateway } from "../../realtime/task-progress.gateway";
import { SettingsService } from "../../settings/settings.service";
import { toChannels, toMono } from "../../../dsp/forensics/common";
import { detectToneRegions, repairNarrowband, type RepairRegion } from "../../../dsp/cleanup/narrowband";
import { writeWav } from "../../../dsp/wav";
import type { CleanupPayload, CleanupReport, CleanupRegionResult } from "@airtone/shared";
import { ensureWav, exportRootAbs, readWavFile, toStaticUrl } from "../audio-io";

const STEPS: DspStep[] = [
  { key: "decode", label: "解码输入", progressStart: 0, progressEnd: 15 },
  { key: "locate", label: "定位可听水印", progressStart: 15, progressEnd: 45 },
  { key: "repair", label: "谱修补与重合成", progressStart: 45, progressEnd: 80 },
  { key: "export", label: "导出 WAV", progressStart: 80, progressEnd: 95 },
  { key: "report", label: "残余复检与报告", progressStart: 95, progressEnd: 100 },
];

@Processor("cleanup", { concurrency: 1 })
export class CleanupProcessor extends BaseDspProcessor<CleanupPayload> {
  protected readonly logger = new Logger(CleanupProcessor.name);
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
      const ctx = ctxRaw as ProcessingContext<CleanupPayload>;
      const eff = await this.settings.getEffective();
      const tmpDir = path.join(ctx.outputDir!, "tmp");
      await fs.mkdir(tmpDir, { recursive: true });

      this.pushProgress(ctx.taskId, 0, 10, STEPS[0]);
      const prepared = await ensureWav(ctx.input, tmpDir, eff.ffmpeg_path);
      const wav = readWavFile(prepared);
      this.pushProgress(ctx.taskId, 0, 100, STEPS[0]);

      const notes: string[] = [];
      const mono = toMono(wav.samples, wav.numChannels);

      this.pushProgress(ctx.taskId, 1, 20, STEPS[1]);
      let regions: RepairRegion[] = [];
      if (ctx.payload.method === "auto_narrowband") {
        const scan = detectToneRegions(mono, wav.sampleRate);
        regions = scan.regions;
        notes.push(`自动检测到 ${scan.candidates.length} 个候选窄带峰，聚合成 ${regions.length} 个修补区间。`);
        if (!regions.length) notes.push("未检测到稳定窄带水印，未生成新文件。如需处理已知位置，请改用手动区间。");
      } else {
        const nyquist = wav.sampleRate / 2;
        regions = ctx.payload.regions.map(r => ({
          startSec: Math.max(0, Math.min(r.start_sec, wav.durationSec)),
          endSec: Math.max(0, Math.min(r.end_sec, wav.durationSec)),
          lowHz: r.low_hz ?? 3000,
          highHz: Math.min(r.high_hz ?? Math.min(20000, nyquist * 0.95), nyquist * 0.98),
        })).filter(r => r.endSec > r.startSec && r.highHz > r.lowHz);
        notes.push(`使用用户指定的 ${regions.length} 个区间进行修补。`);
      }
      this.pushProgress(ctx.taskId, 1, 100, STEPS[1]);

      this.pushProgress(ctx.taskId, 2, 20, STEPS[2]);
      const channels = toChannels(wav.samples, wav.numChannels);
      const repaired: Float32Array[] = [];
      let attenuationDb: number[] = [];
      for (let c = 0; c < channels.length; c++) {
        const r = repairNarrowband(channels[c]!, wav.sampleRate, regions, ctx.payload.aggressiveness);
        repaired.push(r.output);
        if (c === 0) attenuationDb = r.attenuationDb;
        this.pushProgress(ctx.taskId, 2, 20 + Math.round(((c + 1) / channels.length) * 80), STEPS[2]);
      }

      const interleaved = new Float32Array(wav.samples.length);
      for (let i = 0; i < repaired[0]!.length; i++) {
        for (let c = 0; c < repaired.length; c++) interleaved[i * repaired.length + c] = repaired[c]![i]!;
      }
      this.pushProgress(ctx.taskId, 2, 100, STEPS[2]);

      this.pushProgress(ctx.taskId, 3, 30, STEPS[3]);
      const hasRegions = regions.length > 0;
      let wavPath: string | null = null;
      if (hasRegions) {
        const bits = ctx.payload.output_format === "wav_16" ? 16 : 24;
        wavPath = path.join(ctx.outputDir!, `${sanitizeFilename(ctx.title ?? "cleanup")}_cleaned.wav`);
        fsSync.writeFileSync(wavPath, writeWav(interleaved, wav.sampleRate, wav.numChannels, bits, { dither: bits === 16 }));
      }
      this.pushProgress(ctx.taskId, 3, 100, STEPS[3]);

      this.pushProgress(ctx.taskId, 4, 40, STEPS[4]);
      const regionResults: CleanupRegionResult[] = regions.map((r, i) => ({
        start_sec: r.startSec,
        end_sec: r.endSec,
        low_hz: r.lowHz,
        high_hz: r.highHz,
        attenuation_db: attenuationDb[i] ?? 0,
      }));
      const residual = regionResults.length
        ? Math.round((regionResults.reduce((a, b) => a + b.attenuation_db, 0) / regionResults.length) * 10) / 10
        : null;

      if (residual !== null && residual < 6) notes.push("平均衰减低于 6 dB，水印可能过弱或与音乐内容重叠，建议提高处理强度或改用指定区间。");

      const report: CleanupReport = {
        report_version: 1,
        engine: "dsp_spectral_repair_v1",
        duration_sec: Math.round(wav.durationSec * 100) / 100,
        sample_rate: wav.sampleRate,
        num_channels: wav.numChannels,
        method: ctx.payload.method,
        regions: regionResults,
        no_watermark_detected: !hasRegions,
        residual_db: residual,
        notes,
        processed_at: new Date().toISOString(),
      };

      const jsonPath = path.join(ctx.outputDir!, `${sanitizeFilename(ctx.title ?? "cleanup")}_cleanup.json`);
      await fs.writeFile(jsonPath, JSON.stringify(report, null, 2), "utf8");
      const exportRoot = exportRootAbs(eff.default_export_dir);
      const outputs: Record<string, string> = {
        report_json: toStaticUrl(exportRoot, jsonPath),
      };
      if (wavPath) outputs.cleaned_wav = toStaticUrl(exportRoot, wavPath);

      this.pushProgress(ctx.taskId, 4, 100, STEPS[4]);
      return { outputs, reports: { cleanup: report }, durationSec: wav.durationSec };
    });
  }
}
