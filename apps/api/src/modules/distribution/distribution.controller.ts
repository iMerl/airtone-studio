import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpException,
  HttpStatus,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Put,
  Query,
  Req,
} from "@nestjs/common";
import { z, type ZodType } from "zod";
import {
  DISTRIBUTION_LOGIN_DTO_SCHEMA,
  DISTRIBUTION_LOGIN_RESULT_SCHEMA,
  DISTRIBUTION_PROFILE_UPDATE_DTO_SCHEMA,
  DISTRIBUTION_RESEND_CODE_DTO_SCHEMA,
  DISTRIBUTION_STATUS_DTO_SCHEMA,
  DISTRIBUTION_VERIFY_OTP_DTO_SCHEMA,
  ENTITY_CREATE_DTO_SCHEMA,
  ENTITY_UPDATE_DTO_SCHEMA,
  RELEASE_CREATE_DTO_SCHEMA,
  RELEASE_PATCH_DTO_SCHEMA,
  TRACK_CONTRIBUTORS_PATCH_DTO_SCHEMA,
  TRACK_PATCH_DTO_SCHEMA,
  TRACK_REORDER_DTO_SCHEMA,
  TRACKS_FROM_WORKS_DTO_SCHEMA,
  WORKPLACE_DECLARATION_EVIDENCE_TYPE,
  WORKPLACE_ENTITY_TYPE,
  YOUTUBE_WHITELIST_CREATE_DTO_SCHEMA,
} from "@airtone/shared";
import { DistributionService, type UploadedFile } from "./distribution.service";

const LIST_ENTITY_QUERY_SCHEMA = z.object({
  type: z.enum(WORKPLACE_ENTITY_TYPE).optional(),
  q: z.string().optional(),
  limit: z.coerce.number().int().positive().max(500).optional(),
});

const ENTITY_SYNC_DTO_SCHEMA = z.object({
  force: z.boolean().optional(),
});

const RELEASE_LIST_QUERY_SCHEMA = z.object({
  status: z.string().optional(),
  acr_alert: z.enum(["true", "false"]).optional(),
  q: z.string().optional(),
  page: z.coerce.number().int().positive().optional(),
  page_size: z.coerce.number().int().positive().max(200).optional(),
});

const CONSUMPTION_LIST_QUERY_SCHEMA = z.object({
  action_type: z.string().optional(),
  page: z.coerce.number().int().positive().optional(),
  page_size: z.coerce.number().int().positive().max(200).optional(),
});

const CONSUMPTION_EXPORT_QUERY_SCHEMA = z.object({
  action_type: z.string().optional(),
});

const NOTIFICATION_LIST_QUERY_SCHEMA = z.object({
  page: z.coerce.number().int().positive().optional(),
  page_size: z.coerce.number().int().positive().max(100).optional(),
});

const GENRE_LIST_QUERY_SCHEMA = z.object({
  refresh: z.enum(["1", "true"]).optional(),
});

const DECLARATION_EVIDENCE_MULTIPART_SCHEMA = z.object({
  evidence_type: z.enum(WORKPLACE_DECLARATION_EVIDENCE_TYPE),
});

const REVENUE_TREND_QUERY_SCHEMA = z.object({
  page: z.coerce.number().int().positive().optional(),
  page_size: z.coerce.number().int().positive().max(200).optional(),
});

const WORKS_LIST_QUERY_SCHEMA = z.object({
  page: z.coerce.number().int().positive().optional(),
  page_size: z.coerce.number().int().positive().max(200).optional(),
  keyword: z.string().optional(),
  status: z.string().optional(),
  has_content: z.enum(["true", "false"]).optional(),
});

const ASSET_PREVIEW_QUERY_SCHEMA = z.object({
  key: z.string().min(1),
});

@Controller("distribution")
export class DistributionController {
  constructor(private readonly svc: DistributionService) {}

  private parse<T>(schema: ZodType<T>, input: unknown): T {
    const result = schema.safeParse(input ?? {});
    if (!result.success) {
      throw new HttpException(
        { error: "VALIDATION_FAILED", message: "请求参数不合法", detail: result.error.flatten() },
        HttpStatus.BAD_REQUEST,
      );
    }
    return result.data;
  }

  // ---------- 模块状态 / 账号 ----------

  @Get("status")
  async status() {
    return DISTRIBUTION_STATUS_DTO_SCHEMA.parse(await this.svc.getStatus());
  }

