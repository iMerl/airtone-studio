import type { ContributorDto, EntityDetailDto, GenreDto, LanguageDto } from "@airtone/shared";
import { TRACK_REQUIRED_ROLES, YOUTUBE_FALSE_EXCLUDED_STORE_IDS, YOUTUBE_PREMIUM_ONLY_STORE_ID } from "./constants";
import type { CreditIssue, Tr } from "./types";

/** YouTube 声明互斥门店：开启声明排除 YouTube Premium(87)；关闭声明排除 CID/UGC 门店(77/65/81/80)。 */
export function youtubeExcludedStoreIds(youtubeDeclaration: boolean): string[] {
  return youtubeDeclaration ? [YOUTUBE_PREMIUM_ONLY_STORE_ID] : [...YOUTUBE_FALSE_EXCLUDED_STORE_IDS];
}

/** 角色文案 key：Primary Artist → primary_artist。 */
export function roleLabelKey(role: string): string {
  return role.trim().toLowerCase().replace(/\s+/g, "_");
}

/** 把上游/历史角色对齐到规范选项（忽略大小写）；未知角色原样返回以便回显。 */
export function normalizeContributorRole(role: string, roles: readonly string[]): string {
  const t = role.trim();
  if (!t) return "";
  return roles.find(r => r.toLowerCase() === t.toLowerCase()) ?? t;
}

export function trackRequiredRoles(language: string | null | undefined): readonly string[] {
  return (language ?? "").trim().toLowerCase() === "zxx"
    ? TRACK_REQUIRED_ROLES
    : [...TRACK_REQUIRED_ROLES, "Lyricist"];
}

/** 角色 → 期望实体类型（对齐上游 ROLE_ENTITY_TYPES）。 */
export function expectedEntityTypeForRole(role: string): string {
  const r = role.trim().toLowerCase();
  if (r === "publisher") return "publisher";
  if (r === "primary artist" || r === "featured artist") return "artist";
  return "contributor";
}

/** 实体是否已同步到分销（外部 ID 或同步状态为 synced/mapped）。 */
export function isEntitySynced(entity: EntityDetailDto | null | undefined): boolean {
  const mm = entity?.move_music;
  if (!mm) return false;
  const status = (mm.sync_status ?? "").toLowerCase();
  return Boolean(mm.external_id) || status === "synced" || status === "mapped";
}

/** 计算曲目必填演职员的问题项（缺失 / 未选实体 / 类型不符 / 未同步）。 */
export function creditIssuesFor(
  track: { language?: string | null; contributors?: ContributorDto[] | null },
  entityMap: Map<number, EntityDetailDto>,
  requireSync: boolean,
): CreditIssue[] {
  const issues: CreditIssue[] = [];
  const list = track.contributors ?? [];
  for (const role of trackRequiredRoles(track.language)) {
    const entries = list.filter(c => (c.role ?? "").trim().toLowerCase() === role.toLowerCase());
    if (entries.length === 0) {
      issues.push({ role, kind: "missing" });
      continue;
    }
    for (const c of entries) {
      if (c.entity_id == null) {
        issues.push({ role, kind: "entity" });
        continue;
      }
      const entity = entityMap.get(c.entity_id);
      if (!entity) {
        issues.push({ role, kind: "entity" });
        continue;
      }
      if (entity.entity_type.toLowerCase() !== expectedEntityTypeForRole(role)) {
        issues.push({ role, kind: "type" });
        continue;
      }
      if (requireSync && !isEntitySynced(entity)) issues.push({ role, kind: "sync" });
    }
  }
  return issues;
}

export function readImageSize(file: File): Promise<{ width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); resolve({ width: img.naturalWidth, height: img.naturalHeight }); };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("invalid image")); };
    img.src = url;
  });
}

/**
 * 压缩封面到上游网关可接受的大小：保持 3000×3000，转为 JPEG 并逐步降低质量。
 * 仅当原文件超过 maxBytes 时调用。
 */
export async function compressCoverImage(file: File, maxBytes: number): Promise<File> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("invalid image"));
      el.src = url;
    });
    const canvas = document.createElement("canvas");
    canvas.width = 3000;
    canvas.height = 3000;
    const ctx = canvas.getContext("2d");
    if (!ctx) return file;
    // 封面要求不透明：先铺白底，避免 PNG 透明区域转 JPEG 后变黑。
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

    let best: Blob | null = null;
    for (const quality of [0.92, 0.85, 0.78, 0.7, 0.6, 0.5, 0.42, 0.35]) {
      const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, "image/jpeg", quality));
      if (!blob) continue;
      best = blob;
      if (blob.size <= maxBytes) break;
    }
    if (!best) return file;
    const name = `${file.name.replace(/\.[^.]+$/, "") || "cover"}.jpg`;
    return new File([best], name, { type: "image/jpeg" });
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function formatClock(d: Date): string {
  const pad = (n: number): string => String(n).padStart(2, "0");
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

export function formatDuration(ms: number | null | undefined): string {
  if (!ms || ms <= 0) return "—";
  const total = Math.round(ms / 1000);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}

export function todayIso(): string {
  // 必须用本地日期：toISOString 为 UTC，东八区 00:00–08:00 会滞后一天
  const d = new Date();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${m}-${day}`;
}

export function releaseTypeLabel(tr: Tr, rt: string): string {
  const map: Record<string, string> = {
    SINGLE: "rt_single", EP: "rt_ep", ALBUM: "rt_album", COMPILATION: "rt_compilation",
  };
  const key = map[rt];
  return key ? tr(`builder.core.${key}`) : rt;
}

export function cidStrategyKey(s: string): string | null {
  if (s === "MONETIZE") return "cid_monetize";
  if (s === "TRACK") return "cid_track";
  if (s === "BLOCK") return "cid_block";
  return null;
}

export function genreLabel(g: GenreDto, lang: string): string {
  if (lang.startsWith("zh")) return g.name_zh ?? g.name_en ?? g.code;
  return g.name_en ?? g.name_zh ?? g.code;
}

export function languageLabel(l: LanguageDto, lang: string): string {
  const name = lang.startsWith("zh") ? (l.name_zh || l.name_en) : (l.name_en || l.name_zh);
  return name ? `${l.code} · ${name}` : l.code;
}

export function genreName(genres: GenreDto[], code: string | null, lang: string): string {
  if (!code) return "—";
  const g = genres.find(x => x.code === code);
  return g ? genreLabel(g, lang) : code;
}
