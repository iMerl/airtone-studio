import { InjectRepository } from "@nestjs/typeorm";
import { Repository } from "typeorm";
import { Job } from "bullmq";
import { Processor } from "@nestjs/bullmq";
import { Logger } from "@nestjs/common";
import * as path from "path";
import * as fs from "fs/promises";
import * as fsSync from "fs";
import * as child_process from "node:child_process";
import { TaskEntity } from "../../../database/entities/all-entities";
import { BaseDspProcessor, type DspStep, type ProcessingContext } from "../../queue/base-dsp.processor";
import { TaskProgressGateway } from "../../realtime/task-progress.gateway";
import { ModelDownloadManager } from "../engines/model-download.manager";
import { EnginesFactory, type AsrEngine, type VadEngine } from "../engines/asr-transformers.engine";
import { compute } from "../../../workers/compute-client";
import { exportLyricsAllFormats } from "../engines/export-formats";
import { normalizeLyricsResult, postprocessLyrics } from "../engines/post-processor";
import {
  LYRICS_OUTPUT_FORMAT,
  LYRICS_RESULT_SCHEMA,
  type LyricsPayload,
  type LyricsResult,
  type LyricsSegment,
  type LyricsWord,
} from "@airtone/shared";

interface LyricsJobPayload extends LyricsPayload {}

/** Whisper 不区分地区变体：界面上的地区选项归一化为基础语言码 */
const LANGUAGE_ALIASES: Record<string, string> = {
  "es-419": "es",
  "pt-BR": "pt",
};

interface LyricsJobData {
  taskId: string;
  module: string;
  input_object_key: string;
  output_dir_abs: string;
  payload: LyricsJobPayload;
  output_formats: readonly string[];
}

/* ================================================================
   D2 skeleton processor：先让 pipeline 跑通（占位返回空 segments）。
   D3 会在这里填 Step1 ffmpeg 转码 / Step2 vad / Step3 转写。
   D4 会在这里填 Step4 后处理 / Step5 导出。
================================================================= */
const FFMPEG_BIN = process.env.FFMPEG_PATH?.trim() || "ffmpeg";
const FFPROBE_BIN = process.env.FFPROBE_PATH?.trim() || "ffprobe";

const STEPS: DspStep[] = [
  { key: "prepare",     label: "准备输入（ffmpeg 16kHz mono）", progressStart: 0,  progressEnd: 8  },
  { key: "vad",         label: "VAD 语音切分",                   progressStart: 8,  progressEnd: 23 },
  { key: "transcribe",  label: "Whisper 模型推理转写",           progressStart: 23, progressEnd: 78 },
  { key: "postprocess", label: "后处理（合并/断句/标点）",       progressStart: 78, progressEnd: 88 },
  { key: "export",      label: "多格式导出 + ZIP",               progressStart: 88, progressEnd: 100 },
];

@Processor("lyrics", { concurrency: 1, maxStalledCount: 1 })
export class LyricsProcessor extends BaseDspProcessor<LyricsJobPayload> {
  protected readonly logger = new Logger(LyricsProcessor.name);
  protected readonly steps = STEPS;

  constructor(
    @InjectRepository(TaskEntity) tasksRepo: Repository<TaskEntity>,
    gateway: TaskProgressGateway,
    private readonly modelMgr: ModelDownloadManager,
    private readonly enginesFactory: EnginesFactory,
  ) {
    super(tasksRepo, gateway);
  }

  override async process(job: Job): Promise<any> {
    return this.runJob(job, async (ctx) => this.runSteps(ctx));
  }

  /* --------------- steps --------------- */