  @Get("account")
  async account() {
    return (await this.svc.getStatus()).account;
  }

  @Post("account/login")
  async login(@Body() body: unknown) {
    const dto = this.parse(DISTRIBUTION_LOGIN_DTO_SCHEMA, body);
    return DISTRIBUTION_LOGIN_RESULT_SCHEMA.parse(await this.svc.login(dto));
  }

  @Post("account/verify-otp")
  async verifyOtp(@Body() body: unknown) {
    const dto = this.parse(DISTRIBUTION_VERIFY_OTP_DTO_SCHEMA, body);
    return DISTRIBUTION_LOGIN_RESULT_SCHEMA.parse(
      await this.svc.verifyOtp({ otp_ticket: dto.otp_ticket, code: dto.code }),
    );
  }

  @Post("account/logout")
  async logout() {
    return this.svc.logout();
  }

  @Post("account/resend-code")
  async resendCode(@Body() body: unknown) {
    const dto = this.parse(DISTRIBUTION_RESEND_CODE_DTO_SCHEMA, body);
    return this.svc.resendCode(dto);
  }

  // ---------- 个人资料 / 仪表盘 / 通知 / YouTube 白名单 ----------

  @Get("profile")
  async profile() {
    return this.svc.profile();
  }

  @Patch("profile")
  async updateProfile(@Body() body: unknown) {
    const dto = this.parse(DISTRIBUTION_PROFILE_UPDATE_DTO_SCHEMA, body);
    return this.svc.updateProfile(dto);
  }

  @Get("dashboard/summary")
  async dashboardSummary() {
    return this.svc.dashboardSummary();
  }

  @Get("notifications")
  async notifications(@Query() query: unknown) {
    return this.svc.notifications(this.parse(NOTIFICATION_LIST_QUERY_SCHEMA, query));
  }

  @Get("youtube-whitelist")
  async youtubeWhitelist() {
    return this.svc.youtubeWhitelist();
  }

  @Get("youtube-whitelist/isrc-options")
  async whitelistIsrcOptions() {
    return { items: await this.svc.whitelistIsrcOptions() };
  }

  @Post("youtube-whitelist")
  async createYoutubeWhitelist(@Body() body: unknown) {
    const dto = this.parse(YOUTUBE_WHITELIST_CREATE_DTO_SCHEMA, body);
    return this.svc.createYoutubeWhitelist(dto);
  }

  @Post("youtube-whitelist/:id/refresh")
  async refreshYoutubeWhitelist(@Param("id", ParseIntPipe) id: number) {
    return this.svc.refreshYoutubeWhitelist(id);
  }

  // ---------- 配额 ----------

  @Get("quota")
  async quota() {
    return this.svc.quota();
  }

  @Get("consumptions")
  async consumptions(@Query() query: unknown) {
    return this.svc.consumptions(this.parse(CONSUMPTION_LIST_QUERY_SCHEMA, query));
  }

  @Get("consumptions/export")
  @Header("Content-Type", "text/csv; charset=utf-8")
  @Header("Content-Disposition", 'attachment; filename="airtone-quota-consumptions.csv"')
  async exportConsumptions(@Query() query: unknown) {
    return this.svc.exportConsumptionsCsv(this.parse(CONSUMPTION_EXPORT_QUERY_SCHEMA, query));
  }

  // ---------- 收益 ----------

  @Get("revenue/summary")
  async revenueSummary() {
    return this.svc.revenueSummary();
  }

  @Get("revenue/trends")
  async revenueTrends(@Query() query: unknown) {
    return this.svc.revenueTrends(this.parse(REVENUE_TREND_QUERY_SCHEMA, query));
  }

  // ---------- 发行（只读） ----------

  @Get("releases")
  async releases(@Query() query: unknown) {
    const p = this.parse(RELEASE_LIST_QUERY_SCHEMA, query);
    return this.svc.releases({
      ...p,
      acr_alert: p.acr_alert === undefined ? undefined : p.acr_alert === "true",
    });
  }

  @Get("releases/:id")
  async releaseDetail(@Param("id", ParseIntPipe) id: number) {
    return this.svc.releaseDetailView(id);
  }

  @Get("releases/:id/acr")
  async releaseAcr(@Param("id", ParseIntPipe) id: number) {
    return this.svc.releaseAcr(id);
  }

  // ---------- 备选作品 / 资源预览 ----------

