import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import type {
  AssetPreviewDto,
  ContributorDto,
  DistributionAccountDto,
  DistributionDashboardSummaryDto,
  DistributionLoginResultDto,
  DistributionNotificationPageDto,
  DistributionProfileDto,
  DistributionProfileUpdateDto,
  DistributionStatusDto,
  DspRuleListDto,
  EntityCreateDto,
  EntityDetailDto,
  EntityListDto,
  EntityUpdateDto,
  GenreListDto,
  LanguageListDto,
  QcGuardResultDto,
  QuotaBalanceDto,
  QuotaConsumptionPageDto,
  ReleaseCreateResultDto,
  ReleaseAcrViewDto,
  ReleaseDetailViewDto,
  ReleaseDraftDto,
  ReleasePatchDto,
  ReleaseQuotaEstimateDto,
  ReleaseSubmitResultDto,
  ReleaseSummaryPageDto,
  ReleaseSyncStatusDto,
  RevenueSummaryDto,
  RevenueTrendPageDto,
  TerritoryListDto,
  TrackPatchDto,
  TrackReorderDto,
  TracksFromWorksDto,
  WorkAssetPageDto,
  WorkplaceDeclarationEvidenceType,
  YouTubeWhitelistCreateDto,
  YouTubeWhitelistIsrcOptionDto,
  YouTubeWhitelistListDto,
} from "@airtone/shared";
import { useApiKey } from "./ApiKeyContext.js";

const BASE = "/api/distribution";

/** 本地记录「通知已读」时间点：上游无已读状态存储，只能按时间戳在本地比较。 */
export const NOTIFICATIONS_SEEN_KEY = "airtone:notifications_seen_at";

function readSeenAt(): string | null {
  try { return localStorage.getItem(NOTIFICATIONS_SEEN_KEY); } catch { return null; }
}

function writeSeenAt(iso: string): void {
  try { localStorage.setItem(NOTIFICATIONS_SEEN_KEY, iso); } catch { /* localStorage 不可用时忽略 */ }
}

/** 与后端 `{error, message, detail}` 错误体对应的前端异常。 */
export class DistributionApiError extends Error {
  readonly code: string;
  readonly status: number;
  readonly detail?: unknown;
  constructor(code: string, message: string, status: number, detail?: unknown) {
    super(message);
    this.name = "DistributionApiError";
    this.code = code;
    this.status = status;
    this.detail = detail;
  }
}

/** 错误码 → i18n key（`distribution` 命名空间）。 */
export function distributionErrorKey(code: string): string {
  switch (code) {
    case "QUOTA_INSUFFICIENT": return "errors.quota_insufficient";
    case "ROLE_NOT_ALLOWED": return "errors.role_not_allowed";
    case "NOT_FOUND": return "errors.not_found";
    case "CONFLICT": return "errors.conflict";
    case "RELEASE_NOT_EDITABLE": return "errors.release_not_editable";
    case "VALIDATION_FAILED": return "errors.validation";
    case "UPSTREAM_UNAVAILABLE": return "errors.upstream_unavailable";
    case "PAYLOAD_TOO_LARGE": return "errors.file_too_large";
    case "API_UNREACHABLE": return "errors.api_unreachable";
    case "NOT_CONNECTED": return "account.err.not_connected";
    case "AUTH_INVALID_CREDENTIALS": return "account.err.invalid_credentials";
    case "AUTH_INVALID_CODE": return "account.err.invalid_code";
    case "AUTH_CODE_EXPIRED": return "account.err.code_expired";
    case "AUTH_TOO_MANY_ATTEMPTS": return "account.err.too_many";
    case "AUTH_RATE_LIMITED": return "account.err.rate_limited";
    case "AUTH_MAIL_UNAVAILABLE": return "account.err.mail_unavailable";
    case "AUTH_SESSION_EXPIRED": return "account.err.session_expired";
    default: return "errors.upstream";
  }
}

function qs(params: Record<string, string | number | undefined | null>): string {
  const usp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null || v === "") continue;
    usp.append(k, String(v));
  }
  const s = usp.toString();
  return s ? `?${s}` : "";
}

