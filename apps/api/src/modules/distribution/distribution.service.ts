import { BadRequestException, HttpException, HttpStatus, Injectable, Logger, ServiceUnavailableException } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { Repository } from "typeorm";
import type {
  AssetPreviewDto,
  ContributorDto,
  DistributionDashboardSummaryDto,
  DistributionNotificationPageDto,
  DistributionProfileDto,
  DistributionProfileUpdateDto,
  DspRuleListDto,
  EntityCreateDto,
  EntityDetailDto,
  EntityUpdateDto,
  GenreDto,
  LanguageDto,
  QcGuardResultDto,
  QuotaBalanceDto,
  QuotaConsumptionDto,
  QuotaConsumptionPageDto,
  ReleaseCreateResultDto,
  ReleaseAcrViewDto,
  ReleaseDetailViewDto,
  ReleaseDraftDto,
  ReleasePatchDto,
  ReleaseProgressAcrDto,
  ReleaseProgressAcrMatchDto,
  ReleaseProgressAcrTrackDto,
  ReleaseQuotaEstimateDto,
  ReleaseStoreLinkDto,
  ReleaseSubmitResultDto,
  ReleaseSummaryDto,
  ReleaseSummaryPageDto,
  ReleaseSyncMappingDto,
  ReleaseSyncStatusDto,
  RevenueSummaryDto,
  RevenueTrendPageDto,
  TerritoryGroupDto,
  TrackPatchDto,
  TrackReorderDto,
  TracksFromWorksDto,
  WorkAssetPageDto,
  WorkplaceDeclarationEvidenceType,
  YouTubeWhitelistCreateDto,
  YouTubeWhitelistDto,
  YouTubeWhitelistIsrcOptionDto,
  YouTubeWhitelistListDto,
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
    : e.code === "NOT_FOUND" || e.status === 404 ? HttpStatus.NOT_FOUND
    : e.code === "CONFLICT" || e.status === 409 ? HttpStatus.CONFLICT
    : e.code === "PAYLOAD_TOO_LARGE" || e.status === 413 ? HttpStatus.PAYLOAD_TOO_LARGE
    : e.code === "UPSTREAM_UNAVAILABLE" || e.status === 503 ? HttpStatus.SERVICE_UNAVAILABLE
    : HttpStatus.BAD_GATEWAY;
  return new HttpException({ error: e.code, message: e.message, detail: e.detail }, status);
}

@Injectable()
export class DistributionService {
  private readonly logger = new Logger(DistributionService.name);
  /** 流派名录本地快照缓存（进程内只读一次）。 */
  private genreCatalog: GenreDto[] | null = null;
  /** 区域（国家/地区）本地快照缓存。 */
  private territoryCatalog: TerritoryGroupDto[] | null = null;
  /** 语言目录本地快照缓存。 */
  private languageCatalog: LanguageDto[] | null = null;
  /** 白名单 ISRC 选项缓存（避免每次打开页面都拉取全部发行详情）。 */
  private isrcOptionsCache: { at: number; data: YouTubeWhitelistIsrcOptionDto[] } | null = null;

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

  /** ACR 毫秒区间 [开始, 结束] 归一化。 */
  private acrRange(value: unknown): Array<number | null> | null {
    return Array.isArray(value) && value.length >= 2 ? [this.num(value[0]), this.num(value[1])] : null;
  }

  /** 上游移动端 progress.acr 已归一化命中 → DTO。 */
  private mapAcrMatch(raw: unknown): ReleaseProgressAcrMatchDto {
    const m = this.rec(raw);
    return {
      kind: this.str(m.kind) ?? "",
      title: this.str(m.title) ?? "",
      artist: this.str(m.artist) ?? "",
      album: this.str(m.album) ?? "",
      label: this.str(m.label) ?? "",
      genre: this.str(m.genre) ?? "",
      year: this.str(m.year) ?? "",
      isrc: this.str(m.isrc) ?? "",
      cover_art: this.str(m.cover_art),
      score: this.num(m.score),
      acrid: this.str(m.acrid) ?? "",
      type: this.str(m.type) ?? "",
      played_ms: this.num(m.played_ms),
      ref_ms: this.acrRange(m.ref_ms),
      sample_ms: this.acrRange(m.sample_ms),
    };
  }

  /** 上游移动端 progress.acr → DTO；无 ACR 数据时返回 null。 */
  private mapAcrPayload(raw: unknown): ReleaseProgressAcrDto | null {
    if (!raw || typeof raw !== "object") return null;
    const a = this.rec(raw);
    const tracks: ReleaseProgressAcrTrackDto[] = Array.isArray(a.tracks)
      ? a.tracks.map((item) => {
          const t = this.rec(item);
          return {
            track_id: this.num(t.track_id),
            title: this.str(t.title) ?? "",
            source: this.str(t.source) ?? "",
            alert: Boolean(t.alert),
            match_count: this.num(t.match_count) ?? 0,
            matches: Array.isArray(t.matches) ? t.matches.map((x) => this.mapAcrMatch(x)) : [],
          };
        })
      : [];
    return {
      alert: Boolean(a.alert),
      scan_id: this.num(a.scan_id),
      scan_created: this.str(a.scan_created),
      scan_modified: this.str(a.scan_modified),
      declaration: this.num(a.declaration),
      declaration_status: this.str(a.declaration_status),
      declaration_message: this.str(a.declaration_message),
      declaration_description: this.str(a.declaration_description),
      declaration_license: this.str(a.declaration_license),
      declaration_proof: this.str(a.declaration_proof),
      tracks,
    };
  }

