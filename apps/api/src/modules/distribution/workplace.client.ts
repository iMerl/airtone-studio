import { Logger } from "@nestjs/common";
import type { DistributionErrorCode } from "@airtone/shared";
import { workplaceTimeoutMs } from "./distribution.config";

/**
 * 上游 Melosian Workplace 的**唯一 HTTP 出口**。
 *
 * 所有对上游的调用都必须经过本类：拼 URL、带 Bearer、超时、错误归一化。
 * 上游为非官方对外契约（内部 API），契约变更时只改这里。
 */

export interface WorkplaceErrorDetail {
  code?: string;
  message?: string;
  [key: string]: unknown;
}

export class WorkplaceError extends Error {
  constructor(
    readonly code: DistributionErrorCode,
    message: string,
    readonly status?: number,
    readonly detail?: unknown,
  ) {
    super(message);
    this.name = "WorkplaceError";
  }
}

export interface WorkplacePage<T> {
  items: T[];
  page: number;
  page_size: number;
  total: number;
}

export interface WorkplaceLoginResult {
  otpRequired: boolean;
  accessToken: string | null;
  tokenType: string;
  otpTicket: string | null;
  expiresIn: number | null;
  resendAfter: number | null;
}

export interface WorkplaceUser {
  id: number;
  email: string;
  nickname: string | null;
  role: string;
  releaseQuota: number;
  distributionQuota: number;
}

interface RequestOptions {
  method?: string;
  query?: Record<string, string | number | boolean | undefined | null>;
  body?: unknown;
  form?: FormData;
  token?: string | null;
  redirectManual?: boolean;
  /** 单次请求超时覆盖（大文件/服务端合并校验等耗时操作）。 */
  timeoutMs?: number;
  /** 错误归一化上下文：登录/OTP 的 401 表示凭证错误而非会话过期 */
  authContext?: "login" | "otp" | "generic";
}

const OTP_CODE_MAP: Record<string, DistributionErrorCode> = {
  invalid_code: "AUTH_INVALID_CODE",
  code_expired: "AUTH_CODE_EXPIRED",
  too_many_attempts: "AUTH_TOO_MANY_ATTEMPTS",
  rate_limited: "AUTH_RATE_LIMITED",
  email_service_unavailable: "AUTH_MAIL_UNAVAILABLE",
};

function buildQuery(query?: RequestOptions["query"]): string {
  if (!query) return "";
  const usp = new URLSearchParams();
  for (const [k, v] of Object.entries(query)) {
    if (v === undefined || v === null || v === "") continue;
    usp.append(k, String(v));
  }
  const s = usp.toString();
  return s ? `?${s}` : "";
}

function isEnvelope(value: unknown): value is { code: number; message?: string; data?: unknown; pagination?: Record<string, unknown> } {
  return !!value && typeof value === "object" && "code" in (value as Record<string, unknown>) && "data" in (value as Record<string, unknown>);
}

function toErrorMessage(raw: unknown, fallback: string): string {
  if (typeof raw === "string" && raw.trim()) return raw;
  if (raw && typeof raw === "object") {
    const obj = raw as WorkplaceErrorDetail;
    if (typeof obj.message === "string" && obj.message.trim()) return obj.message;
    const detail = (obj as Record<string, unknown>).detail;
    if (typeof detail === "string" && detail.trim()) return detail;
  }
  return fallback;
}

export class WorkplaceClient {
  private readonly logger = new Logger(WorkplaceClient.name);
  readonly baseUrl: string;
  private readonly timeoutMs: number;
  private readonly token: string | null;

  constructor(opts: { baseUrl: string; token?: string | null; timeoutMs?: number }) {
    this.baseUrl = opts.baseUrl.replace(/\/+$/, "");
    this.token = opts.token ?? null;
    this.timeoutMs = opts.timeoutMs ?? workplaceTimeoutMs();
  }

  // ---------- 底层请求 ----------

