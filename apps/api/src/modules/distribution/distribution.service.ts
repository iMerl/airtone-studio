import { BadRequestException, HttpException, HttpStatus, Injectable, Logger, ServiceUnavailableException } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { Repository } from "typeorm";
import type {
  ContributorDto,
  EntitySummaryDto,
  GenreDto,
  QcGuardResultDto,
  QuotaBalanceDto,
  QuotaConsumptionDto,
  QuotaConsumptionPageDto,
  ReleaseCreateResultDto,
  ReleaseDetailViewDto,
  ReleaseDraftDto,
  ReleasePatchDto,
  ReleaseQuotaEstimateDto,
  ReleaseSubmitResultDto,
  ReleaseSummaryPageDto,
  RevenueSummaryDto,
  RevenueTrendPageDto,
  TrackPatchDto,
  TrackReorderDto,
} from "@airtone/shared";
import { QUOTA_COST_DEFAULTS } from "@airtone/shared";
import * as fs from "node:fs";
import * as path from "node:path";
import { DistributionReleaseLinkEntity } from "../../database/entities/all-entities";
import { checkWavSpec, detectImageMime, extensionForImageMime } from "./audio-guard";
import {
  defaultWorkplaceBaseUrl,
  distributionEnabled,
  distributionMaxTracks,
} from "./distribution.config";
import { WorkplaceError, WorkplaceClient } from "./workplace.client";
import { WorkplaceSessionService } from "./workplace-session.service";

export interface UploadedFile {
  buffer: Buffer;
  filename: string;
  mimeType: string;
}

function toHttpException(e: WorkplaceError): HttpException {
  const status =
    e.code === "NOT_CONNECTED" ? HttpStatus.SERVICE_UNAVAILABLE
    : e.code === "AUTH_SESSION_EXPIRED" || e.status === 401 ? HttpStatus.UNAUTHORIZED
    : e.code === "AUTH_INVALID_CREDENTIALS" ? HttpStatus.UNAUTHORIZED
    : e.code === "AUTH_INVALID_CODE" || e.code === "AUTH_CODE_EXPIRED" ? HttpStatus.BAD_REQUEST
    : e.code === "AUTH_TOO_MANY_ATTEMPTS" || e.code === "AUTH_RATE_LIMITED" || e.status === 429 ? HttpStatus.TOO_MANY_REQUESTS
    : e.code === "QUOTA_INSUFFICIENT" || e.code === "ROLE_NOT_ALLOWED" || e.status === 403 ? HttpStatus.FORBIDDEN
    : e.code === "VALIDATION_FAILED" || e.status === 400 || e.status === 422 ? HttpStatus.BAD_REQUEST
    : e.status === 404 ? HttpStatus.NOT_FOUND
    : e.code === "UPSTREAM_UNAVAILABLE" || e.status === 503 ? HttpStatus.SERVICE_UNAVAILABLE
    : HttpStatus.BAD_GATEWAY;
  return new HttpException({ error: e.code, message: e.message, detail: e.detail }, status);
}

@Injectable()
export class DistributionService {
  private readonly logger = new Logger(DistributionService.name);
  /** 流派名录本地快照缓存（进程内只读一次）。 */
  private genreCatalog: GenreDto[] | null = null;

  constructor(
    private readonly session: WorkplaceSessionService,
    @InjectRepository(DistributionReleaseLinkEntity) private readonly linkRepo: Repository<DistributionReleaseLinkEntity>,
  ) {}

  // ---------- 通用 ----------

  /** 所有上游调用的统一入口：取客户端 + 错误归一化 + 401 清会话。 */
  private async withClient<T>(fn: (client: WorkplaceClient) => Promise<T>): Promise<T> {
    const client = await this.session.getClient();
    try {
      return await fn(client);
    } catch (e) {
      if (e instanceof WorkplaceError) {
        if (e.code === "AUTH_SESSION_EXPIRED") await this.session.clearOnAuthFailure();
        throw toHttpException(e);
      }
      throw e;
    }
  }

  private rec(value: unknown): Record<string, any> {
    return (value && typeof value === "object" ? value : {}) as Record<string, any>;
  }

  private str(value: unknown): string | null {
    return typeof value === "string" && value.length > 0 ? value : null;
  }