  @Get("works")
  async works(@Query() query: unknown) {
    const p = this.parse(WORKS_LIST_QUERY_SCHEMA, query);
    return this.svc.works({
      page: p.page,
      page_size: p.page_size,
      keyword: p.keyword,
      status: p.status,
      has_content: p.has_content === undefined ? undefined : p.has_content === "true",
    });
  }

  @Get("assets/preview")
  async assetPreview(@Query() query: unknown) {
    return this.svc.assetPreview(this.parse(ASSET_PREVIEW_QUERY_SCHEMA, query).key);
  }

  // ---------- 发行（草稿编辑） ----------

  @Post("releases")
  async createRelease(@Body() body: unknown) {
    return this.svc.createDraft(this.parse(RELEASE_CREATE_DTO_SCHEMA, body));
  }

  @Get("releases/:id/draft")
  async getDraft(@Param("id", ParseIntPipe) id: number) {
    return this.svc.getDraft(id);
  }

  @Get("releases/:id/sync-status")
  async syncStatus(@Param("id", ParseIntPipe) id: number) {
    return this.svc.syncStatus(id);
  }

  @Patch("releases/:id")
  async patchRelease(@Param("id", ParseIntPipe) id: number, @Body() body: unknown) {
    return this.svc.patchRelease(id, this.parse(RELEASE_PATCH_DTO_SCHEMA, body));
  }

  @Post("releases/:id/cover")
  async uploadCover(@Param("id", ParseIntPipe) id: number, @Req() req: any) {
    const part = await req.file?.();
    if (!part) throw new BadRequestException({ error: "VALIDATION_FAILED", message: "未收到封面文件" });
    const file: UploadedFile = {
      buffer: await part.toBuffer(),
      filename: part.filename || "cover",
      mimeType: part.mimetype || "application/octet-stream",
    };
    return this.svc.uploadCover(id, file);
  }

  @Post("releases/:id/declaration-evidence")
  async uploadDeclarationEvidence(@Param("id", ParseIntPipe) id: number, @Req() req: any) {
    let evidenceType = "";
    let file: UploadedFile | null = null;
    for await (const part of req.parts?.() ?? []) {
      if (part.type === "file") {
        file = {
          buffer: await part.toBuffer(),
          filename: part.filename || "evidence",
          mimeType: part.mimetype || "application/octet-stream",
        };
      } else if (part.fieldname === "evidence_type") {
        evidenceType = String(part.value ?? "");
      }
    }
    if (!file) throw new BadRequestException({ error: "VALIDATION_FAILED", message: "未收到证据文件" });
    const { evidence_type } = this.parse(DECLARATION_EVIDENCE_MULTIPART_SCHEMA, { evidence_type: evidenceType });
    return this.svc.uploadDeclarationEvidence(id, evidence_type, file);
  }

  @Post("releases/:id/tracks")
  async uploadTracks(@Param("id", ParseIntPipe) id: number, @Req() req: any) {
    const files: UploadedFile[] = [];
    for await (const part of req.files?.() ?? []) {
      files.push({
        buffer: await part.toBuffer(),
        filename: part.filename || "track.wav",
        mimeType: part.mimetype || "audio/wav",
      });
    }
    if (files.length === 0) throw new BadRequestException({ error: "VALIDATION_FAILED", message: "未收到音频文件" });
    return this.svc.uploadTracks(id, files);
  }

  @Post("releases/:id/tracks/from-works")
  async addTracksFromWorks(@Param("id", ParseIntPipe) id: number, @Body() body: unknown) {
    return this.svc.addTracksFromWorks(id, this.parse(TRACKS_FROM_WORKS_DTO_SCHEMA, body));
  }

  @Post("releases/:id/tracks/:trackId/audio")
  async uploadTrackAudio(
    @Param("id", ParseIntPipe) id: number,
    @Param("trackId", ParseIntPipe) trackId: number,
    @Req() req: any,
  ) {
    const part = await req.file?.();
    if (!part) throw new BadRequestException({ error: "VALIDATION_FAILED", message: "未收到音频文件" });
    const file: UploadedFile = {
      buffer: await part.toBuffer(),
      filename: part.filename || "track.wav",
      mimeType: part.mimetype || "audio/wav",
    };
    return this.svc.uploadTrackAudio(id, trackId, file);
  }