  private async request(path: string, options: RequestOptions = {}): Promise<{ status: number; location: string | null; body: unknown }> {
    const url = `${this.baseUrl}${path}${buildQuery(options.query)}`;
    const headers: Record<string, string> = {
      Accept: "application/json",
      "User-Agent": "AirTone-Studio-Desktop",
      // 上游浏览器同源请求不回传令牌；带 X-Client 强制以「原生客户端」身份返回 access_token
      "X-Client": "mobile",
    };
    const token = options.token ?? this.token;
    if (token) headers.Authorization = `Bearer ${token}`;

    let payload: BodyInit | undefined;
    if (options.form) {
      payload = options.form;
    } else if (options.body !== undefined) {
      headers["Content-Type"] = "application/json";
      payload = JSON.stringify(options.body);
    }

    let res: Response;
    try {
      res = await fetch(url, {
        method: options.method ?? "GET",
        headers,
        body: payload,
        redirect: options.redirectManual ? "manual" : "follow",
        signal: AbortSignal.timeout(options.timeoutMs ?? this.timeoutMs),
        cache: "no-store",
      } as RequestInit);
    } catch (e: any) {
      this.logger.warn(`upstream ${options.method ?? "GET"} ${path} 不可达：${e?.name ?? e?.message ?? e}`);
      throw new WorkplaceError("UPSTREAM_UNAVAILABLE", `无法连接 Melosian Workplace（${e?.message ?? e}）`);
    }

    const text = await res.text().catch(() => "");
    let body: unknown = null;
    if (text) {
      try {
        body = JSON.parse(text);
      } catch {
        body = text;
      }
    }

    // redirectManual 场景下 3xx 是预期结果（如 /release/new、/api/assets/preview 的重定向）
    const expectedRedirect = Boolean(options.redirectManual) && res.status >= 300 && res.status < 400;
    if ((res.status < 200 || res.status >= 300) && !expectedRedirect) {
      this.throwNormalizedError(res.status, body, options.authContext ?? "generic", path);
    }

    return { status: res.status, location: res.headers.get("location"), body };
  }

  private throwNormalizedError(status: number, body: unknown, authContext: NonNullable<RequestOptions["authContext"]>, path: string): never {
    const detail = body && typeof body === "object" ? (body as Record<string, unknown>).detail : body;
    const detailCode = detail && typeof detail === "object" ? String((detail as WorkplaceErrorDetail).code ?? "") : "";
    const message = toErrorMessage(detail, `上游返回 HTTP ${status}（${path}）`);

    if (detailCode && OTP_CODE_MAP[detailCode]) {
      throw new WorkplaceError(OTP_CODE_MAP[detailCode], message, status, detail);
    }

    switch (status) {
      case 401:
        throw new WorkplaceError(authContext === "login" ? "AUTH_INVALID_CREDENTIALS" : "AUTH_SESSION_EXPIRED", message, status, detail);
      case 403: {
        if (/insufficient release quota/i.test(message)) throw new WorkplaceError("QUOTA_INSUFFICIENT", message, status, detail);
        if (authContext === "otp") throw new WorkplaceError("AUTH_INVALID_CODE", message, status, detail);
        throw new WorkplaceError("ROLE_NOT_ALLOWED", message, status, detail);
      }
      case 429:
        throw new WorkplaceError("AUTH_RATE_LIMITED", message, status, detail);
      case 413:
        throw new WorkplaceError("PAYLOAD_TOO_LARGE", "上传文件超过上游网关体积限制，请压缩后重试", status, detail);
      case 503:
        throw new WorkplaceError("UPSTREAM_UNAVAILABLE", message, status, detail);
      case 404:
        throw new WorkplaceError("NOT_FOUND", message, status, detail);
      case 409:
        throw new WorkplaceError("CONFLICT", message, status, detail);
      case 400:
      case 422:
        throw new WorkplaceError("VALIDATION_FAILED", message, status, detail);
      default:
        throw new WorkplaceError("UPSTREAM_ERROR", message, status, detail);
    }
  }

  private unwrap(body: unknown): unknown {
    if (isEnvelope(body)) {
      if (body.code !== 0) {
        const detail = body.data as WorkplaceErrorDetail | undefined;
        const mapped: DistributionErrorCode = (detail?.code && OTP_CODE_MAP[detail.code]) || "UPSTREAM_ERROR";
        throw new WorkplaceError(mapped, toErrorMessage(detail, body.message ?? `上游业务错误 code=${body.code}`), undefined, detail);
      }
      return body.data;
    }
    return body;
  }

