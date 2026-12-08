import type { CSSProperties } from "react";

// ===== 样式 tokens =====
export const INPUT = "w-full rounded-md border px-3 py-2 bg-[var(--bg-primary)] outline-none text-sm disabled:opacity-50";
export const SMALL = "rounded-md border px-2 py-1.5 text-xs bg-[var(--bg-primary)] outline-none";
export const borderStyle: CSSProperties = { borderColor: "var(--border-primary)", color: "var(--fg-primary)" };

// ===== 演职员角色 =====
/** 曲目级演职员角色：严格对齐 Move Music 官方 8 角色 + Publisher，回传上游须保持标题大小写。 */
export const TRACK_CONTRIBUTOR_ROLES = [
  "Arranger", "Composer", "Conductor", "Lyricist", "Engineer",
  "Mixer", "Orchestra", "Producer", "Publisher",
] as const;

/** 发行级演职员角色（对齐上游 release builder）。 */
export const RELEASE_CONTRIBUTOR_ROLES = ["Primary Artist", "Featured Artist"] as const;

/** 曲目级必填角色（对齐上游 release_readiness：ZXX 纯音乐免 Lyricist）。 */
export const TRACK_REQUIRED_ROLES = ["Composer", "Arranger", "Publisher"] as const;

// ===== 门店规则 =====
/** 上游硬编码的 YouTube 相关门店 id（对齐 move_music_validation_service）。 */
export const YOUTUBE_PREMIUM_ONLY_STORE_ID = "87";
export const YOUTUBE_CID_BUNDLE_STORE_ID = "77";
export const YOUTUBE_FALSE_EXCLUDED_STORE_IDS = ["77", "65", "81", "80"];
/** AirTone 不销售 SLA 计划，标准发行不可选 SLA 门店。 */
export const SLA_ENABLED = false;
/** 上游 CONDITIONAL 门店 id（Beatport / Traxsource / Junodownload）。 */
export const CONDITIONAL_STORE_IDS = ["6", "8", "12"];

// ===== 语言 =====
/** 上游优先展示的常用语言，其余归入「全部语言」（对齐 _splitLanguages）。 */
export const FREQUENT_LANGUAGE_CODES = ["zxx", "en", "zh", "cmn", "cmn_hans", "cmn_hant", "es", "es_419", "ja", "ko", "vi", "la"];

// ===== 封面上传 =====
/** 与上游封面校验上限一致（10MB）；OSS 直传不受网关请求体限制。 */
export const MAX_COVER_BYTES = 10 * 1024 * 1024;
/** 上游网关（nginx）请求体上限约 1MB：OSS 直传不可用时需压缩到该值以下重试。 */
export const COVER_UPLOAD_MAX_BYTES = 900 * 1024;
export const COVER_MIME = ["image/jpeg", "image/png", "image/webp"];
