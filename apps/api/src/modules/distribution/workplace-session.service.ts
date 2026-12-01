import { Injectable, Logger, ServiceUnavailableException } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { Repository } from "typeorm";
import type { DistributionAccountDto } from "@airtone/shared";
import { DistributionAccountEntity } from "../../database/entities/all-entities";
import { decryptSecret, encryptSecret } from "./crypto";
import { normalizeBaseUrl, resolveCredentialSecret } from "./distribution.config";
import { WorkplaceClient, WorkplaceError } from "./workplace.client";

/** 上游主站令牌有效期（ACCESS_TOKEN_EXPIRE_MINUTES=1440）。 */
const TOKEN_TTL_MS = 24 * 60 * 60 * 1000;

function toIso(value: Date | string | null | undefined): string | null {
  if (!value) return null;
  if (value instanceof Date) return value.toISOString();
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? String(value) : parsed.toISOString();
}

export interface LoginOutcome {
  needsOtp: boolean;
  otpTicket: string | null;
  resendAfter: number | null;
  account: DistributionAccountDto | null;
}

/**
 * 账号会话：登录两阶段（密码 → 邮箱验证码）、令牌加密持久化与失效处理。
 */
@Injectable()
export class WorkplaceSessionService {
  private readonly logger = new Logger(WorkplaceSessionService.name);
  /** 登录第一阶段（要求验证码）暂存的上下文，供第二阶段核对。 */
  private pendingOtp: { baseUrl: string; email: string } | null = null;

  constructor(
    @InjectRepository(DistributionAccountEntity) private readonly repo: Repository<DistributionAccountEntity>,
  ) {}

  async getAccountRow(): Promise<DistributionAccountEntity | null> {
    const rows = await this.repo.find({ order: { id: "DESC" }, take: 1 });
    return rows[0] ?? null;
  }

  async getAccount(): Promise<DistributionAccountDto | null> {
    const row = await this.getAccountRow();
    if (!row) return null;
    let token: string | null = null;
    try {
      token = decryptSecret(row.token_enc, resolveCredentialSecret());
    } catch {
      this.logger.warn("账号令牌解密失败，按未连接处理");
      return null;
    }
    if (!token) return null;
    return {
      connected: true,
      base_url: row.base_url,
      email: row.email,
      nickname: row.user_nickname,
      role: row.user_role,
      quota_balance: null,
      token_expire_at: toIso(row.token_expire_at),
    };
  }

  /** 同步本地会话缓存的昵称（上游资料更新后调用）。 */
  async updateNickname(nickname: string | null): Promise<void> {
    const row = await this.getAccountRow();
    if (!row) return;
    row.user_nickname = nickname;
    await this.repo.save(row);
  }

  /** 取得带令牌的上游客户端；未连接时抛 503。 */
  async getClient(): Promise<WorkplaceClient> {
    const row = await this.getAccountRow();
    if (!row) throw new ServiceUnavailableException({ error: "NOT_CONNECTED", message: "尚未连接 Melosian Workplace 账号" });
    let token: string;
    try {
      token = decryptSecret(row.token_enc, resolveCredentialSecret());
    } catch {
      throw new ServiceUnavailableException({ error: "NOT_CONNECTED", message: "本地凭证无法解密，请重新登录" });
    }
    if (!token) throw new ServiceUnavailableException({ error: "NOT_CONNECTED", message: "尚未连接 Melosian Workplace 账号" });
    return new WorkplaceClient({ baseUrl: row.base_url, token });
  }

  private async persist(params: {
    baseUrl: string;
    email: string;
    token: string;
    nickname: string | null;
    role: string | null;
  }): Promise<DistributionAccountDto> {
    const secret = resolveCredentialSecret();
    // 单账号模型：先清空历史行，避免遗留凭证
    await this.repo.clear();
    await this.repo.save(
      this.repo.create({
        base_url: params.baseUrl,
        email: params.email,
        token_enc: encryptSecret(params.token, secret),
        token_expire_at: new Date(Date.now() + TOKEN_TTL_MS),
        user_nickname: params.nickname,
        user_role: params.role,
      }),
    );
    return (await this.getAccount()) as DistributionAccountDto;
  }