  private pagination(body: unknown, data: unknown[]): { page: number; page_size: number; total: number } {
    const p = body && typeof body === "object" ? ((body as Record<string, unknown>).pagination as Record<string, unknown> | undefined) : undefined;
    const num = (v: unknown, fallback: number) => (typeof v === "number" && Number.isFinite(v) ? v : fallback);
    return {
      page: num(p?.page, 1),
      page_size: num(p?.page_size, data.length || 20),
      total: num(p?.total, data.length),
    };
  }

  // ---------- 鉴权 ----------

  async authConfig(): Promise<{ emailOtpEnabled: boolean; tokenEndpointExempt: boolean }> {
    const { body } = await this.request("/api/auth/auth-config");
    const obj = (body ?? {}) as Record<string, unknown>;
    return {
      emailOtpEnabled: Boolean(obj.email_otp_enabled),
      tokenEndpointExempt: Boolean(obj.token_endpoint_exempt ?? true),
    };
  }

  async login(email: string, password: string): Promise<WorkplaceLoginResult> {
    const { body } = await this.request("/api/auth/login", {
      method: "POST",
      body: { email, password },
      authContext: "login",
    });
    const obj = (body ?? {}) as Record<string, unknown>;
    const accessToken = typeof obj.access_token === "string" && obj.access_token ? obj.access_token : null;
    const otpRequired = Boolean(obj.otp_required) || (!accessToken && typeof obj.otp_ticket === "string");
    const numOrNull = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
    return {
      otpRequired,
      accessToken,
      tokenType: typeof obj.token_type === "string" ? obj.token_type : "bearer",
      otpTicket: typeof obj.otp_ticket === "string" ? obj.otp_ticket : null,
      expiresIn: numOrNull(obj.expires_in),
      resendAfter: numOrNull(obj.resend_after),
    };
  }

  async verifyOtp(otpTicket: string, code: string): Promise<{ accessToken: string; tokenType: string }> {
    const { body } = await this.request("/api/auth/login/verify-otp", {
      method: "POST",
      body: { otp_ticket: otpTicket, code },
      authContext: "otp",
    });
    const obj = (body ?? {}) as Record<string, unknown>;
    const accessToken = typeof obj.access_token === "string" ? obj.access_token : "";
    if (!accessToken) throw new WorkplaceError("UPSTREAM_ERROR", "上游未返回访问令牌");
    return { accessToken, tokenType: typeof obj.token_type === "string" ? obj.token_type : "bearer" };
  }

  async sendEmailCode(email: string, purpose: string): Promise<void> {
    await this.request("/api/auth/email/send-code", {
      method: "POST",
      body: { email, purpose },
      authContext: "otp",
    });
  }

  async logout(): Promise<void> {
    try {
      await this.request("/api/auth/logout", { method: "POST" });
    } catch (e) {
      this.logger.warn(`upstream logout 失败（本地会话仍会清除）：${e instanceof Error ? e.message : e}`);
    }
  }

  async me(): Promise<WorkplaceUser> {
    const { body } = await this.request("/api/mobile/v1/me");
    const d = this.unwrap(body) as Record<string, unknown>;
    return {
      id: Number(d?.id ?? 0),
      email: String(d?.email ?? ""),
      nickname: typeof d?.nickname === "string" ? d.nickname : null,
      role: String(d?.role ?? ""),
      releaseQuota: Number(d?.release_quota ?? 0),
      distributionQuota: Number(d?.distribution_quota ?? 0),
    };
  }

  // ---------- 只读（移动网关） ----------

  async quotaBalance(): Promise<{ balance: number; distributionQuota: number }> {
    const { body } = await this.request("/api/mobile/v1/quota/balance");
    const d = this.unwrap(body) as Record<string, unknown>;
    return {
      balance: Number(d?.release_quota ?? 0),
      distributionQuota: Number(d?.distribution_quota ?? 0),
    };
  }

  async consumptions(params: { actionType?: string; page?: number; pageSize?: number }): Promise<WorkplacePage<unknown>> {
    const { body } = await this.request("/api/mobile/v1/quota/consumptions", {
      query: { action_type: params.actionType, page: params.page, page_size: params.pageSize },
    });
    const items = (this.unwrap(body) as unknown[]) ?? [];
    return { items: Array.isArray(items) ? items : [], ...this.pagination(body, Array.isArray(items) ? items : []) };
  }