  @Post("releases/:id/tracks/contributors/apply-all")
  async applyContributorsToAll(@Param("id", ParseIntPipe) id: number, @Body() body: unknown) {
    const dto = this.parse(TRACK_CONTRIBUTORS_PATCH_DTO_SCHEMA, body);
    return this.svc.applyContributorsToAll(id, dto.contributors);
  }

  @Patch("releases/:id/tracks/:trackId")
  async patchTrack(
    @Param("id", ParseIntPipe) id: number,
    @Param("trackId", ParseIntPipe) trackId: number,
    @Body() body: unknown,
  ) {
    return this.svc.patchTrack(id, trackId, this.parse(TRACK_PATCH_DTO_SCHEMA, body));
  }

  @Put("releases/:id/tracks/:trackId/contributors")
  async updateContributors(
    @Param("id", ParseIntPipe) id: number,
    @Param("trackId", ParseIntPipe) trackId: number,
    @Body() body: unknown,
  ) {
    const dto = this.parse(TRACK_CONTRIBUTORS_PATCH_DTO_SCHEMA, body);
    return this.svc.updateContributors(id, trackId, dto.contributors);
  }

  @Post("releases/:id/tracks/reorder")
  async reorderTracks(@Param("id", ParseIntPipe) id: number, @Body() body: unknown) {
    return this.svc.reorderTracks(id, this.parse(TRACK_REORDER_DTO_SCHEMA, body));
  }

  @Delete("releases/:id/tracks/:trackId")
  async deleteTrack(@Param("id", ParseIntPipe) id: number, @Param("trackId", ParseIntPipe) trackId: number) {
    return this.svc.deleteTrack(id, trackId);
  }

  @Get("releases/:id/qc-guard")
  async qcGuard(@Param("id", ParseIntPipe) id: number) {
    return this.svc.qcGuard(id);
  }

  @Get("releases/:id/quota-estimate")
  async quotaEstimate(@Param("id", ParseIntPipe) id: number) {
    return this.svc.quotaEstimate(id);
  }

  @Post("releases/:id/submit")
  async submit(@Param("id", ParseIntPipe) id: number) {
    return this.svc.submit(id);
  }

  // ---------- 目录 ----------

  @Get("entities")
  async entities(@Query() query: unknown) {
    const p = this.parse(LIST_ENTITY_QUERY_SCHEMA, query);
    return this.svc.entities({ entity_type: p.type, q: p.q, limit: p.limit });
  }

  @Post("entities")
  async createEntity(@Body() body: unknown) {
    return this.svc.createEntity(this.parse(ENTITY_CREATE_DTO_SCHEMA, body));
  }

  @Get("entities/:id")
  async entityDetail(@Param("id", ParseIntPipe) id: number) {
    return this.svc.entityDetail(id);
  }

  @Patch("entities/:id")
  async updateEntity(@Param("id", ParseIntPipe) id: number, @Body() body: unknown) {
    return this.svc.updateEntity(id, this.parse(ENTITY_UPDATE_DTO_SCHEMA, body));
  }

  @Delete("entities/:id")
  async deleteEntity(@Param("id", ParseIntPipe) id: number) {
    return this.svc.deleteEntity(id);
  }

  @Post("entities/:id/sync")
  async syncEntity(@Param("id", ParseIntPipe) id: number, @Body() body: unknown) {
    const p = this.parse(ENTITY_SYNC_DTO_SCHEMA, body);
    return this.svc.syncEntity(id, p.force ?? false);
  }

  @Post("entities/:id/avatar")
  async uploadEntityAvatar(@Param("id", ParseIntPipe) id: number, @Req() req: any) {
    const part = await req.file?.();
    if (!part) throw new BadRequestException({ error: "VALIDATION_FAILED", message: "未收到头像文件" });
    const file: UploadedFile = {
      buffer: await part.toBuffer(),
      filename: part.filename || "avatar",
      mimeType: part.mimetype || "application/octet-stream",
    };
    return this.svc.uploadEntityAvatar(id, file);
  }

  @Get("genres")
  async genres(@Query() query: unknown) {
    const { refresh } = this.parse(GENRE_LIST_QUERY_SCHEMA, query);
    return this.svc.genres({ refresh: refresh !== undefined });
  }

  @Get("territories")
  async territories() {
    return this.svc.territories();
  }

  @Get("languages")
  async languages() {
    return this.svc.languages();
  }

  @Get("dsp-rules")
  async dspRules() {
    return this.svc.dspRules();
  }
}
