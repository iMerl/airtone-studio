import { Injectable, Logger } from "@nestjs/common";
import type { AppVersionDto, UpdateCheckDto, UpdateNotesDto } from "@airtone/shared";

const OFFICIAL_MANIFEST_URLS = [
  process.env.AIRTONE_UPDATE_MANIFEST_URL?.trim(),
  "https://airstone.melosian.com/version.json",
  "https://airtone.melosian.com/version.json",
].filter((u): u is string => !!u);

const GITHUB_REPO = process.env.AIRTONE_UPDATE_GITHUB_REPO?.trim() || "";
const DEFAULT_DOWNLOAD_PAGE = "https://airstone.melosian.com/download.html";
const CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const FETCH_TIMEOUT_MS = 3000;

interface RawManifest {
  latest?: unknown;
  version?: unknown;
  notes?: unknown;
  released_at?: unknown;
  download_page?: unknown;
  downloads?: unknown;
}

interface ResolvedManifest {
  latest: string;
  notes: UpdateNotesDto;
  released_at: string | null;
  download_page_url: string;
  download_url: string | null;
  source: "official" | "github";
}

function normalizeVersion(raw: unknown): string {
  return String(raw ?? "").trim().replace(/^v/i, "");
}

function parseVersionParts(v: string): number[] {
  return normalizeVersion(v)
    .split(/[.+-]/)
    .slice(0, 3)
    .map((n) => parseInt(n, 10) || 0);
}

function isNewer(latest: string, current: string): boolean {
  const a = parseVersionParts(latest);
  const b = parseVersionParts(current);
  for (let i = 0; i < 3; i += 1) {
    const x = a[i] ?? 0;
    const y = b[i] ?? 0;
    if (x !== y) return x > y;
  }
  return false;
}

function normalizeNotes(raw: unknown): UpdateNotesDto {
  if (typeof raw === "string") return { zh: raw, en: raw, ja: raw };
  if (raw && typeof raw === "object") {
    const o = raw as Record<string, unknown>;
    const pick = (k: string) => (typeof o[k] === "string" ? (o[k] as string) : undefined);
    return { zh: pick("zh"), en: pick("en"), ja: pick("ja") };
  }
  return {};
}

function platformKey(): "win" | "macArm" | "macIntel" | "linux" {
  if (process.platform === "win32") return "win";
  if (process.platform === "darwin") return process.arch === "arm64" ? "macArm" : "macIntel";
  return "linux";
}

function pickDownloadUrl(downloads: unknown): string | null {
  if (!downloads || typeof downloads !== "object") return null;
  const entry = (downloads as Record<string, unknown>)[platformKey()];
  if (typeof entry === "string") return entry;
  if (entry && typeof entry === "object") {
    const o = entry as Record<string, unknown>;
    const intl = typeof o.intl === "string" ? o.intl : null;
    const cn = typeof o.cn === "string" ? o.cn : null;
    return intl || cn;
  }
  return null;
}

function buildGithubDownloads(release: any): Record<string, { intl?: string }> {
  const assets: any[] = Array.isArray(release?.assets) ? release.assets : [];
  const pick = (re: RegExp): string | undefined => {
    const hit = assets.find((a) => typeof a?.name === "string" && re.test(a.name) && typeof a?.browser_download_url === "string");
    return hit?.browser_download_url;
  };
  return {
    win: { intl: pick(/win(32|64)?[-_.]?(x64|amd64)?.*\.(zip|exe)$/i) },
    macArm: { intl: pick(/mac.*(arm64|aarch64|apple).*\.(zip|dmg)$/i) },
    macIntel: { intl: pick(/mac.*(x64|intel|amd64).*\.(zip|dmg)$/i) },
  };
}

@Injectable()
export class AppInfoService {
  private readonly logger = new Logger(AppInfoService.name);
  private cache: { at: number; data: ResolvedManifest } | null = null;

  public getVersion(): AppVersionDto {
    return {
      version: process.env.AIRTONE_APP_VERSION?.trim() || "0.1.0-dev",
      build_date: process.env.AIRTONE_BUILD_DATE?.trim() || null,
      platform: process.platform,
      arch: process.arch,
    };
  }

  private async fetchJson(url: string, headers?: Record<string, string>): Promise<any | null> {
    try {
      const res = await fetch(url, {
        headers: { "User-Agent": "AirTone-Studio-Desktop", ...headers },
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
        cache: "no-store",
      } as RequestInit);
      if (!res.ok) {
        this.logger.warn(`update manifest ${url} → HTTP ${res.status}`);
        return null;
      }
      return await res.json();
    } catch (e: any) {
      this.logger.warn(`update manifest ${url} → ${e?.message ?? e}`);
      return null;
    }
  }

  private async fetchOfficial(): Promise<ResolvedManifest | null> {
    for (const url of OFFICIAL_MANIFEST_URLS) {
      const raw = await this.fetchJson(url) as RawManifest | null;
      if (!raw) continue;
      const latest = normalizeVersion(raw.latest ?? raw.version);
      if (!latest) continue;
      return {
        latest,
        notes: normalizeNotes(raw.notes),
        released_at: typeof raw.released_at === "string" ? raw.released_at : null,
        download_page_url: typeof raw.download_page === "string" && raw.download_page ? raw.download_page : DEFAULT_DOWNLOAD_PAGE,
        download_url: pickDownloadUrl(raw.downloads),
        source: "official",
      };
    }
    return null;
  }

  private async fetchGithub(): Promise<ResolvedManifest | null> {
    if (!GITHUB_REPO) return null;
    const release = await this.fetchJson(`https://api.github.com/repos/${GITHUB_REPO}/releases/latest`, {
      Accept: "application/vnd.github+json",
    });
    if (!release) return null;
    const latest = normalizeVersion(release.tag_name ?? release.name);
    if (!latest) return null;
    return {
      latest,
      notes: normalizeNotes(release.body ?? ""),
      released_at: typeof release.published_at === "string" ? release.published_at : null,
      download_page_url: typeof release.html_url === "string" && release.html_url ? release.html_url : DEFAULT_DOWNLOAD_PAGE,
      download_url: pickDownloadUrl(buildGithubDownloads(release)),
      source: "github",
    };
  }

  private async resolveManifest(): Promise<ResolvedManifest | null> {
    if (this.cache && Date.now() - this.cache.at < CACHE_TTL_MS) return this.cache.data;
    const resolved = (await this.fetchOfficial()) ?? (await this.fetchGithub());
    if (resolved) this.cache = { at: Date.now(), data: resolved };
    return resolved;
  }

  public async checkUpdate(): Promise<UpdateCheckDto> {
    const current = this.getVersion().version;
    const manifest = await this.resolveManifest();
    if (!manifest) {
      return {
        current,
        latest: current,
        has_update: false,
        notes: {},
        released_at: null,
        download_url: null,
        download_page_url: DEFAULT_DOWNLOAD_PAGE,
        source: "none",
      };
    }
    return {
      current,
      latest: manifest.latest,
      has_update: isNewer(manifest.latest, current),
      notes: manifest.notes,
      released_at: manifest.released_at,
      download_url: manifest.download_url,
      download_page_url: manifest.download_page_url,
      source: manifest.source,
    };
  }
}