  async myReleases(params: { status?: string; acrAlert?: boolean; page?: number; pageSize?: number }): Promise<WorkplacePage<unknown>> {
    const { body } = await this.request("/api/mobile/v1/releases", {
      query: { status: params.status, acr_alert: params.acrAlert, page: params.page, page_size: params.pageSize },
    });
    const items = (this.unwrap(body) as unknown[]) ?? [];
    return { items: Array.isArray(items) ? items : [], ...this.pagination(body, Array.isArray(items) ? items : []) };
  }

  async releaseDetailMobile(releaseId: number): Promise<Record<string, unknown>> {
    const { body } = await this.request(`/api/mobile/v1/releases/${releaseId}`);
    return (this.unwrap(body) ?? {}) as Record<string, unknown>;
  }

  async releaseProgress(releaseId: number): Promise<Record<string, unknown>> {
    const { body } = await this.request(`/api/mobile/v1/releases/${releaseId}/progress`);
    return (this.unwrap(body) ?? {}) as Record<string, unknown>;
  }

  async releaseAcr(releaseId: number): Promise<Record<string, unknown>> {
    const { body } = await this.request(`/api/mobile/v1/releases/${releaseId}/acr`);
    return (this.unwrap(body) ?? {}) as Record<string, unknown>;
  }

  /** 备选作品（主站已同步的作品资产），对齐上游 `/api/workplace/works`。 */
  async listWorks(params: {
    page?: number;
    pageSize?: number;
    keyword?: string;
    status?: string;
    hasContent?: boolean;
  }): Promise<{ items: unknown[]; page: number; page_size: number; total: number; total_pages: number }> {
    const { body } = await this.request("/api/workplace/works", {
      query: {
        page: params.page,
        page_size: params.pageSize,
        keyword: params.keyword,
        status: params.status,
        has_content: params.hasContent === undefined ? undefined : String(params.hasContent),
      },
    });
    const d = (body ?? {}) as Record<string, unknown>;
    const items = Array.isArray(d.items) ? d.items : [];
    const num = (v: unknown, fallback: number) => (typeof v === "number" && Number.isFinite(v) ? v : fallback);
    return {
      items,
      page: num(d.page, 1),
      page_size: num(d.page_size, items.length || 20),
      total: num(d.total, items.length),
      total_pages: num(d.total_pages, 1),
    };
  }

  /** 从备选作品添加曲目，对齐上游 `POST /api/release/{id}/tracks/from-works`（仅 DRAFT/FIX_REQUIRED）。 */
  async addTracksFromWorks(releaseId: number, workAssetIds: number[]): Promise<Record<string, unknown>> {
    const res = await this.request(`/api/release/${releaseId}/tracks/from-works`, {
      method: "POST",
      body: { work_asset_ids: workAssetIds },
    });
    return (res.body ?? {}) as Record<string, unknown>;
  }

  /** 分销同步状态，对齐上游 `GET /api/release/{id}/sync-status`。 */
  async syncStatus(releaseId: number): Promise<Record<string, unknown>> {
    const { body } = await this.request(`/api/release/${releaseId}/sync-status`);
    return (body ?? {}) as Record<string, unknown>;
  }

  // ---------- 用户侧扩展（仪表盘 / 通知 / 资料 / YouTube 白名单） ----------

  /** 创作者仪表盘摘要，对齐上游 `GET /api/mobile/v1/dashboard/summary`。 */
  async dashboardSummary(): Promise<Record<string, unknown>> {
    const { body } = await this.request("/api/mobile/v1/dashboard/summary");
    return (this.unwrap(body) ?? {}) as Record<string, unknown>;
  }

  /** 通知中心（由发行审计流水派生），对齐上游 `GET /api/mobile/v1/notifications`。 */
  async notifications(params: { page?: number; pageSize?: number }): Promise<WorkplacePage<unknown>> {
    const { body } = await this.request("/api/mobile/v1/notifications", {
      query: { page: params.page, page_size: params.pageSize },
    });
    const items = (this.unwrap(body) as unknown[]) ?? [];
    return { items: Array.isArray(items) ? items : [], ...this.pagination(body, Array.isArray(items) ? items : []) };
  }

