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

  async acceptUpload(file: { buffer?: Buffer; originalName: string; path?: string }): Promise<{ input_object_key: string; size: number }> {
    await fs.mkdir(this.uploadDir, { recursive: true });
    const key = `${Date.now()}-${Math.random().toString(36).slice(2, 10)}-${sanitizeFilename(file.originalName)}`;
    const abs = path.join(this.uploadDir, key);
    if (file.buffer) await fs.writeFile(abs, file.buffer);
    else if (file.path) await fs.rename(file.path, abs);
    else throw new BadRequestException("No buffer or path");
    const s = await fs.stat(abs);
    return { input_object_key: abs, size: s.size };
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
    const t = await this.tasksRepo.save(this.tasksRepo.create({
      module: "lyrics",
      title: b.title,
      status: "queued",
      progress: 0,
      current_step: "queued",
      input_object_key: b.input_object_key,
      output_dir_abs: out,
      payload_json: b as any,
    }));
    const jobData = {
      taskId: t.id,
      module: "lyrics",
      input_object_key: b.input_object_key,
      output_dir_abs: out,
      payload: b.payload,
      output_formats: b.output_formats,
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
    const base = (t.reports?.lyrics_result as LyricsResult | undefined) ?? null;
    if (!base) throw new BadRequestException("lyrics_result not present, wait task complete first");
    const newSegments = body.segments.map((s, i) => ({ ...s, id: i }));
    const newResult: LyricsResult = {
      ...base,
      segments: newSegments,
      full_text: newSegments.map(s => s.text).join(" "),
    };
    LYRICS_RESULT_SCHEMA.parse(newResult);
    const eff = await this.settings.getEffective();
    const outputs = await exportLyricsAllFormats(newResult, {
      outputDir: t.output_dir_abs!,
      taskTitle: t.title,
      formats,
      exportRootAbs: (eff.default_export_dir || "").startsWith("{")
        ? path.join(this.wsRoot, "workspace", "exports")
        : eff.default_export_dir,
      ws: this.wsRoot,
    });
    t.outputs = outputs;
    t.reports = { ...(t.reports || {}), lyrics_result: newResult };
    t.updated_at = new Date();
    await this.tasksRepo.save(t);
    // 写回原始备份？保持 AI 原始备份不变（restore-ai 仍回到第一次）
    return { ok: true, regenerated: formats };
  }

  async restoreAiOriginal(taskId: string): Promise<{ ok: true; segmentCount: number }> {
    const t = await this.tasksRepo.findOne({ where: { id: taskId, module: "lyrics" } });
    if (!t) throw new NotFoundException("task not found");
    const backupAbs = path.join(t.output_dir_abs!, "lyrics_result_original.json");
    if (!fsSync.existsSync(backupAbs)) throw new NotFoundException("original backup not found");
    const original = JSON.parse(await fs.readFile(backupAbs, "utf8")) as LyricsResult;
    LYRICS_RESULT_SCHEMA.parse(original);
    const payload = t.payload_json as any;
    const formats: LyricsOutputFormat[] = (payload?.output_formats?.length
      ? payload.output_formats
      : (LYRICS_OUTPUT_FORMAT as readonly LyricsOutputFormat[]).slice()) as LyricsOutputFormat[];
    const eff = await this.settings.getEffective();
    const outputs = await exportLyricsAllFormats(original, {
      outputDir: t.output_dir_abs!,
      taskTitle: t.title,
      formats,
      exportRootAbs: (eff.default_export_dir || "").startsWith("{")
        ? path.join(this.wsRoot, "workspace", "exports")
        : eff.default_export_dir,
      ws: this.wsRoot,
    });
    t.outputs = outputs;
    t.reports = { ...(t.reports || {}), lyrics_result: original };
    t.updated_at = new Date();
    await this.tasksRepo.save(t);
    return { ok: true, segmentCount: original.segments.length };
  }

  async getDownloadInfo(taskId: string, format: LyricsOutputFormat): Promise<DownloadInfo | null> {
    const t = await this.tasksRepo.findOne({ where: { id: taskId, module: "lyrics" } });
    if (!t) return null;
    const clean = sanitizeFilename(t.title || "lyrics");
    const filename = `${clean}.${format}`;
    const absPath = path.join(t.output_dir_abs!, filename);
    return { absPath, filename, mime: MIME_MAP[format] };
  }

  async makeZip(taskId: string): Promise<string> {
    const t = await this.tasksRepo.findOne({ where: { id: taskId, module: "lyrics" } });
    if (!t) throw new NotFoundException("task not found");
    const payload = t.payload_json as any;
    const formats: LyricsOutputFormat[] = (payload?.output_formats?.length
      ? payload.output_formats
      : (LYRICS_OUTPUT_FORMAT as readonly LyricsOutputFormat[]).slice()) as LyricsOutputFormat[];
    const zipAbs = path.join(t.output_dir_abs!, `${sanitizeFilename(t.title || "lyrics")}-lyrics.zip`);
    if (fsSync.existsSync(zipAbs)) return zipAbs;
    return new Promise<string>((resolve, reject) => {
      // eslint-disable-next-line @typescript-eslint/no-var-requires
      const archiver: any = require("archiver");
      const output = fsSync.createWriteStream(zipAbs);
      const archive: any = archiver("zip", { zlib: { level: 9 } });
      output.on("close", () => resolve(zipAbs));
      archive.on("error", reject);
      archive.pipe(output);
      for (const fmt of formats) {
        const p = path.join(t.output_dir_abs!, `${sanitizeFilename(t.title || "lyrics")}.${fmt}`);
        if (fsSync.existsSync(p)) archive.file(p, { name: path.basename(p) });
      }
      archive.finalize().catch(reject);
    });
  }
}

function sanitizeFilename(name: string): string {
  return name.replace(/[<>:"/\\|?*\u0000-\u001f]/g, "_").slice(0, 120) || "lyrics";
}