  private async fetchProfile(client: WorkplaceClient): Promise<{ nickname: string | null; role: string | null }> {
    try {
      const me = await client.me();
      return { nickname: me.nickname, role: me.role };
    } catch (e) {
      this.logger.warn(`读取上游用户信息失败：${e instanceof Error ? e.message : e}`);
      return { nickname: null, role: null };
    }
  }

  /** 第一阶段：提交邮箱/密码。可能直接建立会话，也可能要求邮箱验证码。 */
  async login(params: { baseUrl?: string; email: string; password: string }): Promise<LoginOutcome> {
    const baseUrl = normalizeBaseUrl(params.baseUrl);
    const email = params.email.trim();
    const client = new WorkplaceClient({ baseUrl });
    const result = await client.login(email, params.password);

    if (result.otpRequired) {
      if (!result.otpTicket) {
        throw new WorkplaceError("UPSTREAM_ERROR", "上游要求验证码但未返回票据");
      }
      this.pendingOtp = { baseUrl, email };
      return { needsOtp: true, otpTicket: result.otpTicket, resendAfter: result.resendAfter, account: null };
    }

    if (!result.accessToken) {
      throw new WorkplaceError("UPSTREAM_ERROR", "上游未返回访问令牌");
    }
    this.pendingOtp = null;
    const authed = new WorkplaceClient({ baseUrl, token: result.accessToken });
    const profile = await this.fetchProfile(authed);
    const account = await this.persist({
      baseUrl,
      email,
      token: result.accessToken,
      nickname: profile.nickname,
      role: profile.role,
    });
    return { needsOtp: false, otpTicket: null, resendAfter: null, account };
  }

  /** 第二阶段：用票据 + 验证码换取令牌。 */
  async verifyOtp(params: { otpTicket: string; code: string }): Promise<DistributionAccountDto> {
    const pending = this.pendingOtp;
    if (!pending) {
      throw new WorkplaceError("AUTH_SESSION_EXPIRED", "验证码会话已过期，请重新登录");
    }
    const client = new WorkplaceClient({ baseUrl: pending.baseUrl });
    const { accessToken } = await client.verifyOtp(params.otpTicket, params.code.trim());
    this.pendingOtp = null;
    const authed = new WorkplaceClient({ baseUrl: pending.baseUrl, token: accessToken });
    const profile = await this.fetchProfile(authed);
    return this.persist({
      baseUrl: pending.baseUrl,
      email: pending.email,
      token: accessToken,
      nickname: profile.nickname,
      role: profile.role,
    });
  }

  async logout(): Promise<void> {
    this.pendingOtp = null;
    const row = await this.getAccountRow();
    if (row) {
      try {
        const token = decryptSecret(row.token_enc, resolveCredentialSecret());
        await new WorkplaceClient({ baseUrl: row.base_url, token }).logout();
      } catch (e) {
        this.logger.warn(`上游登出失败（忽略）：${e instanceof Error ? e.message : e}`);
      }
      await this.repo.delete({ id: row.id });
    }
  }

  /** 上游返回 401 → 清空本地会话（令牌已不可用）。 */
  async clearOnAuthFailure(): Promise<void> {
    const row = await this.getAccountRow();
    if (row) await this.repo.delete({ id: row.id });
  }

  async resendCode(params: { baseUrl?: string; email: string; purpose?: string }): Promise<void> {
    const baseUrl = normalizeBaseUrl(params.baseUrl);
    await new WorkplaceClient({ baseUrl }).sendEmailCode(params.email.trim(), params.purpose ?? "login");
  }
}