  /** 更新个人资料（昵称），对齐上游 `POST /api/profile/update`。 */
  async updateProfile(payload: { nickname: string }): Promise<void> {
    await this.request("/api/profile/update", { method: "POST", body: payload });
  }

  /** YouTube 白名单列表，对齐上游 `GET /api/youtube/whitelist`。 */
  async youtubeWhitelist(): Promise<{ items: unknown[]; count: number }> {
    const { body } = await this.request("/api/youtube/whitelist");
    const d = (body ?? {}) as Record<string, unknown>;
    const items = Array.isArray(d.items) ? d.items : [];
    return { items, count: typeof d.count === "number" ? d.count : items.length };
  }

  /** 提交 YouTube 白名单申请，对齐上游 `POST /api/youtube/whitelist`。 */
  async createYoutubeWhitelist(payload: { videoUrl: string; isrc: string }): Promise<Record<string, unknown>> {
    const { body } = await this.request("/api/youtube/whitelist", {
      method: "POST",
      body: { video_url: payload.videoUrl, isrc: payload.isrc },
    });
    return (body ?? {}) as Record<string, unknown>;
  }

  /** 刷新单条白名单上游状态，对齐上游 `POST /api/youtube/whitelist/{id}/refresh`。 */
  async refreshYoutubeWhitelist(id: number): Promise<Record<string, unknown>> {
    const { body } = await this.request(`/api/youtube/whitelist/${id}/refresh`, { method: "POST" });
    return (body ?? {}) as Record<string, unknown>;
  }

  // ---------- 只读（收益） ----------
  // 对齐上游收益页（`/revenue`）所用的非移动端点：summary 返回完整门店分布
  //（移动网关只取前 5），trends 返回逐条销售流水（移动网关仅返回按月聚合值）。

  async revenueSummary(): Promise<Record<string, unknown>> {
    const { body } = await this.request("/api/revenue/my-summary");
    return (body ?? {}) as Record<string, unknown>;
  }

  async revenueTrends(params: { page?: number; pageSize?: number }): Promise<WorkplacePage<unknown>> {
    const { body } = await this.request("/api/revenue/my-trends", {
      query: { page: params.page, page_size: params.pageSize },
    });
    const d = (body ?? {}) as Record<string, unknown>;
    const items = Array.isArray(d.items) ? d.items : [];
    const num = (v: unknown, fallback: number) => (typeof v === "number" && Number.isFinite(v) ? v : fallback);
    return {
      items,
      page: num(d.page, 1),
      page_size: num(d.page_size, items.length || 50),
      total: num(d.total, items.length),
    };
  }

  // ---------- 发行写入（内部 API） ----------

  /** 上游没有 POST 创建接口，唯一入口是 `GET /release/new`（302 → /release/{id}/edit）。 */
  async createDraft(): Promise<number> {
    const { status, location } = await this.request("/release/new", { redirectManual: true });
    const match = location ? /\/release\/(\d+)\/edit/.exec(location) : null;
    if (!match) {
      throw new WorkplaceError(
        "UPSTREAM_ERROR",
        `草稿创建失败：未取得发行 ID（HTTP ${status}）。请先确认已在「我的实体」创建并同步至少一个艺人、厂牌、发行商和贡献者。`,
        status,
        location,
      );
    }
    return Number(match[1]);
  }

  async getRelease(releaseId: number): Promise<Record<string, unknown>> {
    const { body } = await this.request(`/api/release/${releaseId}`);
    return (body ?? {}) as Record<string, unknown>;
  }

  /** 私有 OSS 对象预览：上游校验归属后 307 重定向到带时效的签名 URL，取其 Location。 */
  async assetPreviewUrl(key: string): Promise<string> {
    const { location } = await this.request("/api/assets/preview", {
      query: { key },
      redirectManual: true,
    });
    if (!location) throw new WorkplaceError("UPSTREAM_ERROR", "上游未返回资源预览地址");
    return location;
  }