  private num(value: unknown): number | null {
    return typeof value === "number" && Number.isFinite(value) ? value : null;
  }

  private bool(value: unknown): boolean | null {
    return typeof value === "boolean" ? value : null;
  }

  /** 封面存储值 → 浏览器可直接加载的地址：外链透传、本地 /static 补站点前缀、私有 OSS key 换签名预览地址。 */
  private async resolveCoverUrl(client: WorkplaceClient, value: string | null): Promise<string | null> {
    if (!value) return null;
    if (/^https?:\/\//i.test(value)) return value;
    if (value.startsWith("/static/")) return `${client.baseUrl}${value}`;
    try {
      return await client.assetPreviewUrl(value);
    } catch (e) {
      this.logger.warn(`封面预览地址获取失败（${value}）：${e instanceof Error ? e.message : e}`);
      return null;
    }
  }

  // ---------- 模块状态 / 账号 ----------

  async getStatus() {
    return {
      enabled: distributionEnabled(),
      max_tracks: distributionMaxTracks(),
      default_base_url: defaultWorkplaceBaseUrl(),
      account: await this.session.getAccount(),
    };
  }

  async login(params: { base_url?: string; email: string; password: string }) {
    try {
      const outcome = await this.session.login({
        baseUrl: params.base_url,
        email: params.email,
        password: params.password,
      });
      return {
        connected: outcome.account !== null,
        needs_otp: outcome.needsOtp,
        otp_ticket: outcome.otpTicket,
        resend_after: outcome.resendAfter,
        account: outcome.account,
      };
    } catch (e) {
      if (e instanceof WorkplaceError) throw toHttpException(e);
      throw e;
    }
  }

  async verifyOtp(params: { otp_ticket: string; code: string }) {
    try {
      const account = await this.session.verifyOtp({
        otpTicket: params.otp_ticket,
        code: params.code,
      });
      return { connected: true, needs_otp: false, otp_ticket: null, resend_after: null, account };
    } catch (e) {
      if (e instanceof WorkplaceError) throw toHttpException(e);
      throw e;
    }
  }

  async logout(): Promise<{ connected: boolean }> {
    await this.session.logout();
    return { connected: false };
  }

  async resendCode(params: { base_url?: string; email: string; purpose?: string }): Promise<{ ok: boolean }> {
    try {
      await this.session.resendCode(params);
      return { ok: true };
    } catch (e) {
      if (e instanceof WorkplaceError) throw toHttpException(e);
      throw e;
    }
  }

  // ---------- 配额 ----------

  async quota(): Promise<QuotaBalanceDto> {
    return this.withClient(async (client) => {
      const { balance, distributionQuota } = await client.quotaBalance();
      return { balance, distribution_quota: distributionQuota };
    });
  }

  private mapConsumption(raw: unknown): QuotaConsumptionDto {
    const r = this.rec(raw);
    return {
      id: Number(r.id ?? 0),
      created_at: this.str(r.created_at),
      action_type: String(r.action_type ?? ""),
      action_label: this.str(r.action_label),
      target_type: this.str(r.target_type),
      target_id: this.num(r.target_id),
      points: Number(r.points ?? 0),
      balance_before: Number(r.balance_before ?? 0),
      balance_after: Number(r.balance_after ?? 0),
      remark: this.str(r.remark),
    };
  }

  async consumptions(params: { action_type?: string; page?: number; page_size?: number }): Promise<QuotaConsumptionPageDto> {
    return this.withClient(async (client) => {
      const page = await client.consumptions({
        actionType: params.action_type,
        page: params.page,
        pageSize: params.page_size,
      });
      return {
        items: page.items.map((raw) => this.mapConsumption(raw)),
        page: page.page,
        page_size: page.page_size,
        total: page.total,
      };
    });
  }

  /** 导出消费流水为 CSV：按上游分页上限翻页拉全量（安全上限 50 页 / 5000 条）。 */
  async exportConsumptionsCsv(params: { action_type?: string }): Promise<string> {
    return this.withClient(async (client) => {
      const PAGE_SIZE = 100;
      const MAX_PAGES = 50;
      const rows: QuotaConsumptionDto[] = [];
      for (let page = 1; page <= MAX_PAGES; page += 1) {
        const res = await client.consumptions({ actionType: params.action_type, page, pageSize: PAGE_SIZE });
        rows.push(...res.items.map((raw) => this.mapConsumption(raw)));
        if (res.items.length === 0 || rows.length >= res.total) break;
      }
      return this.consumptionsToCsv(rows);
    });
  }

  private consumptionsToCsv(rows: QuotaConsumptionDto[]): string {
    const header = [
      "id",
      "created_at",
      "action_type",
      "action_label",
      "target_type",
      "target_id",
      "points",
      "balance_before",
      "balance_after",
      "remark",
    ];
    const escape = (value: unknown): string => {
      const s = value === null || value === undefined ? "" : String(value);
      return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const lines = [header.join(",")];
    for (const r of rows) {
      lines.push(
        [r.id, r.created_at, r.action_type, r.action_label, r.target_type, r.target_id, r.points, r.balance_before, r.balance_after, r.remark]
          .map(escape)
          .join(","),
      );
    }
    // BOM 让 Excel 正确识别 UTF-8；CRLF 兼容 Windows
    return `\uFEFF${lines.join("\r\n")}\r\n`;
  }

  // ---------- 收益 ----------

  async revenueSummary(): Promise<RevenueSummaryDto> {
    return this.withClient(async (client) => {
      const r = this.rec(await client.revenueSummary());
      return {
        total_sales: Number(r.total_sales ?? 0),
        track_count: Number(r.track_count ?? 0),
        by_store: Array.isArray(r.by_store)
          ? r.by_store.map((raw: unknown) => {
              const s = this.rec(raw);
              return { store_name: String(s.store_name ?? "Unknown"), sales: Number(s.sales ?? 0) };
            })
          : [],
      };
    });
  }

  async revenueTrends(params: { page?: number; page_size?: number }): Promise<RevenueTrendPageDto> {
    return this.withClient(async (client) => {
      const page = await client.revenueTrends({ page: params.page, pageSize: params.page_size });
      return {
        items: page.items.map((raw) => {
          const r = this.rec(raw);
          return {
            isrc: this.str(r.isrc),
            store_name: this.str(r.store_name),
            territory: this.str(r.territory),
            trends_for_date: this.str(r.trends_for_date),
            number_of_sales: Number(r.number_of_sales ?? 0),
            release_id: this.num(r.release_id),
          };
        }),
        page: page.page,
        page_size: page.page_size,
        total: page.total,
      };
    });
  }

  // ---------- 发行（只读） ----------

  async releases(params: { status?: string; page?: number; page_size?: number }): Promise<ReleaseSummaryPageDto> {
    return this.withClient(async (client) => {
      const page = await client.myReleases({ status: params.status, page: params.page, pageSize: params.page_size });
      return {
        items: page.items.map((raw) => {
          const r = this.rec(raw);
          return {
            id: Number(r.id ?? 0),
            title: String(r.title ?? ""),
            release_type: String(r.release_type ?? ""),
            status: String(r.status ?? ""),
            catalogue_number: this.str(r.catalogue_number),
            upc: this.str(r.upc),
            track_count: this.num(r.track_count),
            cover_url: this.str(r.cover_url),
            created_at: this.str(r.created_at),
            submitted_at: this.str(r.submitted_at),
          };
        }),
        page: page.page,
        page_size: page.page_size,
        total: page.total,
      };
    });
  }

  async releaseDetailView(releaseId: number): Promise<ReleaseDetailViewDto> {
    return this.withClient(async (client) => {
      const [detailRaw, progressRaw] = await Promise.all([
        client.releaseDetailMobile(releaseId),
        client.releaseProgress(releaseId),
      ]);
      const d = this.rec(detailRaw);
      const p = this.rec(progressRaw);
      const detail = {
        id: Number(d.id ?? releaseId),
        title: String(d.title ?? ""),
        release_type: String(d.release_type ?? ""),
        status: String(d.status ?? ""),
        catalogue_number: this.str(d.catalogue_number),
        upc: this.str(d.upc),
        cover_url: await this.resolveCoverUrl(client, this.str(d.cover_url)),
        release_date: this.str(d.release_date),
        language: this.str(d.language),
        primary_genre: this.str(d.primary_genre),
        primary_genre_display: this.str(d.primary_genre_display),
        explicit: Boolean(d.explicit),
        primary_artist: this.str(d.primary_artist),
        label: this.str(d.label),
        created_at: this.str(d.created_at),
        submitted_at: this.str(d.submitted_at),
        tracks: Array.isArray(d.tracks)
          ? d.tracks.map((raw: unknown) => {
              const t = this.rec(raw);
              return {
                track_id: this.num(t.track_id),
                track_no: this.num(t.track_no),
                disc_no: this.num(t.disc_no),
                title: String(t.title ?? ""),
                isrc: this.str(t.isrc),
                duration_ms: this.num(t.duration_ms),
                language: this.str(t.language),
                genre_code: this.str(t.genre_code),
                genre_display: this.str(t.genre_display),
              };
            })
          : [],
      };
      const steps = Array.isArray(p.steps) ? p.steps.map((s: unknown) => String(s)) : [];
      const mm = p.move_music && typeof p.move_music === "object" ? this.rec(p.move_music) : null;
      const progress = {
        release_id: Number(p.release_id ?? releaseId),
        local_status: String(p.local_status ?? detail.status),
        steps,
        current_step_index: Number(p.current_step_index ?? -1),
        failed: Boolean(p.failed),
        move_music: mm
          ? {
              configured: Boolean(mm.configured),
              external_id: this.str(mm.external_id),
              upstream_status: this.str(mm.upstream_status),
              qc_passed: this.bool(mm.qc_passed),
              qc_feedback: this.str(mm.qc_feedback),
              has_acr_alert: this.bool(mm.has_acr_alert),
              distribute_error: this.str(mm.distribute_error),
            }
          : null,
        tracks_progress: Array.isArray(p.tracks_progress)
          ? p.tracks_progress.map((raw: unknown) => {
              const t = this.rec(raw);
              return {
                track_id: this.num(t.track_id),
                track_no: this.num(t.track_no),
                title: String(t.title ?? ""),
                isrc: this.str(t.isrc),
                sync_status: this.str(t.sync_status),
              };
            })
          : [],
      };
      await this.upsertLink({
        releaseId,
        title: detail.title,
        releaseType: detail.release_type,
        status: detail.status,
        upc: detail.upc,
      });
      return { detail, progress };
    });
  }

  // ---------- 发行（草稿编辑） ----------

  async createDraft(dto: { title?: string; release_type?: string; local_source?: string }): Promise<ReleaseCreateResultDto> {
    return this.withClient(async (client) => {
      const releaseId = await client.createDraft();
      const patch: Record<string, unknown> = {};
      if (dto.title && dto.title.trim()) patch.title = dto.title.trim();
      if (dto.release_type) patch.release_type = dto.release_type;
      if (Object.keys(patch).length > 0) await client.patchRelease(releaseId, patch);
      await this.upsertLink({
        releaseId,
        title: dto.title ?? "Untitled Release",
        releaseType: dto.release_type ?? "SINGLE",
        status: "DRAFT",
        localSource: dto.local_source ?? "airtone-studio",
      });
      return { release_id: releaseId };
    });
  }

  async getDraft(releaseId: number): Promise<ReleaseDraftDto> {
    return this.withClient(async (client) => {
      const draft = this.flattenDraft(await client.getRelease(releaseId));
      await this.upsertLink({
        releaseId,
        title: draft.title,
        releaseType: draft.release_type,
        status: draft.status,
        upc: draft.upc,
      });
      return draft;
    });
  }

  async patchRelease(releaseId: number, dto: ReleasePatchDto): Promise<ReleaseDraftDto> {
    return this.withClient(async (client) => {
      const body = this.pruneUndefined(dto as Record<string, unknown>);
      if (Object.keys(body).length === 0) return this.flattenDraft(await client.getRelease(releaseId));
      return this.flattenDraft(await client.patchRelease(releaseId, body));
    });
  }

  async uploadCover(releaseId: number, file: UploadedFile): Promise<ReleaseDraftDto> {
    const mime = detectImageMime(file.buffer);
    if (!mime) {
      throw new BadRequestException({ error: "VALIDATION_FAILED", message: "封面仅支持 JPG / PNG / WEBP", detail: { filename: file.filename } });
    }
    return this.withClient(async (client) => {
      const updated = await client.uploadCover(releaseId, {
        buffer: file.buffer,
        filename: `cover.${extensionForImageMime(mime)}`,
        mimeType: mime,
      });
      return this.flattenDraft(updated);
    });
  }

  async uploadTracks(releaseId: number, files: UploadedFile[]): Promise<ReleaseDraftDto> {
    if (files.length === 0) throw new BadRequestException({ error: "VALIDATION_FAILED", message: "未收到音频文件" });

    const rejected: Array<{ filename: string; reason: string }> = [];
    for (const f of files) {
      const reason = checkWavSpec(f.buffer);
      if (reason) rejected.push({ filename: f.filename, reason });
    }
    if (rejected.length > 0) {
      throw new BadRequestException({
        error: "VALIDATION_FAILED",
        message: "音频需为 44.1kHz / 16-bit 未压缩 WAV",
        detail: { files: rejected },
      });
    }

    return this.withClient(async (client) => {
      const current = this.flattenDraft(await client.getRelease(releaseId));
      const maxTracks = distributionMaxTracks();
      if (current.tracks.length + files.length > maxTracks) {
        throw new BadRequestException({
          error: "VALIDATION_FAILED",
          message: `单张发行最多 ${maxTracks} 首曲目`,
          detail: { current: current.tracks.length, incoming: files.length, max: maxTracks },
        });
      }
      const updated = await client.uploadTracks(releaseId, files);
      return this.flattenDraft(updated);
    });
  }

  async patchTrack(releaseId: number, trackId: number, dto: TrackPatchDto): Promise<ReleaseDraftDto> {
    return this.withClient(async (client) => {
      const body: Record<string, unknown> = {};
      if (dto.title !== undefined) body.title = dto.title;
      if (dto.language !== undefined) body.language = dto.language;
      if (dto.genre_code !== undefined) body.genre_code = dto.genre_code;
      else if (dto.genre !== undefined) body.genre = dto.genre;

      if (dto.ai_declaration !== undefined) {
        // 上游 meta_data 为整体替换，先读回现值再合并，避免丢失其他键
        const current = this.flattenDraft(await client.getRelease(releaseId));
        const track = current.tracks.find((t) => t.id === trackId);
        body.meta_data = { ...(track?.meta_data ?? {}), ai_declaration: dto.ai_declaration };
      }
      if (Object.keys(body).length === 0) return this.flattenDraft(await client.getRelease(releaseId));
      return this.flattenDraft(await client.patchTrack(releaseId, trackId, body));
    });
  }

  async updateContributors(releaseId: number, trackId: number, contributors: ContributorDto[]): Promise<ReleaseDraftDto> {
    return this.withClient(async (client) =>
      this.flattenDraft(await client.updateContributors(releaseId, trackId, contributors)),
    );
  }

  async reorderTracks(releaseId: number, dto: TrackReorderDto): Promise<ReleaseDraftDto> {
    return this.withClient(async (client) => this.flattenDraft(await client.reorderTracks(releaseId, dto.tracks)));
  }

  async deleteTrack(releaseId: number, trackId: number): Promise<ReleaseDraftDto> {
    return this.withClient(async (client) => this.flattenDraft(await client.deleteTrack(releaseId, trackId)));
  }

  async qcGuard(releaseId: number): Promise<QcGuardResultDto> {
    return this.withClient(async (client) => {
      const raw = this.rec(await client.qcGuard(releaseId));
      const checks = Array.isArray(raw.checks)
        ? raw.checks.map((c: unknown) => {
            const item = this.rec(c);
            return {
              key: String(item.key ?? ""),
              label: String(item.label ?? ""),
              passed: Boolean(item.passed),
              issues: Array.isArray(item.issues) ? item.issues.map((i: unknown) => String(i)) : [],
            };
          })
        : [];
      return { ok: Boolean(raw.ok), checks };
    });
  }

  async quotaEstimate(releaseId: number): Promise<ReleaseQuotaEstimateDto> {
    return this.withClient(async (client) => {
      const [draft, { balance }] = await Promise.all([
        client.getRelease(releaseId).then((r) => this.flattenDraft(r)),
        client.quotaBalance(),
      ]);
      const trackCount = draft.tracks.length;
      const missingIsrc = draft.tracks.filter((t) => !t.isrc).length;
      const hasUpc = Boolean(draft.upc);
      const slaStoreCount = 0; // SLA 按店计费，上游默认关闭
      const total =
        QUOTA_COST_DEFAULTS.release +
        (hasUpc ? 0 : QUOTA_COST_DEFAULTS.upc_allocate) +
        missingIsrc * QUOTA_COST_DEFAULTS.isrc_allocate +
        slaStoreCount * QUOTA_COST_DEFAULTS.sla_store;
      return {
        track_count: trackCount,
        missing_isrc_count: missingIsrc,
        has_upc: hasUpc,
        sla_store_count: slaStoreCount,
        total_points: total,
        balance,
        sufficient: balance >= total,
      };
    });
  }

  async submit(releaseId: number): Promise<ReleaseSubmitResultDto> {
    return this.withClient(async (client) => {
      const raw = this.rec(await client.submitRelease(releaseId));
      const result: ReleaseSubmitResultDto = {
        message: String(raw.message ?? ""),
        status: String(raw.status ?? ""),
        remaining_quota: this.num(raw.remaining_quota),
        upc_assigned: Boolean(raw.upc_assigned),
        isrc_assigned_count: Number(raw.isrc_assigned_count ?? 0),
        next_step: this.str(raw.next_step),
      };
      try {
        const fresh = this.flattenDraft(await client.getRelease(releaseId));
        await this.upsertLink({
          releaseId,
          title: fresh.title,
          releaseType: fresh.release_type,
          status: fresh.status,
          upc: fresh.upc,
        });
      } catch (e) {
        this.logger.warn(`提交后刷新本地映射失败：${e instanceof Error ? e.message : e}`);
      }
      return result;
    });
  }

  // ---------- 目录 ----------

  async entities(params: { entity_type?: string; q?: string; limit?: number }): Promise<{ items: EntitySummaryDto[] }> {
    return this.withClient(async (client) => {
      const items = await client.listEntities({
        entityType: params.entity_type ?? "artist",
        q: params.q,
        limit: params.limit ?? 100,
      });
      return {
        items: items.map((raw) => {
          const e = this.rec(raw);
          return {
            id: Number(e.id ?? 0),
            name: String(e.name ?? ""),
            entity_type: String(e.entity_type ?? ""),
            avatar: this.str(e.avatar),
            country: this.str(e.country),
          };
        }),
      };
    });
  }

  async createEntity(dto: { name: string; entity_type: string }): Promise<EntitySummaryDto> {
    return this.withClient(async (client) => {
      const created = this.rec(await client.createEntity(dto.entity_type, dto.name));
      return {
        id: Number(created.id ?? 0),
        name: String(created.name ?? dto.name),
        entity_type: String(created.entity_type ?? dto.entity_type),
        avatar: this.str(created.avatar),
        country: this.str(created.country),
      };
    });
  }

  /**
   * 流派名录（含子流派）。
   *
   * 默认读取本地快照 `assets/genres.json`：该数据近乎静态（仅上游 sync Move Music
   * 时变化），不必每次转发上游 `/api/genres`，令牌过期时也能正常显示名称。
   * 仅当 `refresh` 为 true（供 `scripts/sync-genres.cjs` 重建快照使用）才直连上游。
   */
  async genres(params: { refresh?: boolean } = {}): Promise<{ items: GenreDto[] }> {
    if (params.refresh) {
      return this.withClient(async (client) => {
        const items = await client.listGenres();
        return { items: items.map((raw) => this.mapGenre(raw)) };
      });
    }
    return { items: this.loadGenreCatalog() };
  }

  private mapGenre(item: unknown): GenreDto {
    const g = this.rec(item);
    return {
      code: String(g.code ?? ""),
      name_en: this.str(g.name_en),
      name_zh: this.str(g.name_zh),
      parent_code: this.str(g.parent_code),
      depth: Number(g.depth ?? 0),
    };
  }

  private loadGenreCatalog(): GenreDto[] {
    if (this.genreCatalog) return this.genreCatalog;
    const file = path.resolve(__dirname, "../../../assets/genres.json");
    try {
      const parsed = JSON.parse(fs.readFileSync(file, "utf8")) as { items?: unknown };
      const raw = Array.isArray(parsed.items) ? parsed.items : [];
      this.genreCatalog = raw.map((item) => this.mapGenre(item));
      return this.genreCatalog;
    } catch (e) {
      this.logger.warn(
        `流派名录快照读取失败（${file}）：${e instanceof Error ? e.message : e}；请运行 node scripts/sync-genres.cjs 生成`,
      );
      return [];
    }
  }

  // ---------- 本地映射 ----------

  private async upsertLink(params: {
    releaseId: number;
    title?: string | null;
    releaseType?: string | null;
    status?: string | null;
    upc?: string | null;
    localSource?: string | null;
  }): Promise<void> {
    try {
      const existing = await this.linkRepo.findOne({ where: { workplace_release_id: params.releaseId } });
      const row = existing ?? this.linkRepo.create({ workplace_release_id: params.releaseId });
      if (params.title) row.title = params.title;
      if (params.releaseType) row.release_type = params.releaseType;
      if (params.status) row.status = params.status;
      if (params.upc !== undefined && params.upc !== null) row.upc = params.upc;
      if (params.localSource && !row.local_source) row.local_source = params.localSource;
      row.last_synced_at = new Date();
      await this.linkRepo.save(row);
    } catch (e) {
      // 本地映射失败不应阻断主流程
      this.logger.warn(`本地发行映射写入失败：${e instanceof Error ? e.message : e}`);
    }
  }

  // ---------- 结构归一化 ----------

  private pruneUndefined(obj: Record<string, unknown>): Record<string, unknown> {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(obj)) if (v !== undefined) out[k] = v;
    return out;
  }

  private flattenContributor(raw: unknown): ContributorDto {
    const c = this.rec(raw);
    return {
      role: String(c.role ?? ""),
      entity_type: this.str(c.entity_type),
      entity_id: this.num(c.entity_id),
      entity_name: this.str(c.entity_name),
      name: this.str(c.name),
    };
  }

  private flattenDraft(raw: unknown): ReleaseDraftDto {
    const r = this.rec(raw);
    const tracks = Array.isArray(r.tracks)
      ? r.tracks.map((rawTrack: unknown) => {
          const rt = this.rec(rawTrack);
          const t = this.rec(rt.track);
          const contributorsRaw = rt.contributors ?? t.contributors;
          return {
            id: Number(t.id ?? 0),
            disc_no: Number(rt.disc_no ?? 1),
            track_no: Number(rt.track_no ?? 0),
            title: String(t.title ?? ""),
            isrc: this.str(t.isrc),
            duration_ms: this.num(t.duration_ms),
            audio_url: this.str(t.audio_url),
            language: this.str(t.language),
            genre_code: this.str(t.genre_code),
            ai_declaration: this.str(this.rec(t.meta_data).ai_declaration),
            meta_data: this.rec(t.meta_data),
            contributors: Array.isArray(contributorsRaw) ? contributorsRaw.map((c) => this.flattenContributor(c)) : [],
          };
        })
      : [];
    return {
      id: Number(r.id ?? 0),
      title: String(r.title ?? ""),
      release_type: String(r.release_type ?? "SINGLE"),
      status: String(r.status ?? "DRAFT"),
      primary_artist_id: this.num(r.primary_artist_id),
      label_id: this.num(r.label_id),
      publisher_id: this.num(r.publisher_id),
      cover_url: this.str(r.cover_url),
      release_date: this.str(r.release_date),
      original_date: this.str(r.original_date),
      language: this.str(r.language),
      primary_genre: this.str(r.primary_genre),
      explicit: Boolean(r.explicit),
      upc: this.str(r.upc),
      catalogue_number: this.str(r.catalogue_number),
      territory: this.str(r.territory),
      countries: Array.isArray(r.countries) ? r.countries.map((c: unknown) => String(c)) : null,
      youtube_declaration: Boolean(r.youtube_declaration),
      copyright_holder: this.str(r.copyright_holder),
      content_declaration: this.num(r.content_declaration),
      youtube_cid_strategy: String(r.youtube_cid_strategy ?? "MONETIZE"),
      submitted_at: this.str(r.submitted_at),
      created_at: this.str(r.created_at),
      tracks,
    };
  }
}
