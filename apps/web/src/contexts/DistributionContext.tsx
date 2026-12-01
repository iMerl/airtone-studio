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
  YouTubeWhitelistListDto,
} from "@airtone/shared";
import { useApiKey } from "./ApiKeyContext.js";

const BASE = "/api/distribution";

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
  uploadTracks: (id: number, files: File[]) => Promise<ReleaseDraftDto>;
  works: (p?: { page?: number; page_size?: number; keyword?: string; status?: string; has_content?: boolean }) => Promise<WorkAssetPageDto>;
  addTracksFromWorks: (id: number, body: TracksFromWorksDto) => Promise<ReleaseDraftDto>;
  syncStatus: (id: number) => Promise<ReleaseSyncStatusDto>;
  assetPreview: (key: string) => Promise<AssetPreviewDto>;
  patchTrack: (id: number, trackId: number, body: TrackPatchDto) => Promise<ReleaseDraftDto>;
  updateContributors: (id: number, trackId: number, contributors: ContributorDto[]) => Promise<ReleaseDraftDto>;
  applyContributorsToAll: (id: number, contributors: ContributorDto[]) => Promise<ReleaseDraftDto>;
  uploadTrackAudio: (id: number, trackId: number, file: File) => Promise<ReleaseDraftDto>;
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
}

const Ctx = createContext<DistributionCtxShape | null>(null);

export function DistributionProvider({ children }: { children: React.ReactNode }): React.ReactElement {
  const { fetchWithAuth } = useApiKey();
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
        headers: { "Content-Type": "application/json" },
        body: body === undefined ? undefined : JSON.stringify(body),
      }),
    [request],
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
    uploadTracks: async (id, files) => {
      const form = new FormData();
      for (const f of files) form.append("files", f);
      return request<ReleaseDraftDto>(`${BASE}/releases/${id}/tracks`, { method: "POST", body: form });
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
    uploadTrackAudio: async (id, trackId, file) => {
      const form = new FormData();
      form.append("file", file);
      return request<ReleaseDraftDto>(`${BASE}/releases/${id}/tracks/${trackId}/audio`, { method: "POST", body: form });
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
  }), [json, request, refresh]);

  const value = useMemo<DistributionCtxShape>(
    () => ({ status, account: status?.account ?? null, loading, refresh, api }),
    [status, loading, refresh, api],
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
        // 校验/额度等错误，上游 message 带有具体的缺失项与配额数字，必须透传给用户
        if (["VALIDATION_FAILED", "QUOTA_INSUFFICIENT"].includes(e.code) && raw) {
          return hasTranslated ? `${translated} ${raw}` : raw;
        }
        if (hasTranslated) return translated;
        return raw || String(e.code);
      }
      return e instanceof Error ? e.message : String(e);
    },
    [t],
  );
}