  async patchRelease(releaseId: number, body: Record<string, unknown>): Promise<Record<string, unknown>> {
    const res = await this.request(`/api/release/${releaseId}`, { method: "PATCH", body });
    return (res.body ?? {}) as Record<string, unknown>;
  }

  async uploadCover(releaseId: number, file: { buffer: Buffer; filename: string; mimeType: string }): Promise<Record<string, unknown>> {
    const form = new FormData();
    form.append("file", new Blob([new Uint8Array(file.buffer)], { type: file.mimeType }), file.filename);
    const res = await this.request(`/api/release/${releaseId}/cover`, { method: "POST", form });
    return (res.body ?? {}) as Record<string, unknown>;
  }

  /** 封面 OSS 直传：申请预签名 PUT 地址（上游 STORAGE_BACKEND=oss 时可用）。 */
  async coverPresign(releaseId: number, file: { filename: string; mimeType: string }): Promise<{ uploadUrl: string; key: string }> {
    const { body } = await this.request(`/api/release/${releaseId}/cover/presign`, {
      method: "POST",
      body: { filename: file.filename, content_type: file.mimeType },
    });
    const d = (body ?? {}) as Record<string, unknown>;
    return { uploadUrl: String(d.upload_url ?? ""), key: String(d.key ?? "") };
  }

  /** 确认 OSS 直传结果并写回发行封面。 */
  async coverConfirm(releaseId: number, key: string): Promise<Record<string, unknown>> {
    const { body } = await this.request(`/api/release/${releaseId}/cover/confirm`, { method: "POST", body: { key } });
    return (body ?? {}) as Record<string, unknown>;
  }

  /** 直接 PUT 到预签名地址（绝对 URL，不带上游鉴权头）。 */
  async putSignedObject(uploadUrl: string, buffer: Buffer, mimeType: string): Promise<void> {
    let res: Response;
    try {
      res = await fetch(uploadUrl, {
        method: "PUT",
        headers: { "Content-Type": mimeType },
        body: new Uint8Array(buffer),
        signal: AbortSignal.timeout(Math.max(this.timeoutMs, 120_000)),
      });
    } catch (e: any) {
      throw new WorkplaceError("UPSTREAM_ERROR", `OSS 直传失败：${e?.message ?? e}`);
    }
    if (!res.ok) throw new WorkplaceError("UPSTREAM_ERROR", `OSS 直传失败（HTTP ${res.status}）`, res.status);
  }

  /** 创建曲目音频上传会话（上游 OSS 模式时返回分片直传参数）。 */
  async createAudioSession(releaseId: number, payload: { filename: string; trackId?: number }): Promise<Record<string, unknown>> {
    const { body } = await this.request(`/api/release/${releaseId}/audio-sessions`, {
      method: "POST",
      body: { filename: payload.filename, track_id: payload.trackId ?? null },
    });
    return (body ?? {}) as Record<string, unknown>;
  }

  /** 申请音频分片直传地址。 */
  async presignAudioPart(releaseId: number, sessionId: string, partNumber: number): Promise<string> {
    const { body } = await this.request(`/api/release/${releaseId}/audio-sessions/${sessionId}/multipart/part`, {
      method: "POST",
      body: { part_number: partNumber },
    });
    return String((body as Record<string, unknown> | null)?.upload_url ?? "");
  }

  /** 完成音频上传会话（服务端合并分片、校验 WAV 并落库；大文件耗时较长）。 */
  async completeAudioSession(releaseId: number, sessionId: string): Promise<Record<string, unknown>> {
    const { body } = await this.request(`/api/release/${releaseId}/audio-sessions/${sessionId}/complete`, {
      method: "POST",
      timeoutMs: 180_000,
    });
    return (body ?? {}) as Record<string, unknown>;
  }

  /** 中止音频上传会话（尽力清理临时对象）。 */
  async abortAudioSession(releaseId: number, sessionId: string): Promise<void> {
    await this.request(`/api/release/${releaseId}/audio-sessions/${sessionId}`, { method: "DELETE" });
  }