  /** 独立 ACR 接口 → 视图 DTO（含发行标识与全量命中）。 */
  private mapAcrView(raw: unknown, fallback: { releaseId: number; title: string; status: string }): ReleaseAcrViewDto | null {
    if (!raw || typeof raw !== "object") return null;
    const base = this.mapAcrPayload(raw);
    if (!base) return null;
    const a = this.rec(raw);
    return {
      release_id: this.num(a.release_id) ?? fallback.releaseId,
      title: this.str(a.title) ?? fallback.title,
      release_status: this.str(a.release_status) ?? fallback.status,
      ...base,
    };
  }

  /** ACR 命中封面若有私有资源键，解析为可直接加载的地址。 */
  private async resolveAcrAssets(client: WorkplaceClient, acr: ReleaseAcrViewDto | null): Promise<ReleaseAcrViewDto | null> {
    if (!acr) return null;
    for (const track of acr.tracks) {
      track.matches = await Promise.all(track.matches.map(async (m) => ({
        ...m,
        cover_art: await this.resolveAssetUrl(client, m.cover_art),
      })));
    }
    return acr;
  }

  /** 资源存储值 → 浏览器可直接加载的地址：外链透传、本地 /static 补站点前缀、私有 OSS key 换签名预览地址。 */
  private async resolveAssetUrl(client: WorkplaceClient, value: string | null): Promise<string | null> {
    if (!value) return null;
    if (/^https?:\/\//i.test(value)) return value;
    if (value.startsWith("/static/")) return `${client.baseUrl}${value}`;
    try {
      return await client.assetPreviewUrl(value);
    } catch (e) {
      this.logger.warn(`资源预览地址获取失败（${value}）：${e instanceof Error ? e.message : e}`);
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

  // ---------- 资料 / 仪表盘 / 通知 / YouTube 白名单 ----------

  private mapProfile(me: { id: number; email: string; nickname: string | null; role: string; releaseQuota: number; distributionQuota: number }): DistributionProfileDto {
    return {
      id: me.id,
      email: me.email,
      nickname: me.nickname,
      role: me.role,
      release_quota: me.releaseQuota,
      distribution_quota: me.distributionQuota,
    };
  }

  async profile(): Promise<DistributionProfileDto> {
    return this.withClient(async (client) => this.mapProfile(await client.me()));
  }

  async updateProfile(payload: DistributionProfileUpdateDto): Promise<DistributionProfileDto> {
    return this.withClient(async (client) => {
      await client.updateProfile({ nickname: payload.nickname });
      const me = await client.me();
      // 本地会话里缓存的昵称同步更新，避免账号页显示旧值
      await this.session.updateNickname(me.nickname);
      return this.mapProfile(me);
    });
  }

  async dashboardSummary(): Promise<DistributionDashboardSummaryDto> {
    return this.withClient(async (client) => {
      const r = this.rec(await client.dashboardSummary());
      const rawCounts = this.rec(r.release_counts);
      const releaseCounts: Record<string, number> = {};
      for (const [key, value] of Object.entries(rawCounts)) {
        if (typeof value === "number") releaseCounts[key] = value;
      }
      return {
        release_quota: Number(r.release_quota ?? 0),
        own_tracks: Number(r.own_tracks ?? 0),
        active_releases: Number(r.active_releases ?? 0),
        published_releases: Number(r.published_releases ?? 0),
        release_counts: releaseCounts,
        total_sales: Number(r.total_sales ?? 0),
        recent_releases: Array.isArray(r.recent_releases)
          ? r.recent_releases.map((raw: unknown) => this.mapReleaseSummary(raw))
          : [],
      };
    });
  }

  async notifications(params: { page?: number; page_size?: number }): Promise<DistributionNotificationPageDto> {
    return this.withClient(async (client) => {
      const page = await client.notifications({ page: params.page, pageSize: params.page_size });
      return {
        items: page.items.map((raw) => {
          const r = this.rec(raw);
          return {
            id: Number(r.id ?? 0),
            type: String(r.type ?? "info"),
            title: String(r.title ?? ""),
            body: this.str(r.body),
            release_id: this.num(r.release_id),
            created_at: this.str(r.created_at),
          };
        }),
        page: page.page,
        page_size: page.page_size,
        total: page.total,
      };
    });
  }

  private mapWhitelist(raw: unknown): YouTubeWhitelistDto {
    const r = this.rec(raw);
    return {
      id: Number(r.id ?? 0),
      track_id: this.num(r.track_id),
      isrc: String(r.isrc ?? ""),
      video_url: String(r.video_url ?? ""),
      video_id: this.str(r.video_id),
      remote_request_id: this.str(r.remote_request_id),
      status: String(r.status ?? ""),
      remote_status: this.str(r.remote_status),
      approval_needed: this.bool(r.approval_needed),
      approval_status: this.str(r.approval_status),
      rejection_reason: this.str(r.rejection_reason),
      created_at: this.str(r.created_at),
      updated_at: this.str(r.updated_at),
      track_title: this.str(r.track_title),
    };
  }

  async youtubeWhitelist(): Promise<YouTubeWhitelistListDto> {
    return this.withClient(async (client) => {
      const res = await client.youtubeWhitelist();
      return { items: res.items.map((raw) => this.mapWhitelist(raw)), count: res.count };
    });
  }

  /** 可选 ISRC：从最近 20 个发行详情中提取已分配 ISRC 的曲目，5 分钟内复用缓存。 */
  async whitelistIsrcOptions(): Promise<YouTubeWhitelistIsrcOptionDto[]> {
    const TTL = 5 * 60 * 1000;
    if (this.isrcOptionsCache && Date.now() - this.isrcOptionsCache.at < TTL) {
      return this.isrcOptionsCache.data;
    }
    return this.withClient(async (client) => {
      const list = await client.myReleases({ page: 1, pageSize: 20 });
      const details = await Promise.all(
        list.items.map(async (raw) => {
          const id = Number(this.rec(raw).id ?? 0);
          if (!id) return null;
          try { return await client.releaseDetailMobile(id); }
          catch { return null; }
        }),
      );
      const map = new Map<string, YouTubeWhitelistIsrcOptionDto>();
      for (const raw of details) {
        if (!raw) continue;
        const r = this.rec(raw);
        const tracks = Array.isArray(r.tracks) ? r.tracks : [];
        for (const item of tracks) {
          const t = this.rec(item);
          const isrc = String(t.isrc ?? "").trim().toUpperCase();
          if (!isrc || map.has(isrc)) continue;
          map.set(isrc, { isrc, title: String(t.title ?? ""), release_id: Number(r.id ?? 0) });
        }
      }
      const data = [...map.values()];
      this.isrcOptionsCache = { at: Date.now(), data };
      return data;
    });
  }

  async createYoutubeWhitelist(payload: YouTubeWhitelistCreateDto): Promise<{ ok: boolean }> {
    return this.withClient(async (client) => {
      await client.createYoutubeWhitelist({ videoUrl: payload.video_url, isrc: payload.isrc });
      return { ok: true };
    });
  }

  async refreshYoutubeWhitelist(id: number): Promise<{ ok: boolean }> {
    return this.withClient(async (client) => {
      await client.refreshYoutubeWhitelist(id);
      return { ok: true };
    });
  }

  // ---------- 发行（只读） ----------

  private mapReleaseSummary(raw: unknown): ReleaseSummaryDto {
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
      release_date: this.str(r.release_date),
      acr_alert: this.bool(r.acr_alert),
      created_at: this.str(r.created_at),
      submitted_at: this.str(r.submitted_at),
    };
  }

  async releases(params: { status?: string; acr_alert?: boolean; q?: string; page?: number; page_size?: number }): Promise<ReleaseSummaryPageDto> {
    return this.withClient(async (client) => {
      const keyword = (params.q ?? "").trim().toLowerCase();
      if (!keyword) {
        const page = await client.myReleases({
          status: params.status,
          acrAlert: params.acr_alert,
          page: params.page,
          pageSize: params.page_size,
        });
        return {
          items: page.items.map((raw) => this.mapReleaseSummary(raw)),
          page: page.page,
          page_size: page.page_size,
          total: page.total,
        };
      }

      // 上游移动列表不支持关键词检索：按状态拉取分页后本地过滤（安全上限 10 页 / 1000 条）
      const PAGE_SIZE = 100;
      const MAX_PAGES = 10;
      const pageSize = params.page_size ?? 20;
      const pageNo = params.page ?? 1;
      const matched: ReleaseSummaryDto[] = [];
      for (let p = 1; p <= MAX_PAGES; p += 1) {
        const res = await client.myReleases({ status: params.status, acrAlert: params.acr_alert, page: p, pageSize: PAGE_SIZE });
        for (const raw of res.items) {
          const item = this.mapReleaseSummary(raw);
          const haystack = [item.title, item.upc, item.catalogue_number].filter(Boolean).join(" ").toLowerCase();
          if (haystack.includes(keyword)) matched.push(item);
        }
        if (res.items.length === 0 || matched.length >= res.total || res.items.length < PAGE_SIZE) break;
      }
      const start = (pageNo - 1) * pageSize;
      return {
        items: matched.slice(start, start + pageSize),
        page: pageNo,
        page_size: pageSize,
        total: matched.length,
      };
    });
  }

  /** 上游 store key → 展示名称（对齐上游 mm_store_links.STORE_LABELS）。 */
  private static readonly STORE_LABELS: Record<string, string> = {
    traxsource: "Traxsource",
    spotify: "Spotify",
    beatport: "Beatport",
    deezer: "Deezer",
    "amazon-music": "Amazon Music",
    "apple-music": "Apple Music",
    youtube: "YouTube",
    tidal: "Tidal",
  };

  private static readonly STORE_ORDER = Object.keys(DistributionService.STORE_LABELS);

  /** 生成主流平台已发行链接：store_urls 优先，缺失时用 Spotify / Deezer 专辑 ID 兜底。 */
  private buildStoreLinks(mmRaw: unknown): ReleaseStoreLinkDto[] {
    const mm = this.rec(mmRaw);
    const urls = new Map<string, string>();
    const raw = mm.store_urls;
    const pairs: Array<[unknown, unknown]> = Array.isArray(raw)
      ? raw.map((item) => {
          const it = this.rec(item);
          return [it.store_name, it.url];
        })
      : raw && typeof raw === "object"
        ? Object.entries(raw as Record<string, unknown>)
        : [];
    for (const [storeRaw, urlRaw] of pairs) {
      const store = String(storeRaw ?? "").trim().toLowerCase();
      const url = String(urlRaw ?? "").trim();
      if (!store || !url || urls.has(store)) continue;
      if (!/^https?:\/\//i.test(url)) continue;
      urls.set(store, url);
    }
    const links: ReleaseStoreLinkDto[] = [...urls].map(([store, url]) => ({
      store,
      label: DistributionService.STORE_LABELS[store] ?? store,
      url,
    }));
    const spotifyId = String(mm.spotify_id ?? "").trim();
    if (!urls.has("spotify") && /^[A-Za-z0-9]+$/.test(spotifyId)) {
      links.push({ store: "spotify", label: DistributionService.STORE_LABELS.spotify ?? "Spotify", url: `https://open.spotify.com/album/${spotifyId}` });
    }
    const deezerId = String(mm.deezer_id ?? "").trim();
    if (!urls.has("deezer") && /^\d+$/.test(deezerId)) {
      links.push({ store: "deezer", label: DistributionService.STORE_LABELS.deezer ?? "Deezer", url: `https://www.deezer.com/album/${deezerId}` });
    }
    return links.sort(
      (a, b) =>
        (DistributionService.STORE_ORDER.indexOf(a.store) + 1 || DistributionService.STORE_ORDER.length + 1) -
        (DistributionService.STORE_ORDER.indexOf(b.store) + 1 || DistributionService.STORE_ORDER.length + 1),
    );
  }

  async releaseDetailView(releaseId: number): Promise<ReleaseDetailViewDto> {
    return this.withClient(async (client) => {
      const [detailRaw, progressRaw, acrRaw, syncRaw] = await Promise.all([
        client.releaseDetailMobile(releaseId),
        client.releaseProgress(releaseId),
        // 独立 ACR 接口为新增能力，旧版服务端缺失时降级为无 ACR 明细。
        client.releaseAcr(releaseId).catch(() => null),
        // review_notes.reason（ACR 告警原因）来自 sync-status。
        client.syncStatus(releaseId).catch(() => null),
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
        cover_url: await this.resolveAssetUrl(client, this.str(d.cover_url)),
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
        acr: this.mapAcrPayload(p.acr),
      };
      await this.upsertLink({
        releaseId,
        title: detail.title,
        releaseType: detail.release_type,
        status: detail.status,
        upc: detail.upc,
      });
      const reviewNotes = this.rec(this.rec(syncRaw).review_notes);
      // 与上游 _extract_release_move_music_meta 保持一致：兼容旧字段 stores。
      const rawStores = Array.isArray(reviewNotes.move_music_stores)
        ? reviewNotes.move_music_stores
        : Array.isArray(reviewNotes.stores)
          ? reviewNotes.stores
          : [];
      return {
        detail,
        progress,
        stores: rawStores.map((s) => String(s ?? "").trim()).filter(Boolean),
        store_links: this.buildStoreLinks(reviewNotes.move_music_status),
        acr: await this.resolveAcrAssets(client, this.mapAcrView(acrRaw, { releaseId, title: detail.title, status: detail.status })),
        acr_reason: this.str(reviewNotes.reason),
      };
    });
  }

  /** 独立 ACR 告警详情（含全量命中明细）。 */
  async releaseAcr(releaseId: number): Promise<ReleaseAcrViewDto | null> {
    return this.withClient(async (client) => {
      const raw = await client.releaseAcr(releaseId);
      return this.resolveAcrAssets(client, this.mapAcrView(raw, { releaseId, title: "", status: "" }));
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
      const draft = await this.flattenDraftWithAssets(client, await client.getRelease(releaseId));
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
      if (Object.keys(body).length === 0) return this.flattenDraftWithAssets(client, await client.getRelease(releaseId));
      return this.flattenDraftWithAssets(client, await client.patchRelease(releaseId, body));
    });
  }

  async uploadCover(releaseId: number, file: UploadedFile): Promise<ReleaseDraftDto> {
    const mime = detectImageMime(file.buffer);
    if (!mime) {
      throw new BadRequestException({ error: "VALIDATION_FAILED", message: "封面仅支持 JPG / PNG / WEBP", detail: { filename: file.filename } });
    }
    return this.withClient(async (client) => {
      const filename = `cover.${extensionForImageMime(mime)}`;
      // 优先 OSS 直传（不受上游网关 ~1MB 请求体限制）；上游未启用 OSS 时回退普通上传。
      try {
        const { uploadUrl, key } = await client.coverPresign(releaseId, { filename, mimeType: mime });
        if (!uploadUrl || !key) throw new WorkplaceError("UPSTREAM_ERROR", "上游未返回封面 OSS 预签名地址");
        await client.putSignedObject(uploadUrl, file.buffer, mime);
        return this.flattenDraftWithAssets(client, await client.coverConfirm(releaseId, key));
      } catch (e) {
        if (!this.shouldFallbackToDirectUpload(e)) throw e;
        this.logger.warn(`封面 OSS 直传不可用，回退普通上传：${e instanceof Error ? e.message : e}`);
      }
      const updated = await client.uploadCover(releaseId, {
        buffer: file.buffer,
        filename,
        mimeType: mime,
      });
      return this.flattenDraftWithAssets(client, updated);
    });
  }

  /** 上游未启用 OSS（400/404）时回退到普通上传。 */
  private shouldFallbackToDirectUpload(e: unknown): boolean {
    if (!(e instanceof WorkplaceError)) return false;
    if (e.status === 404) return true;
    return e.status === 400 && /oss|storage/i.test(e.message ?? "");
  }

  /**
   * 上传内容版权声明的证据文件（对齐上游 `POST /api/release/{id}/declaration-evidence`）。
   *
   * - `license`：声明选项 4，仅 PDF。
   * - `proof_of_purchase`：声明选项 5，PDF / JPG / PNG。
   */
  async uploadDeclarationEvidence(
    releaseId: number,
    evidenceType: WorkplaceDeclarationEvidenceType,
    file: UploadedFile,
  ): Promise<ReleaseDraftDto> {
    const isPdf = file.buffer.length >= 5 && file.buffer.toString("ascii", 0, 5) === "%PDF-";
    const imageMime = detectImageMime(file.buffer);
    let mimeType: string;
    if (evidenceType === "license") {
      if (!isPdf) {
        throw new BadRequestException({
          error: "VALIDATION_FAILED",
          message: "授权文件（license）仅支持 PDF",
          detail: { filename: file.filename },
        });
      }
      mimeType = "application/pdf";
    } else if (isPdf) {
      mimeType = "application/pdf";
    } else if (imageMime === "image/jpeg" || imageMime === "image/png") {
      mimeType = imageMime;
    } else {
      throw new BadRequestException({
        error: "VALIDATION_FAILED",
        message: "购买证明（proof_of_purchase）仅支持 PDF / JPG / PNG",
        detail: { filename: file.filename },
      });
    }
    const ext = mimeType === "application/pdf" ? "pdf" : mimeType === "image/png" ? "png" : "jpg";
    const filename = `declaration_${evidenceType}.${ext}`;
    return this.withClient(async (client) => {
      // 优先 OSS 直传；上游未配置/未启用 OSS 时回退 multipart 上传。
      try {
        const { uploadUrl, key } = await client.evidencePresign(releaseId, { evidenceType, filename, mimeType });
        if (!uploadUrl || !key) throw new WorkplaceError("UPSTREAM_ERROR", "上游未返回声明证据预签名地址");
        await client.putSignedObject(uploadUrl, file.buffer, mimeType);
        return this.flattenDraftWithAssets(client, await client.evidenceConfirm(releaseId, { evidenceType, key }));
      } catch (e) {
        if (!this.shouldFallbackToDirectUpload(e)) throw e;
        this.logger.warn(`声明证据 OSS 直传不可用，回退普通上传：${e instanceof Error ? e.message : e}`);
      }
      const updated = await client.uploadDeclarationEvidence(releaseId, evidenceType, {
        buffer: file.buffer,
        filename,
        mimeType,
      });
      return this.flattenDraftWithAssets(client, updated);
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
      const current = await this.flattenDraftWithAssets(client, await client.getRelease(releaseId));
      const maxTracks = distributionMaxTracks();
      if (current.tracks.length + files.length > maxTracks) {
        throw new BadRequestException({
          error: "VALIDATION_FAILED",
          message: `单张发行最多 ${maxTracks} 首曲目`,
          detail: { current: current.tracks.length, incoming: files.length, max: maxTracks },
        });
      }
      // 优先逐曲 OSS 分片直传；上游未启用 OSS 时回退批量 multipart 上传。
      let last: Record<string, unknown> | null = null;
      let uploaded = 0;
      for (; uploaded < files.length; uploaded += 1) {
        const result = await this.uploadTrackViaOss(client, releaseId, files[uploaded]!);
        if (!result) break;
        last = result;
      }
      if (uploaded < files.length) {
        last = await client.uploadTracks(releaseId, files.slice(uploaded));
      }
      return this.flattenDraftWithAssets(client, last ?? (await client.getRelease(releaseId)));
    });
  }

  /**
   * 单曲音频 OSS 分片直传（创建会话 → 逐片预签名 PUT → complete）。
   * 上游未启用 OSS 或接口不可用时返回 null，由调用方回退普通上传。
   */
  private async uploadTrackViaOss(client: WorkplaceClient, releaseId: number, file: UploadedFile, trackId?: number): Promise<Record<string, unknown> | null> {
    let sessionId: string | null = null;
    try {
      const session = await client.createAudioSession(releaseId, { filename: file.filename, trackId });
      sessionId = String(session.session_id ?? "");
      const mode = String(session.mode ?? "");
      const uploadId = String(session.upload_id ?? "");
      const partSize = Number(session.part_size ?? 0);
      if (mode !== "oss" || !sessionId || !uploadId || !Number.isFinite(partSize) || partSize <= 0) {
        if (sessionId) await client.abortAudioSession(releaseId, sessionId).catch(() => {});
        return null;
      }
      const totalParts = Math.max(1, Math.ceil(file.buffer.length / partSize));
      for (let partNo = 1; partNo <= totalParts; partNo += 1) {
        const start = (partNo - 1) * partSize;
        const end = Math.min(start + partSize, file.buffer.length);
        const uploadUrl = await client.presignAudioPart(releaseId, sessionId, partNo);
        if (!uploadUrl) throw new WorkplaceError("UPSTREAM_ERROR", "上游未返回音频分片上传地址");
        await client.putSignedObject(uploadUrl, file.buffer.subarray(start, end), "application/octet-stream");
      }
      return await client.completeAudioSession(releaseId, sessionId);
    } catch (e) {
      if (sessionId) await client.abortAudioSession(releaseId, sessionId).catch(() => {});
      if (this.shouldFallbackToDirectUpload(e)) return null;
      throw e;
    }
  }

  async patchTrack(releaseId: number, trackId: number, dto: TrackPatchDto): Promise<ReleaseDraftDto> {
    return this.withClient(async (client) => {
      const body: Record<string, unknown> = {};
      if (dto.title !== undefined) body.title = dto.title;
      if (dto.language !== undefined) body.language = dto.language;
      if (dto.genre_code !== undefined) body.genre_code = dto.genre_code;
      else if (dto.genre !== undefined) body.genre = dto.genre;
      if (dto.keywords !== undefined) body.keywords = dto.keywords;
      if (dto.caption !== undefined) body.caption = dto.caption;
      // ISRC 由上游做归一化、重复校验与「系统分配锁定」校验；空字符串表示清空。
      if (dto.isrc !== undefined) body.isrc = dto.isrc;

      if (dto.meta_data !== undefined || dto.ai_declaration !== undefined) {
        // 上游 meta_data 为整体替换，先读回现值再合并，避免丢失其他键
        const current = await this.flattenDraftWithAssets(client, await client.getRelease(releaseId));
        const track = current.tracks.find((t) => t.id === trackId);
        const merged: Record<string, unknown> = { ...(track?.meta_data ?? {}), ...(dto.meta_data ?? {}) };
        if (dto.ai_declaration !== undefined) merged.ai_declaration = dto.ai_declaration;
        body.meta_data = merged;
      }
      if (Object.keys(body).length === 0) return this.flattenDraftWithAssets(client, await client.getRelease(releaseId));
      return this.flattenDraftWithAssets(client, await client.patchTrack(releaseId, trackId, body));
    });
  }

  async updateContributors(releaseId: number, trackId: number, contributors: ContributorDto[]): Promise<ReleaseDraftDto> {
    return this.withClient(async (client) =>
      this.flattenDraftWithAssets(client, await client.updateContributors(releaseId, trackId, contributors)),
    );
  }

  async applyContributorsToAll(releaseId: number, contributors: ContributorDto[]): Promise<ReleaseDraftDto> {
    return this.withClient(async (client) =>
      this.flattenDraftWithAssets(client, await client.applyContributorsToAll(releaseId, contributors)),
    );
  }

  /** 为单首曲目上传音频（对齐上游 track audio 接口）。 */
  async uploadTrackAudio(releaseId: number, trackId: number, file: UploadedFile): Promise<ReleaseDraftDto> {
    const reason = checkWavSpec(file.buffer);
    if (reason) {
      throw new BadRequestException({
        error: "VALIDATION_FAILED",
        message: "音频需为 44.1kHz / 16-bit 未压缩 WAV",
        detail: { files: [{ filename: file.filename, reason }] },
      });
    }
    return this.withClient(async (client) => {
      // 优先 OSS 分片直传（指定 track_id 覆盖该曲音频）；不可用时回退普通上传。
      const updated = (await this.uploadTrackViaOss(client, releaseId, file, trackId))
        ?? (await client.uploadTrackAudio(releaseId, trackId, file));
      return this.flattenDraftWithAssets(client, updated);
    });
  }

  async reorderTracks(releaseId: number, dto: TrackReorderDto): Promise<ReleaseDraftDto> {
    return this.withClient(async (client) => this.flattenDraftWithAssets(client, await client.reorderTracks(releaseId, dto.tracks)));
  }

  async deleteTrack(releaseId: number, trackId: number): Promise<ReleaseDraftDto> {
    return this.withClient(async (client) => this.flattenDraftWithAssets(client, await client.deleteTrack(releaseId, trackId)));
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
        client.getRelease(releaseId).then((r) => this.flattenDraftWithAssets(client, r)),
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
        const fresh = await this.flattenDraftWithAssets(client, await client.getRelease(releaseId));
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

  // ---------- 备选作品 / 分销同步 ----------

  /** 备选作品（主站已同步的作品资产），供「从备选作品添加曲目」弹窗使用。 */
  async works(params: {
    page?: number;
    page_size?: number;
    keyword?: string;
    status?: string;
    has_content?: boolean;
  }): Promise<WorkAssetPageDto> {
    return this.withClient(async (client) => {
      const res = await client.listWorks({
        page: params.page,
        pageSize: params.page_size,
        keyword: params.keyword,
        status: params.status,
        hasContent: params.has_content,
      });
      return {
        items: await Promise.all(res.items.map(async (raw) => {
          const w = this.rec(raw);
          return {
            id: Number(w.id ?? 0),
            main_work_id: this.num(w.main_work_id),
            title: String(w.title ?? ""),
            work_type: this.str(w.work_type),
            status: this.str(w.status),
            isrc: this.str(w.isrc),
            language: this.str(w.language),
            duration_seconds: this.num(w.duration_seconds),
            genre_primary_code: this.str(w.genre_primary_code),
            has_content: Boolean(w.has_content),
            cover_url: await this.resolveAssetUrl(client, this.str(w.cover_url)),
          };
        })),
        page: res.page,
        page_size: res.page_size,
        total: res.total,
        total_pages: res.total_pages,
      };
    });
  }

  /** 从备选作品添加曲目（仅 DRAFT/FIX_REQUIRED 可编辑）。 */
  async addTracksFromWorks(releaseId: number, dto: TracksFromWorksDto): Promise<ReleaseDraftDto> {
    return this.withClient(async (client) => {
      const current = await this.flattenDraftWithAssets(client, await client.getRelease(releaseId));
      const maxTracks = distributionMaxTracks();
      if (current.tracks.length + dto.work_asset_ids.length > maxTracks) {
        throw new BadRequestException({
          error: "VALIDATION_FAILED",
          message: `单张发行最多 ${maxTracks} 首曲目`,
          detail: { current: current.tracks.length, incoming: dto.work_asset_ids.length, max: maxTracks },
        });
      }
      return this.flattenDraftWithAssets(client, await client.addTracksFromWorks(releaseId, dto.work_asset_ids));
    });
  }

  /** 分销同步状态：发行 / 曲目 / 实体在 Move Music 侧的同步情况。 */
  async syncStatus(releaseId: number): Promise<ReleaseSyncStatusDto> {
    return this.withClient(async (client) => {
      const raw = this.rec(await client.syncStatus(releaseId));
      const release = this.rec(raw.release);
      const jobRaw = raw.sync_job && typeof raw.sync_job === "object" ? this.rec(raw.sync_job) : null;
      const reviewNotes = raw.review_notes && typeof raw.review_notes === "object" ? (raw.review_notes as Record<string, unknown>) : {};
      const mapList = (v: unknown): ReleaseSyncMappingDto[] =>
        Array.isArray(v)
          ? v.map((item) => {
              const m = this.rec(item);
              return {
                local_id: Number(m.local_id ?? 0),
                external_id: this.str(m.external_id),
                external_type: this.str(m.external_type),
                sync_status: this.str(m.sync_status),
                last_synced_at: this.str(m.last_synced_at),
              };
            })
          : [];
      return {
        release_status: String(raw.release_status ?? ""),
        review_notes: reviewNotes,
        move_music_configured: Boolean(raw.move_music_configured),
        release: {
          external_id: this.str(release.external_id),
          sync_status: this.str(release.sync_status),
          last_synced_at: this.str(release.last_synced_at),
          last_error: this.str(release.last_error),
        },
        tracks: mapList(raw.tracks),
        entities: mapList(raw.entities),
        sync_job: jobRaw
          ? {
              id: this.num(jobRaw.id),
              status: this.str(jobRaw.status),
              started_at: this.str(jobRaw.started_at),
              finished_at: this.str(jobRaw.finished_at),
              retry_count: this.num(jobRaw.retry_count),
            }
          : null,
      };
    });
  }

  /** 私有资源签名预览地址（试听 / 预览用）。 */
  async assetPreview(key: string): Promise<AssetPreviewDto> {
    return this.withClient(async (client) => ({ url: await this.resolveAssetUrl(client, key) }));
  }

  // ---------- 目录 ----------

  /** 上游实体 dict → 前端视图（含头像可加载地址）。 */
  private async mapEntity(client: WorkplaceClient, raw: unknown): Promise<EntityDetailDto> {
    const e = this.rec(raw);
    const ownerId = this.num(e.owner_id);
    const avatar = this.str(e.avatar);
    const mmRaw = e.move_music && typeof e.move_music === "object" ? this.rec(e.move_music) : null;
    return {
      id: Number(e.id ?? 0),
      name: String(e.name ?? ""),
      entity_type: String(e.entity_type ?? "").toLowerCase(),
      avatar,
      avatar_url: await this.resolveAssetUrl(client, avatar),
      country: this.str(e.country),
      owner_id: ownerId,
      is_global: ownerId === null,
      notes: e.notes && typeof e.notes === "object" ? (e.notes as Record<string, unknown>) : null,
      canonical_id: this.num(e.canonical_id),
      canonical_name: this.str(e.canonical_name),
      external_profiles: Array.isArray(e.external_profiles)
        ? e.external_profiles.map((rawProfile: unknown) => {
            const p = this.rec(rawProfile);
            return {
              platform: String(p.platform ?? ""),
              external_id: this.str(p.external_id),
              url: this.str(p.url),
              verified_at: this.str(p.verified_at),
            };
          })
        : [],
      move_music: mmRaw
        ? {
            external_id: this.str(mmRaw.external_id),
            sync_status: this.str(mmRaw.sync_status),
            last_synced_at: this.str(mmRaw.last_synced_at),
          }
        : null,
    };
  }

  async entities(params: { entity_type?: string; q?: string; limit?: number }): Promise<{ items: EntityDetailDto[] }> {
    return this.withClient(async (client) => {
      const items = await client.listEntities({
        entityType: params.entity_type ?? "artist",
        q: params.q,
        limit: params.limit ?? 100,
      });
      return { items: await Promise.all(items.map((raw) => this.mapEntity(client, raw))) };
    });
  }

  async entityDetail(entityId: number): Promise<EntityDetailDto> {
    return this.withClient(async (client) => this.mapEntity(client, await client.getEntity(entityId)));
  }

  async createEntity(dto: EntityCreateDto): Promise<EntityDetailDto> {
    return this.withClient(async (client) => {
      const created = await client.createEntity(dto.entity_type, {
        name: dto.name,
        country: dto.country ?? null,
        notes: dto.notes ?? null,
      });
      // 新建后自动同步至 MMD；厂牌必须先上传 Logo（图片）才能同步，
      // 因此厂牌在此跳过，待 avatar 上传接口触发同步。
      if (dto.entity_type === "label") return this.mapEntity(client, created);
      return this.mapEntity(client, await this.autoSyncEntity(client, created));
    });
  }

  /**
   * 实体自动同步至 Move Music（MMD）。
   * 失败不阻断主流程（创建/上传头像仍应成功），仅记录日志，由前端列表展示同步状态。
   */
  private async autoSyncEntity(client: WorkplaceClient, raw: unknown): Promise<unknown> {
    const entity = this.rec(raw);
    const entityId = this.num(entity.id);
    if (!entityId) return raw;
    const mm = entity.move_music && typeof entity.move_music === "object" ? this.rec(entity.move_music) : null;
    if (mm && this.str(mm.external_id)) return raw;
    try {
      await client.syncEntity(entityId, { force: false });
      return await client.getEntity(entityId);
    } catch (e) {
      this.logger.warn(`实体 ${entityId} 自动同步失败：${e instanceof Error ? e.message : String(e)}`);
      return raw;
    }
  }

  async updateEntity(entityId: number, dto: EntityUpdateDto): Promise<EntityDetailDto> {
    return this.withClient(async (client) => {
      const updated = await client.updateEntity(entityId, {
        name: dto.name,
        country: dto.country ?? null,
        notes: dto.notes ?? null,
      });
      return this.mapEntity(client, updated);
    });
  }

  async deleteEntity(entityId: number): Promise<{ deleted: boolean }> {
    return this.withClient(async (client) => {
      await client.deleteEntity(entityId);
      return { deleted: true };
    });
  }

  /** 触发实体向 Move Music（发行侧）同步，成功后回读最新实体视图。 */
  async syncEntity(entityId: number, force = false): Promise<EntityDetailDto> {
    return this.withClient(async (client) => {
      await client.syncEntity(entityId, { force });
      return this.mapEntity(client, await client.getEntity(entityId));
    });
  }

  async uploadEntityAvatar(entityId: number, file: UploadedFile): Promise<EntityDetailDto> {
    const mime = detectImageMime(file.buffer);
    if (!mime) {
      throw new BadRequestException({ error: "VALIDATION_FAILED", message: "头像仅支持 JPG / PNG / WEBP", detail: { filename: file.filename } });
    }
    return this.withClient(async (client) => {
      await client.uploadEntityAvatar(entityId, {
        buffer: file.buffer,
        filename: `avatar.${extensionForImageMime(mime)}`,
        mimeType: mime,
      });
      // 厂牌上传 Logo 后自动同步至 MMD（其他未同步实体同样适用）
      const entity = await client.getEntity(entityId);
      return this.mapEntity(client, await this.autoSyncEntity(client, entity));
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

  /**
   * 区域（国家/地区）分组名录。
   *
   * 与流派一致：数据近乎静态（对齐上游 `/static/territories.json`），读本地快照，
   * 令牌过期时也能正常渲染发行区域选择。
   */
  territories(): { items: TerritoryGroupDto[] } {
    return { items: this.loadTerritoryCatalog() };
  }

  /** 语言目录（对齐上游 `/static/languages.json`）。 */
  languages(): { items: LanguageDto[] } {
    return { items: this.loadLanguageCatalog() };
  }

  /** DSP 上架门店规则（直连上游，随 Move Music 门店同步变化）。 */
  async dspRules(): Promise<DspRuleListDto> {
    return this.withClient(async (client) => {
      const { items, slaCost } = await client.listDspRules();
      return {
        items: items.map((raw) => {
          const r = this.rec(raw);
          return {
            store_id: String(r.store_id ?? "").trim(),
            dsp_name: String(r.dsp_name ?? ""),
            availability: this.str(r.availability),
            rule_type: this.str(r.rule_type),
            rule_detail: this.str(r.rule_detail),
            is_mandatory: Boolean(r.is_mandatory),
            is_selectable: Boolean(r.is_selectable),
            is_conditional: Boolean(r.is_conditional),
            is_sla_plan: Boolean(r.is_sla_plan),
            is_bulk_route: Boolean(r.is_bulk_route),
            is_upcoming: Boolean(r.is_upcoming),
          };
        }),
        sla_cost: slaCost,
      };
    });
  }

  private loadTerritoryCatalog(): TerritoryGroupDto[] {
    if (this.territoryCatalog) return this.territoryCatalog;
    const file = path.resolve(__dirname, "../../../assets/territories.json");
    try {
      const raw = JSON.parse(fs.readFileSync(file, "utf8")) as unknown;
      const groups = Array.isArray(raw) ? raw : [];
      this.territoryCatalog = groups.map((item) => {
        const g = this.rec(item);
        const countries = Array.isArray(g.countries) ? g.countries : [];
        return {
          continent: String(g.continent ?? ""),
          countries: countries.map((c: unknown) => {
            const country = this.rec(c);
            return { code: String(country.code ?? ""), name: String(country.name ?? "") };
          }),
        };
      });
      return this.territoryCatalog;
    } catch (e) {
      this.logger.warn(`区域名录快照读取失败（${file}）：${e instanceof Error ? e.message : e}`);
      return [];
    }
  }

  private loadLanguageCatalog(): LanguageDto[] {
    if (this.languageCatalog) return this.languageCatalog;
    const file = path.resolve(__dirname, "../../../assets/languages.json");
    try {
      const raw = JSON.parse(fs.readFileSync(file, "utf8")) as unknown;
      const langs = Array.isArray(raw) ? raw : [];
      this.languageCatalog = langs.map((item) => {
        const l = this.rec(item);
        return {
          code: String(l.code ?? ""),
          name_en: this.str(l.name_en),
          name_zh: this.str(l.name_zh),
        };
      });
      return this.languageCatalog;
    } catch (e) {
      this.logger.warn(`语言目录快照读取失败（${file}）：${e instanceof Error ? e.message : e}`);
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

  /** flattenDraft + 将封面等私有资源键解析为浏览器可直接加载的地址。 */
  private async flattenDraftWithAssets(client: WorkplaceClient, raw: unknown): Promise<ReleaseDraftDto> {
    const draft = this.flattenDraft(raw);
    draft.cover_url = await this.resolveAssetUrl(client, draft.cover_url);
    return draft;
  }

  private flattenDraft(raw: unknown): ReleaseDraftDto {
    const r = this.rec(raw);
    const tracks = Array.isArray(r.tracks)
      ? r.tracks.map((rawTrack: unknown) => {
          const rt = this.rec(rawTrack);
          const t = this.rec(rt.track);
          const md = this.rec(t.meta_data);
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
            subgenre_code: this.str(md.subgenre_code),
            keywords: this.str(t.keywords),
            caption: this.str(t.caption),
            ai_declaration: this.str(md.ai_declaration),
            explicit: Boolean(md.explicit),
            album_only: Boolean(md.album_only),
            mix_name: this.str(md.mix_name),
            meta_data: md,
            contributors: Array.isArray(contributorsRaw) ? contributorsRaw.map((c) => this.flattenContributor(c)) : [],
          };
        })
      : [];
    const moveMusic = this.rec(r.move_music_meta);
    const contributorList = Array.isArray(r.contributors) ? r.contributors : [];
    const stores = moveMusic.move_music_stores;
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
      copyright_holder_year: this.str(r.copyright_holder_year),
      publisher: this.str(r.publisher),
      publisher_year: this.str(r.publisher_year),
      exclusive_shop: this.num(r.exclusive_shop),
      exclusive_date: this.str(r.exclusive_date),
      dolby_atmos: Boolean(r.dolby_atmos),
      content_declaration: this.num(r.content_declaration),
      declaration_evidence: r.declaration_evidence && typeof r.declaration_evidence === "object" ? (r.declaration_evidence as Record<string, unknown>) : null,
      move_music_subgenre: this.str(moveMusic.move_music_subgenre),
      move_music_stores: Array.isArray(stores) ? stores.map((s: unknown) => String(s)) : null,
      contributors: contributorList.map((c) => this.flattenContributor(c)),
      youtube_cid_strategy: String(r.youtube_cid_strategy ?? "MONETIZE"),
      submitted_at: this.str(r.submitted_at),
      created_at: this.str(r.created_at),
      tracks,
    };
  }
}