export interface DistributionApi {
  login: (p: { base_url?: string; email: string; password: string }) => Promise<DistributionLoginResultDto>;
  verifyOtp: (p: { otp_ticket: string; code: string }) => Promise<DistributionLoginResultDto>;
  logout: () => Promise<void>;
  resendCode: (p: { email: string; base_url?: string; purpose?: string }) => Promise<void>;
  profile: () => Promise<DistributionProfileDto>;
  updateProfile: (p: DistributionProfileUpdateDto) => Promise<DistributionProfileDto>;
  dashboardSummary: () => Promise<DistributionDashboardSummaryDto>;
  notifications: (p?: { page?: number; page_size?: number }) => Promise<DistributionNotificationPageDto>;
  youtubeWhitelist: () => Promise<YouTubeWhitelistListDto>;
  whitelistIsrcOptions: () => Promise<YouTubeWhitelistIsrcOptionDto[]>;
  createYoutubeWhitelist: (p: YouTubeWhitelistCreateDto) => Promise<{ ok: boolean }>;
  refreshYoutubeWhitelist: (id: number) => Promise<{ ok: boolean }>;
  quota: () => Promise<QuotaBalanceDto>;
  consumptions: (p?: { action_type?: string; page?: number; page_size?: number }) => Promise<QuotaConsumptionPageDto>;
  exportConsumptionsCsv: (p?: { action_type?: string }) => Promise<string>;
  revenueSummary: () => Promise<RevenueSummaryDto>;
  revenueTrends: (p?: { page?: number; page_size?: number }) => Promise<RevenueTrendPageDto>;
  releases: (p?: { status?: string; acr_alert?: boolean; q?: string; page?: number; page_size?: number }) => Promise<ReleaseSummaryPageDto>;
  releaseDetail: (id: number) => Promise<ReleaseDetailViewDto>;
  releaseAcr: (id: number) => Promise<ReleaseAcrViewDto | null>;
  createDraft: (p: { title?: string; release_type?: string; local_source?: string }) => Promise<ReleaseCreateResultDto>;
  getDraft: (id: number) => Promise<ReleaseDraftDto>;
  patchRelease: (id: number, body: ReleasePatchDto) => Promise<ReleaseDraftDto>;
  uploadCover: (id: number, file: File) => Promise<ReleaseDraftDto>;
  uploadDeclarationEvidence: (id: number, evidenceType: WorkplaceDeclarationEvidenceType, file: File) => Promise<ReleaseDraftDto>;
  uploadTracks: (id: number, files: File[], onProgress?: (pct: number) => void) => Promise<ReleaseDraftDto>;
  works: (p?: { page?: number; page_size?: number; keyword?: string; status?: string; has_content?: boolean }) => Promise<WorkAssetPageDto>;
  addTracksFromWorks: (id: number, body: TracksFromWorksDto) => Promise<ReleaseDraftDto>;
  syncStatus: (id: number) => Promise<ReleaseSyncStatusDto>;
  assetPreview: (key: string) => Promise<AssetPreviewDto>;
  patchTrack: (id: number, trackId: number, body: TrackPatchDto) => Promise<ReleaseDraftDto>;
  updateContributors: (id: number, trackId: number, contributors: ContributorDto[]) => Promise<ReleaseDraftDto>;
  applyContributorsToAll: (id: number, contributors: ContributorDto[]) => Promise<ReleaseDraftDto>;
  uploadTrackAudio: (id: number, trackId: number, file: File, onProgress?: (pct: number) => void) => Promise<ReleaseDraftDto>;
  reorderTracks: (id: number, body: TrackReorderDto) => Promise<ReleaseDraftDto>;
  deleteTrack: (id: number, trackId: number) => Promise<ReleaseDraftDto>;
  qcGuard: (id: number) => Promise<QcGuardResultDto>;
  quotaEstimate: (id: number) => Promise<ReleaseQuotaEstimateDto>;
  submit: (id: number) => Promise<ReleaseSubmitResultDto>;
  entities: (p?: { entity_type?: string; q?: string; limit?: number }) => Promise<EntityListDto>;
  createEntity: (p: EntityCreateDto) => Promise<EntityDetailDto>;
  entityDetail: (id: number) => Promise<EntityDetailDto>;
  updateEntity: (id: number, p: EntityUpdateDto) => Promise<EntityDetailDto>;
  deleteEntity: (id: number) => Promise<{ deleted: boolean }>;
  uploadEntityAvatar: (id: number, file: File) => Promise<EntityDetailDto>;
  syncEntity: (id: number, force?: boolean) => Promise<EntityDetailDto>;
  genres: () => Promise<GenreListDto>;
  territories: () => Promise<TerritoryListDto>;
  languages: () => Promise<LanguageListDto>;
  dspRules: () => Promise<DspRuleListDto>;
}