  /** 声明证据 OSS 直传预签名。 */
  async evidencePresign(releaseId: number, payload: { evidenceType: string; filename: string; mimeType: string }): Promise<{ uploadUrl: string; key: string }> {
    const { body } = await this.request(`/api/release/${releaseId}/declaration-evidence/presign`, {
      method: "POST",
      body: { evidence_type: payload.evidenceType, filename: payload.filename, content_type: payload.mimeType },
    });
    const d = (body ?? {}) as Record<string, unknown>;
    return { uploadUrl: String(d.upload_url ?? ""), key: String(d.key ?? "") };
  }

  /** 确认声明证据 OSS 直传结果并写回发行。 */
  async evidenceConfirm(releaseId: number, payload: { evidenceType: string; key: string }): Promise<Record<string, unknown>> {
    const { body } = await this.request(`/api/release/${releaseId}/declaration-evidence/confirm`, {
      method: "POST",
      body: { evidence_type: payload.evidenceType, key: payload.key },
    });
    return (body ?? {}) as Record<string, unknown>;
  }

  async uploadDeclarationEvidence(
    releaseId: number,
    evidenceType: string,
    file: { buffer: Buffer; filename: string; mimeType: string },
  ): Promise<Record<string, unknown>> {
    const form = new FormData();
    form.append("evidence_type", evidenceType);
    form.append("file", new Blob([new Uint8Array(file.buffer)], { type: file.mimeType }), file.filename);
    const res = await this.request(`/api/release/${releaseId}/declaration-evidence`, { method: "POST", form });
    return (res.body ?? {}) as Record<string, unknown>;
  }

  async uploadTracks(releaseId: number, files: Array<{ buffer: Buffer; filename: string; mimeType: string }>): Promise<Record<string, unknown>> {
    const form = new FormData();
    for (const f of files) {
      form.append("files", new Blob([new Uint8Array(f.buffer)], { type: f.mimeType || "audio/wav" }), f.filename);
    }
    const res = await this.request(`/api/release/${releaseId}/tracks/upload-bulk`, { method: "POST", form });
    return (res.body ?? {}) as Record<string, unknown>;
  }

  async patchTrack(releaseId: number, trackId: number, body: Record<string, unknown>): Promise<Record<string, unknown>> {
    const res = await this.request(`/api/release/${releaseId}/tracks/${trackId}`, { method: "PATCH", body });
    return (res.body ?? {}) as Record<string, unknown>;
  }

  /** 单曲音频上传，对齐上游 `POST /api/release/{id}/tracks/{trackId}/audio`。 */
  async uploadTrackAudio(
    releaseId: number,
    trackId: number,
    file: { buffer: Buffer; filename: string; mimeType: string },
  ): Promise<Record<string, unknown>> {
    const form = new FormData();
    form.append("file", new Blob([new Uint8Array(file.buffer)], { type: file.mimeType || "audio/wav" }), file.filename);
    const res = await this.request(`/api/release/${releaseId}/tracks/${trackId}/audio`, { method: "POST", form });
    return (res.body ?? {}) as Record<string, unknown>;
  }

  /** 将同一套 contributors 覆盖应用到全部曲目。 */
  async applyContributorsToAll(releaseId: number, contributors: unknown[]): Promise<Record<string, unknown>> {
    const res = await this.request(`/api/release/${releaseId}/tracks/contributors/apply-all`, {
      method: "POST",
      body: { contributors },
    });
    return (res.body ?? {}) as Record<string, unknown>;
  }

  async updateContributors(releaseId: number, trackId: number, contributors: unknown[]): Promise<Record<string, unknown>> {
    const res = await this.request(`/api/release/${releaseId}/tracks/${trackId}/contributors`, {
      method: "PATCH",
      body: { contributors },
    });
    return (res.body ?? {}) as Record<string, unknown>;
  }

  async reorderTracks(releaseId: number, tracks: Array<{ track_id: number; disc_no: number; track_no: number }>): Promise<Record<string, unknown>> {
    const res = await this.request(`/api/release/${releaseId}/tracks/reorder`, { method: "POST", body: { tracks } });
    return (res.body ?? {}) as Record<string, unknown>;
  }

  async deleteTrack(releaseId: number, trackId: number): Promise<Record<string, unknown>> {
    const res = await this.request(`/api/release/${releaseId}/tracks/${trackId}`, { method: "DELETE" });
    return (res.body ?? {}) as Record<string, unknown>;
  }

