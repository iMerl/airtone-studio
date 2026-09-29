import { BadRequestException, Injectable, Logger, NotFoundException } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { InjectQueue } from "@nestjs/bullmq";
import { Queue } from "bullmq";
import { Repository } from "typeorm";
import * as fs from "fs/promises";
import * as fsSync from "fs";
import * as path from "path";
import * as os from "os";
import { TaskEntity } from "../../database/entities/all-entities";
import {
  CREATE_LYRICS_BODY_SCHEMA,
  LYRICS_OUTPUT_FORMAT,
  LYRICS_RESULT_SCHEMA,
  type CreateLyricsBody,
  type LyricsOutputFormat,
  type LyricsResult,
  type SaveLyricsEditsBody,
} from "@airtone/shared";
import { isMemoryQueueMode, runMemoryJob } from "../queue/memory-runner";
import { LyricsProcessor } from "./processors/lyrics.processor";
import { exportLyricsAllFormats } from "./engines/export-formats";
import { normalizeLyricsResult } from "./engines/post-processor";
import { SettingsService } from "../settings/settings.service";
import { ModelDownloadManager } from "./engines/model-download.manager";

interface RecentInputRO {
  taskId: string;
  module: string;
  title: string;
  duration_sec: number | null;
  duration_fmt: string | null;
  output_object_key: string;
  output_label: string;
}

interface DownloadInfo { absPath: string; filename: string; mime: string }

const MIME_MAP: Record<LyricsOutputFormat, string> = {
  lrc:  "text/plain; charset=utf-8",
  srt:  "text/plain; charset=utf-8",
  vtt:  "text/vtt; charset=utf-8",
  json: "application/json; charset=utf-8",
  txt:  "text/plain; charset=utf-8",
};

const EXT_NAMES = LYRICS_OUTPUT_FORMAT.reduce<Record<string, LyricsOutputFormat>>((acc, x) => { acc[x] = x; return acc; }, {});

@Injectable()
export class LyricsService {
  private readonly logger = new Logger(LyricsService.name);
  private readonly uploadDir: string;
  private readonly exportDir: string;
  private readonly wsRoot: string;

  constructor(
    @InjectRepository(TaskEntity) private readonly tasksRepo: Repository<TaskEntity>,
    @InjectQueue("lyrics") private readonly queue: Queue,
    private readonly processor: LyricsProcessor,
    private readonly settings: SettingsService,
    private readonly modelMgr: ModelDownloadManager,
  ) {
    const ws = process.env.AIRTONE_WORKSPACE_ROOT?.trim() ? path.resolve(process.env.AIRTONE_WORKSPACE_ROOT.trim()) : process.cwd();
    this.wsRoot = ws;
    const expand = (p: string) => p.replace(/\{HOME\}/g, os.homedir()).replace(/\{WORKSPACE\}/g, ws);
    this.uploadDir = expand(process.env.AIRTONE_UPLOAD_DIR ?? "{WORKSPACE}/workspace/uploads");
    this.exportDir = expand(process.env.AIRTONE_EXPORT_DIR ?? "{WORKSPACE}/workspace/exports");
  }

  async acceptUpload(file: { buffer?: Buffer; originalName: string; path?: string }): Promise<{ input_object_key: string; size: number; original_stem: string }> {
    await fs.mkdir(this.uploadDir, { recursive: true });
    const key = `${Date.now()}-${Math.random().toString(36).slice(2, 10)}-${sanitizeFilename(file.originalName)}`;
    const abs = path.join(this.uploadDir, key);
    if (file.buffer) await fs.writeFile(abs, file.buffer);
    else if (file.path) await fs.rename(file.path, abs);
    else throw new BadRequestException("No buffer or path");
    const s = await fs.stat(abs);
    const origBase = path.basename(file.originalName);
    const origExt = path.extname(origBase);
    const origStem = origExt ? origBase.slice(0, -origExt.length) : origBase;
    const original_stem = sanitizeFilename(origStem) || "lyrics";
    return { input_object_key: abs, size: s.size, original_stem };
  }

