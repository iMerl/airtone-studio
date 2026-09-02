import { CanActivate, ExecutionContext, ForbiddenException, Injectable, Logger } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { IsNull, Repository } from "typeorm";
import * as crypto from "crypto";
import { SettingKVEntity } from "../../database/entities/all-entities";

@Injectable()
export class SimpleApiKeyGuard implements CanActivate {
  private readonly logger = new Logger(SimpleApiKeyGuard.name);
  private cachedDbKey: string | null = null;
  private cacheAt = 0;
  private readonly CACHE_MS = 10_000;

  constructor(
    @InjectRepository(SettingKVEntity) private readonly kvRepo: Repository<SettingKVEntity>,
  ) {}

  private async fetchDbKey(): Promise<string | null> {
    if (this.cacheAt && Date.now() - this.cacheAt < this.CACHE_MS) return this.cachedDbKey;
    const row = await this.kvRepo.findOne({ where: { setting_key: "api_key_protect", user_id: IsNull() } });
    let v: string | null = null;
    if (row) try { v = JSON.parse(row.value_json) as string; } catch { v = null; }
    this.cachedDbKey = v ?? "";
    this.cacheAt = Date.now();
    return this.cachedDbKey;
  }

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const env = (process.env.AIRTONE_API_KEY ?? "").trim();
    const db = (await this.fetchDbKey() ?? "").trim();
    const expected = env || db;

    if (!expected) return true; // 未配置 → 免鉴权（单机模式）

    const type = ctx.getType();
    let given = "";

    if (type === "http") {
      const req = ctx.switchToHttp().getRequest<{ headers: Record<string, string | string[] | undefined>; query: Record<string, string | undefined> }>();
      const h1 = req.headers["x-api-key"];
      const h2 = req.headers["authorization"];
      const h1s = Array.isArray(h1) ? h1[0] ?? "" : (h1 ?? "");
      const h2s = Array.isArray(h2) ? h2[0] ?? "" : (h2 ?? "");
      given = h1s || (h2s ? (h2s.startsWith("Bearer ") ? h2s.slice(7) : h2s) : "") || (req.query.api_key ?? "");
    } else {
      const client = (ctx as any).switchToWs?.();
      if (client) {
        const sockRaw = client.getClient();
        const queryKey = sockRaw?.handshake?.query?.api_key as string | undefined;
        const authKey = sockRaw?.handshake?.headers?.authorization as string | undefined;
        given = (queryKey ?? "") || (authKey ?? "");
      }
    }

    given = (given ?? "").trim();

    // 时序安全比较（防止 timing attack）
    const exp = expected;
    const a = Buffer.from(exp); const b = Buffer.from(given);
    if (a.length !== b.length) {
      this.logger.warn("ApiKeyGuard 拒绝：长度不匹配");
      throw new ForbiddenException("Invalid API Key (check length)");
    }
    if (!crypto.timingSafeEqual(a, b)) {
      this.logger.warn("ApiKeyGuard 拒绝：密钥不匹配");
      throw new ForbiddenException("Invalid API Key");
    }
    return true;
  }
}