  async qcGuard(releaseId: number): Promise<Record<string, unknown>> {
    const { body } = await this.request(`/api/release/${releaseId}/qc-guard`);
    return (body ?? {}) as Record<string, unknown>;
  }

  async submitRelease(releaseId: number): Promise<Record<string, unknown>> {
    // 上游提交会逐轨串行调用 ISRC Center 分配 ISRC，轨数多时远超默认 20s 超时
    const res = await this.request(`/api/release/${releaseId}/submit`, { method: "POST", timeoutMs: 180_000 });
    return (res.body ?? {}) as Record<string, unknown>;
  }

  // ---------- 目录 ----------
  // 用户侧实体（`/api/me/entities*`）直接返回 `{items}` / `{item}`，无移动网关信封。

  async listEntities(params: { entityType: string; q?: string; limit?: number }): Promise<unknown[]> {
    const { body } = await this.request("/api/me/entities", {
      query: { type: params.entityType, q: params.q, limit: params.limit },
    });
    const items = (body as Record<string, unknown> | null)?.items;
    return Array.isArray(items) ? items : [];
  }

  async getEntity(entityId: number): Promise<Record<string, unknown>> {
    const { body } = await this.request(`/api/me/entities/${entityId}`);
    return ((body as Record<string, unknown> | null)?.item ?? {}) as Record<string, unknown>;
  }

  async createEntity(
    entityType: string,
    payload: { name: string; country?: string | null; notes?: Record<string, unknown> | null },
  ): Promise<Record<string, unknown>> {
    const { body } = await this.request("/api/me/entities", {
      method: "POST",
      query: { type: entityType },
      body: { name: payload.name, country: payload.country, notes: payload.notes },
    });
    return ((body as Record<string, unknown> | null)?.item ?? {}) as Record<string, unknown>;
  }

  async updateEntity(
    entityId: number,
    payload: { name: string; country?: string | null; notes?: Record<string, unknown> | null },
  ): Promise<Record<string, unknown>> {
    const { body } = await this.request(`/api/me/entities/${entityId}`, {
      method: "PATCH",
      body: { name: payload.name, country: payload.country, notes: payload.notes },
    });
    return ((body as Record<string, unknown> | null)?.item ?? {}) as Record<string, unknown>;
  }

  async deleteEntity(entityId: number): Promise<void> {
    await this.request(`/api/me/entities/${entityId}`, { method: "DELETE" });
  }

  async uploadEntityAvatar(
    entityId: number,
    file: { buffer: Buffer; filename: string; mimeType: string },
  ): Promise<Record<string, unknown>> {
    const form = new FormData();
    form.append("file", new Blob([new Uint8Array(file.buffer)], { type: file.mimeType }), file.filename);
    const res = await this.request(`/api/me/entities/${entityId}/avatar`, { method: "POST", form });
    return (res.body ?? {}) as Record<string, unknown>;
  }

  /** 触发上游 Move Music（发行侧）实体同步：`POST /api/move-music/sync/entities/{id}`。 */
  async syncEntity(entityId: number, opts: { force?: boolean } = {}): Promise<Record<string, unknown>> {
    const res = await this.request(`/api/move-music/sync/entities/${entityId}`, {
      method: "POST",
      body: { execute: true, force: Boolean(opts.force) },
    });
    return (res.body ?? {}) as Record<string, unknown>;
  }

  /** 拉取上游流派名录（仅用于脚本重建本地快照，见 scripts/sync-genres.cjs）。 */
  async listGenres(): Promise<unknown[]> {
    const { body } = await this.request("/api/genres");
    const items = (body as Record<string, unknown> | null)?.items;
    return Array.isArray(items) ? items : [];
  }

  /** 拉取上游 DSP 上架门店规则（含 mandatory / SLA / optional 标记）。 */
  async listDspRules(): Promise<{ items: unknown[]; slaCost: number | null }> {
    const { body } = await this.request("/api/move-music/dsp-rules");
    const raw = (body ?? {}) as Record<string, unknown>;
    const items = Array.isArray(raw.items) ? raw.items : [];
    const slaCost = typeof raw.sla_cost === "number" && Number.isFinite(raw.sla_cost) ? raw.sla_cost : null;
    return { items, slaCost };
  }
}