  async listRecentInputs(limit: number): Promise<RecentInputRO[]> {
    const rows = await this.tasksRepo
      .createQueryBuilder("t")
      .select(["id", "module", "title", "duration_sec", "duration_fmt", "outputs"])
      .where("t.module IN (:...ms)", { ms: ["stem_separation", "smart_mastering"] })
      .andWhere("t.status = 'completed'")
      .orderBy("t.created_at", "DESC")
      .limit(limit)
      .getRawMany<{ id: string; module: string; title: string; duration_sec: number | null; duration_fmt: string | null; outputs: string }>();
    const result: RecentInputRO[] = [];
    for (const r of rows) {
      let outputs: Record<string, string> = {};
      try { outputs = JSON.parse(r.outputs || "{}"); } catch {}
      let pickKey: string | undefined;
      let pickLabel: string | undefined;
      if (r.module === "stem_separation") {
        pickKey = Object.keys(outputs).find(k => k.includes("vocals"));
        pickLabel = "Vocals (人声轨)";
      } else if (r.module === "smart_mastering") {
        pickKey = outputs["mastered_wav"]
          ? "mastered_wav"
          : Object.keys(outputs).find(k => k.endsWith("_wav"));
        pickLabel = "Mastered WAV";
      }
      if (!pickKey || !outputs[pickKey]) continue;
      const staticPrefix = "/static/";
      let abs = outputs[pickKey]!;
      if (abs.startsWith(staticPrefix)) {
        const eff = await this.settings.getEffective();
        const root = (eff.default_export_dir || "").startsWith("{")
          ? path.join(this.wsRoot, "workspace", "exports")
          : (eff.default_export_dir || path.join(this.wsRoot, "workspace", "exports"));
        abs = path.join(path.resolve(root), abs.slice(staticPrefix.length).split("/").join(path.sep));
      }
      if (!fsSync.existsSync(abs)) continue;
      result.push({
        taskId: r.id,
        module: r.module,
        title: r.title,
        duration_sec: r.duration_sec,
        duration_fmt: r.duration_fmt,
        output_object_key: abs,
        output_label: pickLabel || "Audio",
      });
    }
    return result;
  }