  private async runSteps(ctx: ProcessingContext<LyricsJobPayload>): Promise<{
    outputs: Record<string, string>; reports: Record<string, unknown>; durationSec: number | null;
  }> {
    const { payload, outputFormats, outputDir, input } = ctx;
    const reports: Record<string, unknown> = {};
    const wallT0 = Date.now();

    /* ========= Step1: ffmpeg 转 16kHz mono f32le raw PCM，读到 Float32Array
       (小文件直接写 disk 然后 Buffer.from float32 直接内存；大文件流式切 VAD/ASR 可 subarray）===== */
    this.pushProgress(ctx.taskId, 0, 10);
    const dur = await this.statDurationFallback(input);
    const { pcmFloat32 } = await this.convertTo16kMonoF32le(ctx.taskId, input, outputDir!);
    this.pushProgress(ctx.taskId, 0, 100);
    const tWallPrepare = Date.now() - wallT0;

    /* ========= Step2: VAD 切 speech chunks（vad_mode=none → 0..dur 单段 ========= */
    this.pushProgress(ctx.taskId, 1, 5);
    const vad: VadEngine = payload.vad_mode === "none"
      ? {
          kind: "silero_onnx",
          detect: async (pcm: Float32Array) =>
            [{ startSec: 0, endSec: pcm.length / 16000, confidence: 1 }],
          unload: async () => {},
        }
      : await this.enginesFactory.getOrCreateVadEngine();
    const vadOpts = vadOptionsFromPayload(payload);
    let chunks = await vad.detect(pcmFloat32, 16000, vadOpts);
    if (!chunks.length) {
      chunks = [{ startSec: 0, endSec: pcmFloat32.length / 16000, confidence: 1 }];
    }
    const vadSpeechSec = chunks.reduce((a, c) => a + (c.endSec - c.startSec), 0);
    this.pushProgress(ctx.taskId, 1, 100);

    /* ========= Step3: Whisper 转写（逐 chunk ，累计进度 ========= */
    this.pushProgress(ctx.taskId, 2, 1);
    const engine: AsrEngine = await this.enginesFactory.getOrCreateAsrEngine(payload.model);
    const allSegments: LyricsSegment[] = [];
    const allWords: LyricsWord[] = [];
    const allFull: string[] = [];
    const requestedLanguage = payload.language && payload.language !== "auto"
      ? (LANGUAGE_ALIASES[payload.language] ?? payload.language)
      : null;
    let detectedLang: string = requestedLanguage ?? "zh";
    let langProb = 1;
    // 首片自动识别语言后固定下来，避免逐片 auto 识别导致语种漂移
    let languageForSlices: string | null = requestedLanguage;
    // 把 VAD 片段再切成 ≤30s 的推理切片：一是让 Whisper 逐片返回、进度可见，
    // 二是避免单次超长推理长时间占满计算进程。
    const slices: { startSec: number; endSec: number }[] = [];
    for (const c of chunks) {
      const dur = Math.max(0.001, c.endSec - c.startSec);
      const n = Math.max(1, Math.ceil(dur / 30));
      for (let k = 0; k < n; k++) {
        slices.push({
          startSec: c.startSec + (dur / n) * k,
          endSec: c.startSec + (dur / n) * (k + 1),
        });
      }
    }
    for (let i = 0; i < slices.length; i++) {
      const stepPct = Math.round(((i + 0.5) / slices.length) * 100);
      this.pushProgress(ctx.taskId, 2, Math.max(1, Math.min(99, stepPct)));
      const slice = slices[i]!;
      const startSample = Math.floor(slice.startSec * 16000);
      const endSample = Math.min(pcmFloat32.length, Math.ceil(slice.endSec * 16000));
      // slice() 生成独立数组：subarray 会把整首歌的底层 buffer 一起序列化到计算进程
      const subPcm = pcmFloat32.slice(startSample, endSample);
      let r: LyricsResult;
      try {
        // Whisper 推理放到独立计算子进程，避免阻塞 API 事件循环导致进度条假死
        r = await compute.run<LyricsResult>("asr", {
          resolvedDir: engine.resolvedDir,
          model: payload.model,
          pcm: subPcm,
          startSec: slice.startSec,
          endSec: slice.endSec,
          language: languageForSlices,
          granularity: payload.timestamp_granularity,
          enablePunctuation: payload.punctuation,
          enableWordTimestamp: payload.timestamp_granularity === "word",
        });
      } catch (err: any) {
        this.logger.warn(`[${ctx.taskId}] chunk #${i} 转写失败：${err?.message ?? err}，跳过本 chunk`);
        continue;
      }
      if (!languageForSlices && r.language) languageForSlices = r.language;
      detectedLang = r.language || detectedLang;
      langProb = r.language_probability || langProb;
      if (r.segments.length) {
        const baseId = allSegments.length;
        for (let k = 0; k < r.segments.length; k++) {
          allSegments.push({ ...r.segments[k]!, id: baseId + k });
        }
      }
      if (r.full_text?.trim?.()) allFull.push(r.full_text.trim());
      if (payload.timestamp_granularity === "word") {
        // Words not present in LyricsResult but can push words via engine transcribe result（2.x via segments[].words
        for (const s of r.segments) if (s.words?.length) allWords.push(...s.words);
      }
    }
    this.pushProgress(ctx.taskId, 2, 100);
    // 排重 id（allSegments.forEach((s, i) => (s.id = i));

    /* ========= Step4: 后处理（合并短句 + 拆长句 + 标点聚合 ========= */
    this.pushProgress(ctx.taskId, 3, 20);
    const rawResult: LyricsResult = {
      language: detectedLang,
      language_probability: langProb,
      duration_sec: dur ?? 0,
      segments: allSegments,
      full_text: allFull.join(" ").trim(),
      task_id: undefined,
    };
    const postResult = postprocessLyrics(rawResult, {
      granularity: payload.timestamp_granularity,
      punctuation: payload.punctuation,
      minSegmentSec: 0.3,
      maxSegmentSec: 15,
    });
    const normalized = normalizeLyricsResult(postResult);
    LYRICS_RESULT_SCHEMA.parse(normalized);
    reports["lyrics_result"] = normalized;
    reports["lyrics_engine_meta"] = {
      engine: "transformers.js",
      model: payload.model,
      model_path: (engine as any).resolvedDir ?? null,
      detected_language: detectedLang,
      language_probability: +(langProb ?? 1),
      segment_count: postResult.segments.length,
      word_count: allWords.length || postResult.segments.reduce<number>((a, s) => a + (s.words?.length ?? 0), 0),
      avg_confidence: avg(postResult.segments.map(s => s.confidence).filter(x => typeof x === "number" && Number.isFinite(x)) as number[]),
      low_confidence_ratio: lowConfRatio(postResult.segments),
      processing_wall_ms: Date.now() - wallT0,
      realtime_factor: dur > 0 ? +(((Date.now() - wallT0) / 1000 / dur).toFixed(3)) : 0,
      vad_speech_ratio: dur > 0 ? +(vadSpeechSec / dur).toFixed(3) : 0,
      vad_chunk_count: chunks.length,
      prepare_ms: tWallPrepare,
    };
    reports["lyrics_words"] = allWords.length ? allWords : (postResult as any).words ?? [];
    this.pushProgress(ctx.taskId, 3, 100);

    /* ========= Step5: 导出 5 格式 + ZIP ========= */
    this.pushProgress(ctx.taskId, 4, 10);
    const formats = (outputFormats?.length
      ? outputFormats
      : (LYRICS_OUTPUT_FORMAT as readonly string[]).slice()) as any[];
    const jd = ctx.job.data as any;
    const audioName = (jd?.audioOriginalName as string)
      ?? (jd?.input_object_key ? path.basename(String(jd.input_object_key), path.extname(String(jd.input_object_key))) : null)
      ?? (jd?.title as string)
      ?? "lyrics";
    const cleanAudioName = audioName.replace(/[<>:"/\\|?*\u0000-\u001f]/g, "_").slice(0, 120) || "lyrics";
    const effExportRoot = (() => {
      const ws = process.env.AIRTONE_WORKSPACE_ROOT?.trim()
        ? path.resolve(process.env.AIRTONE_WORKSPACE_ROOT.trim())
        : process.cwd();
      const fromEnv = process.env.AIRTONE_EXPORT_DIR;
      if (fromEnv) {
        const expand = (p: string) => p.replace(/\{HOME\}/g, require("os").homedir()).replace(/\{WORKSPACE\}/g, ws);
        return path.resolve(expand(fromEnv));
      }
      return path.join(ws, "workspace", "exports");
    })();
    const outputs = await exportLyricsAllFormats(postResult, {
      outputDir: outputDir!,
      taskTitle: cleanAudioName,
      formats,
      exportRootAbs: effExportRoot,
      ws: process.cwd(),
      backupOriginalAsJson: true,
    });
    this.pushProgress(ctx.taskId, 4, 100);

    return {
      outputs,
      reports,
      durationSec: postResult.duration_sec && Number.isFinite(postResult.duration_sec) ? postResult.duration_sec : (dur ?? null),
    };
  }

  /* ======================== helpers ======================== */

  /**
   * ffmpeg -i <input> -ac 1 -ar 16000 -f f32le - |
   * 读入 Float32Array（host float32）。同时生成同目录 16k.wav 备用（某些引擎能直接吃 float32/buffer）
   */
  private async convertTo16kMonoF32le(taskId: string, input: string, outDir: string): Promise<{ pcmFloat32: Float32Array; wavAbs: string }> {
    await fs.mkdir(outDir, { recursive: true });
    const safeId = sanitize(taskId);
    const wavAbs = path.join(outDir, safeId + "-16k.wav");
    const args1 = ["-y", "-hide_banner", "-nostats", "-loglevel", "error", "-i", input, "-ac", "1", "-ar", "16000", "-f", "f32le", "-"];
    const argsWav = ["-y", "-hide_banner", "-nostats", "-loglevel", "error", "-i", input, "-ac", "1", "-ar", "16000", wavAbs];
    await spawnWait(FFMPEG_BIN, argsWav);
    const rawBuf = await spawnBuffer(FFMPEG_BIN, args1);
    const f32 = new Float32Array(rawBuf.buffer, rawBuf.byteOffset, Math.floor(rawBuf.length / 4));
    return { pcmFloat32: f32, wavAbs };
  }

  private async statDurationFallback(abs: string): Promise<number> {
    return new Promise<number>((resolve) => {
      try {
        const cp = child_process.spawn(FFPROBE_BIN, [
          "-v", "error", "-show_entries", "format=duration",
          "-of", "default=noprint_wrappers=1:nokey=1", abs,
        ], { windowsHide: true });
        let out = "";
        cp.stdout.on("data", d => out += String(d));
        cp.on("close", () => {
          const d = Number(out.trim());
          resolve(Number.isFinite(d) && d > 0 ? d : 0);
        });
        cp.on("error", () => resolve(0));
      } catch { resolve(0); }
    });
  }
}

/* -------------------- helpers -------------------- */
function sanitize(name: string): string {
  return name.replace(/[<>:"/\\|?*\u0000-\u001f]/g, "_").slice(0, 60) || "task";
}
function avg(arr: number[]): number {
  const a = arr.filter(x => typeof x === "number" && Number.isFinite(x));
  return a.length ? a.reduce((s, x) => s + x, 0) / a.length : 0;
}
function lowConfRatio(segs: LyricsSegment[]): number {
  if (!segs.length) return 0;
  const low = segs.filter(s => (s.confidence ?? 1) < 0.6).length;
  return +(low / segs.length).toFixed(3);
}
function vadOptionsFromPayload(p: LyricsPayload) {
  // payload 的 vad_threshold 单位是 dBFS（-50..-10），映射到 0..1 float 能量阈值
  const db = Math.max(-50, Math.min(-10, p.vad_threshold ?? -30));
  const t = Math.pow(10, db / 20); // 线性振幅
  return {
    threshold: Math.max(0.02, Math.min(0.9, +t)),
    minSpeechLenMs: 250,
    maxSpeechLenMs: 30_000,
    minSilenceMs: 400,
  };
}
function spawnWait(cmd: string, args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    const cp = child_process.spawn(cmd, args, { windowsHide: true, stdio: "pipe" });
    const stderr: Buffer[] = [];
    cp.stderr?.on("data", d => stderr.push(d));
    cp.on("error", reject);
    cp.on("close", code => {
      if (code === 0) resolve();
      else reject(new Error(`[${cmd}] exit ${code}: ${Buffer.concat(stderr).toString("utf8").slice(0, 800)}`));
    });
  });
}
function spawnBuffer(cmd: string, args: string[]): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const cp = child_process.spawn(cmd, args, { windowsHide: true });
    const out: Buffer[] = [];
    const err: Buffer[] = [];
    cp.stdout?.on("data", d => out.push(d));
    cp.stderr?.on("data", d => err.push(d));
    cp.on("error", reject);
    cp.on("close", code => {
      if (code === 0) resolve(Buffer.concat(out));
      else reject(new Error(`[${cmd}] exit ${code}: ${Buffer.concat(err).toString("utf8").slice(0, 800)}`));
    });
  });
}
