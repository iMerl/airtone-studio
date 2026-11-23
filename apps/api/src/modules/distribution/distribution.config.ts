import * as crypto from "crypto";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";

/**
 * 发行模块配置。
 *
 * 遵循「全局开关放 .env、默认稳妥」约定：
 * - AIRTONE_DISTRIBUTION_ENABLED   是否启用（默认 true）
 * - AIRTONE_WORKPLACE_BASE_URL     上游地址（默认国际站）
 * - AIRTONE_WORKPLACE_TIMEOUT_MS   上游请求超时（默认 20000）
 * - AIRTONE_DISTRIBUTION_MAX_TRACKS 单张发行最大曲目数（默认 20，与上游一致）
 * - AIRTONE_CREDENTIAL_SECRET      凭证加密密钥（缺失时使用数据目录下的本地随机密钥）
 */
export const DEFAULT_WORKPLACE_BASE_URL = "https://workplace.melosian.com";
const KEY_FILE_NAME = "distribution.key";

function workspaceRoot(): string {
  const env = process.env.AIRTONE_WORKSPACE_ROOT?.trim();
  return env ? path.resolve(env) : process.cwd();
}

function dataDir(): string {
  const ws = workspaceRoot();
  return (process.env.AIRTONE_DATA_DIR ?? "{WORKSPACE}/workspace/data")
    .replace(/\{HOME\}/g, os.homedir())
    .replace(/\{WORKSPACE\}/g, ws)
    .replace(/\{AIRTONE_HOME\}/g, path.join(ws, "workspace", "data"));
}

let cachedSecret: string | null = null;

/**
 * 凭证加密密钥。
 *
 * 优先读环境变量；未配置时在数据目录生成并持久化一个随机密钥（0600），
 * 避免因缺少可选配置导致整个 API 无法启动。
 */
export function resolveCredentialSecret(): string {
  const env = (process.env.AIRTONE_CREDENTIAL_SECRET ?? "").trim();
  if (env) return env;
  if (cachedSecret) return cachedSecret;

  const dir = dataDir();
  const file = path.join(dir, KEY_FILE_NAME);
  try {
    if (fs.existsSync(file)) {
      const existing = fs.readFileSync(file, "utf8").trim();
      if (existing) {
        cachedSecret = existing;
        return existing;
      }
    }
    const generated = crypto.randomBytes(32).toString("hex");
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(file, generated, { mode: 0o600 });
    cachedSecret = generated;
    return generated;
  } catch {
    if (!cachedSecret) cachedSecret = crypto.randomBytes(32).toString("hex");
    return cachedSecret;
  }
}

export function distributionEnabled(): boolean {
  return (process.env.AIRTONE_DISTRIBUTION_ENABLED ?? "true").trim().toLowerCase() !== "false";
}

export function defaultWorkplaceBaseUrl(): string {
  return (process.env.AIRTONE_WORKPLACE_BASE_URL ?? DEFAULT_WORKPLACE_BASE_URL)
    .trim()
    .replace(/\/+$/, "");
}

export function workplaceTimeoutMs(): number {
  const n = Number(process.env.AIRTONE_WORKPLACE_TIMEOUT_MS ?? 20000);
  return Number.isFinite(n) && n > 0 ? n : 20000;
}

export function distributionMaxTracks(): number {
  const n = Number(process.env.AIRTONE_DISTRIBUTION_MAX_TRACKS ?? 20);
  if (!Number.isFinite(n) || n <= 0) return 20;
  return Math.min(20, Math.floor(n));
}

export function normalizeBaseUrl(raw: string | undefined | null): string {
  const v = (raw ?? "").trim().replace(/\/+$/, "");
  return v || defaultWorkplaceBaseUrl();
}