  async create(body: CreateLyricsBody): Promise<{ taskId: string }> {
    const b = CREATE_LYRICS_BODY_SCHEMA.parse(body);
    if (!fsSync.existsSync(b.input_object_key)) {
      throw new BadRequestException("input_object_key does not exist");
    }
    const out = path.join(this.exportDir, `lyrics-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);
    await fs.mkdir(out, { recursive: true });
    const audioOriginalName = b.audio_original_stem
      ? (sanitizeFilename(b.audio_original_stem) || "lyrics")
      : audioBaseNameFromInput(b.input_object_key);
    const t = await this.tasksRepo.save(this.tasksRepo.create({
      module: "lyrics",
      title: b.title,
      status: "queued",
      progress: 0,
      current_step: "queued",
      input_object_key: b.input_object_key,
      output_dir_abs: out,
      payload_json: b as any,
      reports: { audio_stem: audioOriginalName },
    }));
    const jobData = {
      taskId: t.id,
      module: "lyrics",
      input_object_key: b.input_object_key,
      output_dir_abs: out,
      payload: b.payload,
      output_formats: b.output_formats,
      title: t.title,
      audioOriginalName,
    };
    if (isMemoryQueueMode()) {
      runMemoryJob(this.processor, `task-${t.id}`, jobData);
    } else {
      await this.queue.add(`task-${t.id}`, jobData, { removeOnComplete: true, removeOnFail: 100 });
    }
    return { taskId: t.id };
  }

  async saveEdits(taskId: string, body: SaveLyricsEditsBody): Promise<{ ok: boolean; regenerated: LyricsOutputFormat[] }> {
    const t = await this.tasksRepo.findOne({ where: { id: taskId, module: "lyrics" } });
    if (!t) throw new NotFoundException("task not found");
    const payload = t.payload_json as any;
    const formats: LyricsOutputFormat[] = (payload?.output_formats?.length
      ? payload.output_formats
      : (LYRICS_OUTPUT_FORMAT as readonly LyricsOutputFormat[]).slice()) as LyricsOutputFormat[];
    const base = this.getCanonicalLyricsResult(t);
    const newSegments = body.segments.map((s, i) => ({ ...s, id: i }));
    const rawResult: LyricsResult = {
      ...base,
      segments: newSegments,
      full_text: "",
    };
    const newResult = normalizeLyricsResult(rawResult);
    LYRICS_RESULT_SCHEMA.parse(newResult);
    const eff = await this.settings.getEffective();
    const audioName = audioStemFromTask(t) ?? audioBaseNameFromInput(t.input_object_key);
    const outputs = await exportLyricsAllFormats(newResult, {
      outputDir: t.output_dir_abs!,
      taskTitle: audioName,
      formats,
      exportRootAbs: (eff.default_export_dir || "").startsWith("{")
        ? path.join(this.wsRoot, "workspace", "exports")
        : eff.default_export_dir,
      ws: this.wsRoot,
    });
    t.outputs = outputs;
    t.reports = { ...(t.reports || {}), lyrics_result: newResult, audio_stem: audioName };
    t.updated_at = new Date();
    await this.tasksRepo.save(t);
    return { ok: true, regenerated: formats };
  }

  async restoreAiOriginal(taskId: string): Promise<{ ok: true; segmentCount: number }> {
    const t = await this.tasksRepo.findOne({ where: { id: taskId, module: "lyrics" } });
    if (!t) throw new NotFoundException("task not found");
    const backupAbs = path.join(t.output_dir_abs!, "lyrics_result_original.json");
    if (!fsSync.existsSync(backupAbs)) throw new NotFoundException("original backup not found");
    const rawOriginal = JSON.parse(await fs.readFile(backupAbs, "utf8"));
    const original = normalizeLyricsResult(rawOriginal);
    LYRICS_RESULT_SCHEMA.parse(original);
    const payload = t.payload_json as any;
    const formats: LyricsOutputFormat[] = (payload?.output_formats?.length
      ? payload.output_formats
      : (LYRICS_OUTPUT_FORMAT as readonly LyricsOutputFormat[]).slice()) as LyricsOutputFormat[];
    const eff = await this.settings.getEffective();
    const audioName = audioStemFromTask(t) ?? audioBaseNameFromInput(t.input_object_key);
    const outputs = await exportLyricsAllFormats(original, {
      outputDir: t.output_dir_abs!,
      taskTitle: audioName,
      formats,
      exportRootAbs: (eff.default_export_dir || "").startsWith("{")
        ? path.join(this.wsRoot, "workspace", "exports")
        : eff.default_export_dir,
      ws: this.wsRoot,
    });
    t.outputs = outputs;
    t.reports = { ...(t.reports || {}), lyrics_result: original, audio_stem: audioName };
    t.updated_at = new Date();
    await this.tasksRepo.save(t);
    return { ok: true, segmentCount: original.segments.length };
  }

  async getDownloadInfo(taskId: string, format: LyricsOutputFormat): Promise<DownloadInfo | null> {
    const t = await this.tasksRepo.findOne({ where: { id: taskId, module: "lyrics" } });
    if (!t) return null;
    await this.ensureCanonicalExports(t);
    const outputs = safeParseOutputs(t.outputs);
    const staticRel = outputs[`lyrics_${format}`] as string | undefined;
    let absPath: string | undefined;
    if (staticRel && typeof staticRel === "string") {
      absPath = this.resolveStaticToAbs(staticRel);
    }
    const audioName = audioStemFromTask(t) ?? audioBaseNameFromInput(t.input_object_key) ?? "lyrics";
    if (!absPath || !fsSync.existsSync(absPath)) {
      const candidate = path.join(t.output_dir_abs!, `${audioName}_lyrics.${format}`);
      if (fsSync.existsSync(candidate)) absPath = candidate;
    }
    if (!absPath) return null;
    const filename = `${audioName}_lyrics.${format}`;
    return { absPath, filename, mime: MIME_MAP[format] };
  }

  async makeZip(taskId: string): Promise<string> {
    const t = await this.tasksRepo.findOne({ where: { id: taskId, module: "lyrics" } });
    if (!t) throw new NotFoundException("task not found");
    await this.ensureCanonicalExports(t);
    const payload = t.payload_json as any;
    const formats: LyricsOutputFormat[] = (payload?.output_formats?.length
      ? payload.output_formats
      : (LYRICS_OUTPUT_FORMAT as readonly LyricsOutputFormat[]).slice()) as LyricsOutputFormat[];
    const audioName = audioStemFromTask(t) ?? audioBaseNameFromInput(t.input_object_key) ?? "lyrics";
    const zipAbs = path.join(t.output_dir_abs!, `${audioName}_lyrics.zip`);
    if (fsSync.existsSync(zipAbs)) return zipAbs;
    return new Promise<string>((resolve, reject) => {
      const archiver: any = require("archiver");
      const output = fsSync.createWriteStream(zipAbs);
      const archive: any = archiver("zip", { zlib: { level: 9 } });
      output.on("close", () => resolve(zipAbs));
      archive.on("error", reject);
      archive.pipe(output);
      const outputs = safeParseOutputs(t.outputs);
      for (const fmt of formats) {
        let absPath: string | undefined;
        const staticRel = outputs[`lyrics_${fmt}`] as string | undefined;
        if (staticRel && typeof staticRel === "string") {
          const cand = this.resolveStaticToAbs(staticRel);
          if (cand && fsSync.existsSync(cand)) absPath = cand;
        }
        if (!absPath) {
          const fallback = path.join(t.output_dir_abs!, `${audioName}_lyrics.${fmt}`);
          if (fsSync.existsSync(fallback)) absPath = fallback;
        }
        if (absPath) {
          archive.file(absPath, { name: `${audioName}_lyrics.${fmt}` });
        }
      }
      archive.finalize().catch(reject);
    });
  }

  private resolveStaticToAbs(staticRel: string): string | undefined {
    if (!staticRel.startsWith("/static/")) {
      return path.isAbsolute(staticRel) ? staticRel : undefined;
    }
    const rel = staticRel.slice("/static/".length).split("/").join(path.sep);
    const candidates = [
      path.join(this.exportDir, rel),
      path.join(this.wsRoot, "workspace", "exports", rel),
    ];
    for (const c of candidates) if (fsSync.existsSync(c)) return c;
    return undefined;
  }

  /** 读任务 reports.lyrics_result，兼容历史脏数据：
   *  1) 2026-09-10 之前入的英文任务 segments[i].text 可能无空格（"saiditwas..." 而非 "said it was..."）
   *  2) full_text 老逻辑写死 join(" ") 对 CJK 会多余空格
   *  方案：无论新老数据都过一次 normalizeLyricsResult，保证：
   *    - 有 words 时按语言策略重拼 segment.text / full_text
   *    - CJK 无多余空格、英/印欧/阿非罗语言正确词间空格、标点两侧不加空格
   */
  private getCanonicalLyricsResult(t: TaskEntity): LyricsResult {
    const raw = (t.reports as Record<string, unknown> | undefined)?.lyrics_result;
    if (!raw) throw new BadRequestException("lyrics_result not present, wait task complete first");
    const cleaned = normalizeLyricsResult(raw as any);
    LYRICS_RESULT_SCHEMA.parse(cleaned);
    return cleaned;
  }

  /** 如果 DB 里的 lyrics_result 是旧格式（无空格），就顺手重写成新格式并重新导出所有下载文件（懒修复，按任务触发）。
   *  仅当「检测到 old text 无空格但 words 全有且多」时才重写，避免无意义 I/O。
   */
  private async ensureCanonicalExports(t: TaskEntity): Promise<void> {
    if (t.status !== "completed") return;
    const payload = (t.payload_json ?? {}) as Record<string, unknown>;
    const formats = (Array.isArray((payload as any).output_formats) && (payload as any).output_formats.length
      ? (payload as any).output_formats
      : (LYRICS_OUTPUT_FORMAT as readonly LyricsOutputFormat[]).slice()) as LyricsOutputFormat[];
    const raw = (t.reports as Record<string, unknown> | undefined)?.lyrics_result as any;
    const hasOldStitch = raw && Array.isArray(raw.segments) && raw.segments.slice(0, 3).some((s: any) => {
      const wordsOk = Array.isArray(s.words) && s.words.length >= 2;
      if (!wordsOk) return false;
      return /[A-Za-z]{4}/.test(String(s.text || "")) && !/\s/.test(String(s.text || "").replace(/^[\s♪\p{P}\p{S}]+|[\s♪\p{P}\p{S}]+$/gu, ""));
    });
    if (!hasOldStitch) return;
    const cleaned = this.getCanonicalLyricsResult(t);
    const audioName = audioStemFromTask(t) ?? audioBaseNameFromInput(t.input_object_key);
    const eff = await this.settings.getEffective();
    const outs = await exportLyricsAllFormats(cleaned, {
      outputDir: t.output_dir_abs!,
      taskTitle: audioName,
      formats,
      exportRootAbs: (eff.default_export_dir || "").startsWith("{")
        ? path.join(this.wsRoot, "workspace", "exports")
        : (eff.default_export_dir as string),
      ws: this.wsRoot,
    });
    t.outputs = outs as any;
    t.reports = { ...(t.reports || {}), lyrics_result: cleaned as any, audio_stem: audioName };
    t.updated_at = new Date();
    await this.tasksRepo.save(t);
  }
}

function safeParseOutputs(outputs: any): Record<string, unknown> {
  if (!outputs) return {};
  if (typeof outputs === "string") {
    try { return JSON.parse(outputs) || {}; } catch { return {}; }
  }
  return outputs as Record<string, unknown>;
}

function audioStemFromTask(t: { reports: Record<string, unknown> | null }): string | undefined {
  const r = t?.reports;
  if (!r) return undefined;
  const v = (r as any).audio_stem;
  if (typeof v === "string" && v.trim()) return sanitizeFilename(v.trim()) || undefined;
  return undefined;
}

function audioBaseNameFromInput(inputAbs: string | null | undefined): string {
  if (!inputAbs) return "lyrics";
  const base = path.basename(inputAbs);
  const ext = path.extname(base);
  let stem = ext ? base.slice(0, -ext.length) : base;
  const m = stem.match(/^\d{12,}-[a-z0-9]{6,10}-(.+)$/i);
  if (m && m[1]) stem = m[1];
  return sanitizeFilename(stem) || "lyrics";
}

function sanitizeFilename(name: string): string {
  return name.replace(/[<>:"/\\|?*\u0000-\u001f]/g, "_").slice(0, 120) || "lyrics";
}
