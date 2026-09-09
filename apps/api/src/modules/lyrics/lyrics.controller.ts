import {
  BadRequestException, Body, Controller, Delete, Get, NotFoundException, Param,
  Post, Query, Req, Res, StreamableFile, UnprocessableEntityException,
} from "@nestjs/common";
import * as fs from "fs/promises";
import * as path from "path";
import { LyricsService } from "./lyrics.service";
import { ModelDownloadManager } from "./engines/model-download.manager";
import {
  CREATE_LYRICS_BODY_SCHEMA,
  LYRICS_DOWNLOAD_MODEL_BODY_SCHEMA,
  LYRICS_OUTPUT_FORMAT,
  LYRICS_MODEL,
  SAVE_LYRICS_EDITS_SCHEMA,
  type CreateLyricsBody,
  type LyricsDownloadModelBody,
  type LyricsOutputFormat as OutputFmt,
  type LyricsModel,
  type SaveLyricsEditsBody,
} from "@airtone/shared";

@Controller("lyrics")
export class LyricsController {
  constructor(
    private readonly svc: LyricsService,
    private readonly modelMgr: ModelDownloadManager,
  ) {}

  /* ---------- 上传 ---------- */
  @Post("upload")
  async upload(@Req() req: any) {
    const part = await req.file?.();
    if (!part) throw new BadRequestException("missing multipart file");
    const buf = await part.toBuffer();
    return this.svc.acceptUpload({ buffer: buf, originalName: part.filename || "upload.bin" });
  }

  /* ---------- 最近输入选择：最近 Stem/Mastering 已完成任务的产物 ---------- */
  @Get("recent-inputs")
  async recentInputs(@Query("limit") limitRaw: string = "10") {
    const limit = Math.max(1, Math.min(50, Number(limitRaw) || 10));
    return this.svc.listRecentInputs(limit);
  }

  /* ---------- 创建任务 ---------- */
  @Post("create")
  async create(@Body() body: CreateLyricsBody) {
    const b = CREATE_LYRICS_BODY_SCHEMA.parse(body);
    // 模型未下载时阻止创建，返回引导信息
    const ok = await this.modelMgr.isModelReady(b.payload.model);
    if (!ok) {
      const status = (await this.modelMgr.listStatus()).find(s => s.model === b.payload.model);
      throw new UnprocessableEntityException({
        code: "MODEL_NOT_READY",
        message: `模型 ${b.payload.model} 尚未下载，请先下载或切换到内置的 tiny/base 模型`,
        model: b.payload.model,
        status: status ?? null,
      });
    }
    return this.svc.create(b);
  }

  /* ---------- 保存用户编辑，重写导出文件 ---------- */
  @Post("tasks/:taskId/save-edits")
  async saveEdits(
    @Param("taskId") taskId: string,
    @Body() body: SaveLyricsEditsBody,
  ) {
    const parsed = SAVE_LYRICS_EDITS_SCHEMA.parse(body);
    return this.svc.saveEdits(taskId, parsed);
  }

  /* ---------- 恢复 AI 原始结果 ---------- */
  @Post("tasks/:taskId/restore-ai")
  async restoreAi(@Param("taskId") taskId: string) {
    return this.svc.restoreAiOriginal(taskId);
  }

  /* ---------- 单个格式下载 ---------- */
  @Get("tasks/:taskId/download/:format")
  async download(
    @Param("taskId") taskId: string,
    @Param("format") format: string,
    @Res({ passthrough: true }) res: any,
  ): Promise<StreamableFile> {
    if (!(LYRICS_OUTPUT_FORMAT as readonly string[]).includes(format)) {
      throw new BadRequestException(`unsupported format: ${format}`);
    }
    const info = await this.svc.getDownloadInfo(taskId, format as OutputFmt);
    if (!info) throw new NotFoundException("file not found");
    const exists = !!(await fs.stat(info.absPath).catch(() => null));
    if (!exists) throw new NotFoundException("file not found");
    const safeName = encodeURIComponent(info.filename);
    res.header("Content-Disposition", `attachment; filename*=UTF-8''${safeName}`);
    res.header("Content-Type", info.mime);
    const stream = (await import("fs")).createReadStream(info.absPath);
    return new StreamableFile(stream);
  }

  /* ---------- ZIP 全部下载 ---------- */
  @Get("tasks/:taskId/download-zip")
  async downloadZip(
    @Param("taskId") taskId: string,
    @Res({ passthrough: true }) res: any,
  ) {
    const zipAbs = await this.svc.makeZip(taskId);
    res.header("Content-Type", "application/zip");
    const safeName = encodeURIComponent(path.basename(zipAbs));
    res.header("Content-Disposition", `attachment; filename*=UTF-8''${safeName}`);
    const stream = (await import("fs")).createReadStream(zipAbs);
    return new StreamableFile(stream);
  }

  /* ---------- 模型管理 ---------- */
  @Get("models/status")
  async listModelStatus() {
    return this.modelMgr.listStatus();
  }

  @Get("models/:model/status")
  async modelStatus(@Param("model") model: string) {
    if (!(LYRICS_MODEL as readonly string[]).includes(model)) {
      throw new BadRequestException("unknown model");
    }
    const list = await this.modelMgr.listStatus();
    return list.find(s => s.model === model)!;
  }

  @Post("models/:model/download")
  async triggerDownload(
    @Param("model") model: string,
    @Body() body: LyricsDownloadModelBody = { mirror: false },
  ) {
    if (!(LYRICS_MODEL as readonly string[]).includes(model)) {
      throw new BadRequestException("unknown model");
    }
    const b = LYRICS_DOWNLOAD_MODEL_BODY_SCHEMA.parse(body);
    await this.modelMgr.triggerDownload(model as LyricsModel, b.mirror);
    return { ok: true };
  }

  @Post("models/:model/download/cancel")
  async cancelDownload(@Param("model") model: string) {
    if (!(LYRICS_MODEL as readonly string[]).includes(model)) {
      throw new BadRequestException("unknown model");
    }
    this.modelMgr.cancelDownload(model as LyricsModel);
    return { ok: true };
  }

  @Delete("models/:model")
  async deleteModel(@Param("model") model: string) {
    if (!(LYRICS_MODEL as readonly string[]).includes(model)) {
      throw new BadRequestException("unknown model");
    }
    const freed = await this.modelMgr.deleteDownloaded(model as LyricsModel);
    return { ok: true, freed_bytes: freed };
  }

  @Post("models/rescan-manual")
  async rescanManual() {
    return this.modelMgr.rescanManual();
  }
}