interface DistributionCtxShape {
  status: DistributionStatusDto | null;
  account: DistributionAccountDto | null;
  loading: boolean;
  refresh: () => Promise<DistributionStatusDto | null>;
  api: DistributionApi;
  /** 未读通知数（按本地已读时间点与通知 created_at 比较，最多统计最近 20 条）。 */
  unreadCount: number;
  refreshUnread: () => Promise<void>;
  /** 标记通知为已读：写入本地时间点并清零角标。 */
  markNotificationsSeen: (at?: string) => void;
}

const Ctx = createContext<DistributionCtxShape | null>(null);

export function DistributionProvider({ children }: { children: React.ReactNode }): React.ReactElement {
  const { apiKey, fetchWithAuth, setNeedKey, setPromptOpen } = useApiKey();
  const [status, setStatus] = useState<DistributionStatusDto | null>(null);
  const [loading, setLoading] = useState(true);

  const request = useCallback(
    async <T,>(url: string, init?: RequestInit, asText = false): Promise<T> => {
      let res: Response;
      try {
        res = await fetchWithAuth(url, init);
      } catch (e) {
        // fetch 直接失败 = 本地 AirTone 服务不可达（未启动 / 端口不通），与上游 Melosian 无关
        throw new DistributionApiError("API_UNREACHABLE", e instanceof Error ? e.message : String(e), 0);
      }
      const text = await res.text().catch(() => "");
      let payload: any = null;
      if (text) {
        try { payload = JSON.parse(text); } catch { payload = text; }
      }
      if (!res.ok) {
        // 无结构化错误体且状态码 >= 500：多为开发代理（Vite）拿不到本地后端
        if (typeof payload?.error !== "string" && res.status >= 500) {
          throw new DistributionApiError("API_UNREACHABLE", `HTTP ${res.status}`, res.status, payload);
        }
        const code = typeof payload?.error === "string" ? payload.error : "UPSTREAM_ERROR";
        const message = typeof payload?.message === "string" ? payload.message : `HTTP ${res.status}`;
        throw new DistributionApiError(code, message, res.status, payload?.detail);
      }
      return (asText ? text : payload) as T;
    },
    [fetchWithAuth],
  );

  const json = useCallback(
    <T,>(url: string, method: string, body?: unknown): Promise<T> =>
      request<T>(url, {
        method,
        // 无 body 时不能带 application/json：Fastify 会以 FST_ERR_CTP_EMPTY_JSON_BODY 拒绝空 JSON 请求
        headers: body === undefined ? undefined : { "Content-Type": "application/json" },
        body: body === undefined ? undefined : JSON.stringify(body),
      }),
    [request],
  );

  /** multipart 提交并回报上传进度：fetch 读不到上传进度，这里用 XHR。 */
  const uploadWithProgress = useCallback(
    <T,>(url: string, form: FormData, onProgress?: (pct: number) => void): Promise<T> =>
      new Promise<T>((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open("POST", url);
        if (apiKey) xhr.setRequestHeader("X-API-KEY", apiKey);
        xhr.upload.onprogress = e => {
          if (!onProgress || !e.lengthComputable || e.total <= 0) return;
          onProgress(Math.min(100, Math.round((e.loaded / e.total) * 100)));
        };
        xhr.onerror = () => reject(new DistributionApiError("API_UNREACHABLE", "网络错误", 0));
        xhr.onabort = () => reject(new DistributionApiError("API_UNREACHABLE", "上传已取消", 0));
        xhr.onload = () => {
          let payload: any = null;
          try { payload = JSON.parse(xhr.responseText); } catch { payload = null; }
          if (xhr.status >= 200 && xhr.status < 300) {
            resolve(payload as T);
            return;
          }
          if (xhr.status === 401 || xhr.status === 403) {
            setNeedKey(true);
            setPromptOpen(true);
          }
          const code = typeof payload?.error === "string" ? payload.error : "UPSTREAM_ERROR";
          const message = typeof payload?.message === "string" ? payload.message : `HTTP ${xhr.status}`;
          reject(new DistributionApiError(code, message, xhr.status, payload?.detail));
        };
        xhr.send(form);
      }),
    [apiKey, setNeedKey, setPromptOpen],
  );

  const refresh = useCallback(async (): Promise<DistributionStatusDto | null> => {
    try {
      const s = await request<DistributionStatusDto>(`${BASE}/status`);
      setStatus(s);
      return s;
    } catch {
      setStatus(null);
      return null;
    } finally {
      setLoading(false);
    }
  }, [request]);

  useEffect(() => { void refresh(); }, [refresh]);

  const [unreadCount, setUnreadCount] = useState(0);

  const refreshUnread = useCallback(async (): Promise<void> => {
    try {
      const res = await request<DistributionNotificationPageDto>(`${BASE}/notifications${qs({ page: 1, page_size: 20 })}`);
      const seen = readSeenAt();
      const seenMs = seen ? Date.parse(seen) : NaN;
      const n = res.items.filter(item => {
        if (!item.created_at) return false;
        // 首次使用（无本地已读时间点）视为全部未读
        if (!Number.isFinite(seenMs)) return true;
        return Date.parse(item.created_at) > seenMs;
      }).length;
      setUnreadCount(n);
    } catch {
      // 未连接 / 上游不可用时静默清零，不影响主界面
      setUnreadCount(0);
    }
  }, [request]);

  const markNotificationsSeen = useCallback((at?: string): void => {
    writeSeenAt(at ?? new Date().toISOString());
    setUnreadCount(0);
  }, []);

  // 连接状态变化后刷新角标；断开时清零
  useEffect(() => {
    if (status?.account?.connected) void refreshUnread();
    else setUnreadCount(0);
  }, [status?.account?.connected, refreshUnread]);

  const api = useMemo<DistributionApi>(() => ({
    login: async (p) => {
      const r = await json<DistributionLoginResultDto>(`${BASE}/account/login`, "POST", p);
      if (r.connected) await refresh();
      return r;
    },
    verifyOtp: async (p) => {
      const r = await json<DistributionLoginResultDto>(`${BASE}/account/verify-otp`, "POST", p);
      if (r.connected) await refresh();
      return r;
    },
    logout: async () => {
      await json<{ connected: boolean }>(`${BASE}/account/logout`, "POST");
      await refresh();
    },
    resendCode: async (p) => { await json<{ ok: boolean }>(`${BASE}/account/resend-code`, "POST", p); },
    profile: () => request<DistributionProfileDto>(`${BASE}/profile`),
    updateProfile: async (p) => {
      const r = await json<DistributionProfileDto>(`${BASE}/profile`, "PATCH", p);
      await refresh();
      return r;
    },
    dashboardSummary: () => request<DistributionDashboardSummaryDto>(`${BASE}/dashboard/summary`),
    notifications: (p = {}) => request<DistributionNotificationPageDto>(`${BASE}/notifications${qs(p)}`),
    youtubeWhitelist: () => request<YouTubeWhitelistListDto>(`${BASE}/youtube-whitelist`),
    whitelistIsrcOptions: async () =>
      (await request<{ items: YouTubeWhitelistIsrcOptionDto[] }>(`${BASE}/youtube-whitelist/isrc-options`)).items,
    createYoutubeWhitelist: (p) => json<{ ok: boolean }>(`${BASE}/youtube-whitelist`, "POST", p),
    refreshYoutubeWhitelist: (id) => json<{ ok: boolean }>(`${BASE}/youtube-whitelist/${id}/refresh`, "POST"),
    quota: () => request<QuotaBalanceDto>(`${BASE}/quota`),
    consumptions: (p = {}) => request<QuotaConsumptionPageDto>(`${BASE}/consumptions${qs(p)}`),
    exportConsumptionsCsv: (p = {}) => request<string>(`${BASE}/consumptions/export${qs(p)}`, undefined, true),
    revenueSummary: () => request<RevenueSummaryDto>(`${BASE}/revenue/summary`),
    revenueTrends: (p = {}) => request<RevenueTrendPageDto>(`${BASE}/revenue/trends${qs(p)}`),
    releases: (p = {}) =>
      request<ReleaseSummaryPageDto>(
        `${BASE}/releases${qs({
          status: p.status,
          acr_alert: p.acr_alert === undefined ? undefined : String(p.acr_alert),
          q: p.q,
          page: p.page,
          page_size: p.page_size,
        })}`,
      ),
    releaseDetail: (id) => request<ReleaseDetailViewDto>(`${BASE}/releases/${id}`),
    releaseAcr: (id) => request<ReleaseAcrViewDto | null>(`${BASE}/releases/${id}/acr`),
    createDraft: (p) => json<ReleaseCreateResultDto>(`${BASE}/releases`, "POST", p),
    getDraft: (id) => request<ReleaseDraftDto>(`${BASE}/releases/${id}/draft`),
    patchRelease: (id, body) => json<ReleaseDraftDto>(`${BASE}/releases/${id}`, "PATCH", body),
    uploadCover: async (id, file) => {
      const form = new FormData();
      form.append("file", file);
      return request<ReleaseDraftDto>(`${BASE}/releases/${id}/cover`, { method: "POST", body: form });
    },
    uploadDeclarationEvidence: async (id, evidenceType, file) => {
      const form = new FormData();
      form.append("evidence_type", evidenceType);
      form.append("file", file);
      return request<ReleaseDraftDto>(`${BASE}/releases/${id}/declaration-evidence`, { method: "POST", body: form });
    },
    uploadTracks: async (id, files, onProgress) => {
      const form = new FormData();
      for (const f of files) form.append("files", f);
      return uploadWithProgress<ReleaseDraftDto>(`${BASE}/releases/${id}/tracks`, form, onProgress);
    },
    works: (p = {}) =>
      request<WorkAssetPageDto>(
        `${BASE}/works${qs({
          page: p.page,
          page_size: p.page_size,
          keyword: p.keyword,
          status: p.status,
          has_content: p.has_content === undefined ? undefined : String(p.has_content),
        })}`,
      ),
    addTracksFromWorks: (id, body) => json<ReleaseDraftDto>(`${BASE}/releases/${id}/tracks/from-works`, "POST", body),
    syncStatus: (id) => request<ReleaseSyncStatusDto>(`${BASE}/releases/${id}/sync-status`),
    assetPreview: (key) => request<AssetPreviewDto>(`${BASE}/assets/preview${qs({ key })}`),
    patchTrack: (id, trackId, body) => json<ReleaseDraftDto>(`${BASE}/releases/${id}/tracks/${trackId}`, "PATCH", body),
    updateContributors: (id, trackId, contributors) =>
      json<ReleaseDraftDto>(`${BASE}/releases/${id}/tracks/${trackId}/contributors`, "PUT", { contributors }),
    applyContributorsToAll: (id, contributors) =>
      json<ReleaseDraftDto>(`${BASE}/releases/${id}/tracks/contributors/apply-all`, "POST", { contributors }),
    uploadTrackAudio: (id, trackId, file, onProgress) => {
      const form = new FormData();
      form.append("file", file);
      return uploadWithProgress<ReleaseDraftDto>(`${BASE}/releases/${id}/tracks/${trackId}/audio`, form, onProgress);
    },
    reorderTracks: (id, body) => json<ReleaseDraftDto>(`${BASE}/releases/${id}/tracks/reorder`, "POST", body),
    deleteTrack: (id, trackId) => json<ReleaseDraftDto>(`${BASE}/releases/${id}/tracks/${trackId}`, "DELETE"),
    qcGuard: (id) => request<QcGuardResultDto>(`${BASE}/releases/${id}/qc-guard`),
    quotaEstimate: (id) => request<ReleaseQuotaEstimateDto>(`${BASE}/releases/${id}/quota-estimate`),
    submit: async (id) => {
      const r = await json<ReleaseSubmitResultDto>(`${BASE}/releases/${id}/submit`, "POST");
      await refresh();
      return r;
    },
    entities: (p = {}) => request<EntityListDto>(`${BASE}/entities${qs({ type: p.entity_type, q: p.q, limit: p.limit })}`),
    createEntity: (p) => json<EntityDetailDto>(`${BASE}/entities`, "POST", p),
    entityDetail: (id) => request<EntityDetailDto>(`${BASE}/entities/${id}`),
    updateEntity: (id, p) => json<EntityDetailDto>(`${BASE}/entities/${id}`, "PATCH", p),
    deleteEntity: (id) => json<{ deleted: boolean }>(`${BASE}/entities/${id}`, "DELETE"),
    uploadEntityAvatar: async (id, file) => {
      const form = new FormData();
      form.append("file", file);
      return request<EntityDetailDto>(`${BASE}/entities/${id}/avatar`, { method: "POST", body: form });
    },
    syncEntity: (id, force = false) => json<EntityDetailDto>(`${BASE}/entities/${id}/sync`, "POST", { force }),
    genres: () => request<GenreListDto>(`${BASE}/genres`),
    territories: () => request<TerritoryListDto>(`${BASE}/territories`),
    languages: () => request<LanguageListDto>(`${BASE}/languages`),
    dspRules: () => request<DspRuleListDto>(`${BASE}/dsp-rules`),
  }), [json, request, refresh, uploadWithProgress]);

  const value = useMemo<DistributionCtxShape>(
    () => ({ status, account: status?.account ?? null, loading, refresh, api, unreadCount, refreshUnread, markNotificationsSeen }),
    [status, loading, refresh, api, unreadCount, refreshUnread, markNotificationsSeen],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useDistribution(): DistributionCtxShape {
  const v = useContext(Ctx);
  if (!v) throw new Error("DistributionProvider missing");
  return v;
}

/** 把后端错误码翻译为本地化文案（缺失翻译时回退到后端 message）。 */
export function useDistributionErrorMessage(): (e: unknown) => string {
  const { t } = useTranslation(["distribution"]);
  return useCallback(
    (e: unknown): string => {
      if (e instanceof DistributionApiError) {
        const key = `distribution:${distributionErrorKey(e.code)}`;
        const translate = t as unknown as (k: string) => string;
        const translated = translate(key);
        const hasTranslated = Boolean(translated) && translated !== key;
        const raw = (e.message ?? "").trim();
        // 校验/额度/冲突/上游异常：后端 message 带有具体缺失项、配额数字、冲突对象或上游根因，必须透传
        // 过滤网关返回的 HTML 错误页与超长文本，避免把整页标记糊到提示里
        const passthrough = ["VALIDATION_FAILED", "QUOTA_INSUFFICIENT", "CONFLICT", "UPSTREAM_ERROR"];
        const safeRaw = raw && raw.length <= 300 && !raw.startsWith("<") ? raw : "";
        if (passthrough.includes(e.code) && safeRaw) {
          return hasTranslated ? `${translated} ${safeRaw}` : safeRaw;
        }
        if (hasTranslated) return translated;
        return raw || String(e.code);
      }
      return e instanceof Error ? e.message : String(e);
    },
    [t],
  );
}
