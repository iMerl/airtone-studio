/** D2 skeleton，D3/D4 补充：speaker 归一化 + 合并短句 + 拆长句 + 置信度聚合 + 空值清洗 */
import type { LyricsGranularity, LyricsResult, LyricsSegment } from "@airtone/shared";

export interface PostProcessOptions {
  granularity: LyricsGranularity;
  punctuation: boolean;
  minSegmentSec?: number;
  maxSegmentSec?: number;
}

// ============================================================
// 语言 → 词间分隔策略（Language → Word Separator）
// 策略矩阵：
//   SPACE_LANGS  空格语言（英/法/德/西/葡/意/俄/阿拉伯/泰米尔/越南/印尼/马来/土耳其等）
//                → words 间强制 " "
//   CJK_LANGS    汉字/日语/韩语/泰语/老挝/高棉/缅甸（字符紧排，无空格）
//                → words 间 ""
//   TH/LO        泰/老（词间无空格，子词会连写，words 间也 ""）
//   MIXED 策略： 每次取相邻两个 word，按「右侧首字符归属」决定是否加空格
//                - 任一侧命中 CJK → 不加
//                - 任一侧是纯标点 → 不加（避免 "hello , world" 空格错位）
//                - 其余 → 加 " "
// ============================================================

const SPACE_LANG_CODES = new Set<string>([
  "en", "fr", "de", "es", "pt", "it", "nl", "pl", "sv", "da", "no", "fi",
  "cs", "sk", "hu", "ro", "bg", "hr", "sr", "sl", "et", "lv", "lt", "el",
  "ru", "uk", "be", "kk", "uz", "az", "ka", "hy",
  "vi", "id", "ms", "tl", "tr", "kk", "eu", "ca", "gl", "sq", "is", "ga",
  "cy", "mt", "mk", "bs",
  "ar", "he", "fa", "ur", "ps", "ku", "hi", "mr", "bn", "gu", "pa", "ta",
  "te", "kn", "ml", "si", "ne", "as", "or", "sw", "yo", "ha", "ig",
  "af", "sw", "zu", "xh",
]);

const CJK_LANG_CODES = new Set<string>([
  "zh", "zh-cn", "zh-tw", "zh-hk", "zh-sg", "ko", "ja",
  "th", "lo", "km", "my", "bo",
]);

function isCjkChar(ch: string): boolean {
  if (!ch) return false;
  const c = ch.codePointAt(0) ?? 0;
  return (
    // CJK Unified Ideographs / Ext A-F
    (c >= 0x4E00 && c <= 0x9FFF) ||
    (c >= 0x3400 && c <= 0x4DBF) ||
    (c >= 0x20000 && c <= 0x2A6DF) ||
    (c >= 0x2A700 && c <= 0x2B73F) ||
    (c >= 0x2B740 && c <= 0x2B81F) ||
    (c >= 0x2B820 && c <= 0x2CEAF) ||
    // Hangul Syllables / Jamo
    (c >= 0xAC00 && c <= 0xD7AF) ||
    (c >= 0x1100 && c <= 0x11FF) ||
    (c >= 0x3130 && c <= 0x318F) ||
    // Hiragana / Katakana / Half-width Katakana
    (c >= 0x3040 && c <= 0x30FF) ||
    (c >= 0xFF66 && c <= 0xFF9F) ||
    // Thai / Lao / Khmer / Myanmar / Tibetan
    (c >= 0x0E00 && c <= 0x0E7F) ||
    (c >= 0x0E80 && c <= 0x0EFF) ||
    (c >= 0x1780 && c <= 0x17FF) ||
    (c >= 0x1000 && c <= 0x109F) ||
    (c >= 0x0F00 && c <= 0x0FFF)
  );
}

/** 纯标点/符号（不分词两侧都不加空格的字符） */
const PUNCT_RE = /^[\s\u3000\p{P}\p{S}\u266a-\u266b♪♫♬\u2669-\u266c]+$/u;

function isPunctOnly(s: string): boolean {
  if (!s) return true;
  return PUNCT_RE.test(s);
}

function needsSpaceBetween(a: string, b: string, languageHint?: string): boolean {
  const A = (a || "").trim();
  const B = (b || "").trim();
  if (!A || !B) return false;
  // 任一侧纯标点（♪、逗号、引号、括号）→ 不加分隔
  if (isPunctOnly(A) || isPunctOnly(B)) return false;
  // 命中语言层提示时快速路径
  const hint = (languageHint || "").toLowerCase();
  if (SPACE_LANG_CODES.has(hint)) return true;
  if (CJK_LANG_CODES.has(hint)) return false;
  // MIXED：看字符归属
  const firstB = B.charAt(0);
  const lastA = A.charAt(A.length - 1);
  if (isCjkChar(firstB) || isCjkChar(lastA)) return false;
  return true;
}

/** 依语言策略拼接 words 成 segment.text */
function joinWords(words: Array<{ word: string }>, languageHint?: string): string {
  if (!words || !words.length) return "";
  let out = "";
  let prev = "";
  for (const w of words) {
    const cur = String(w && w.word || "").trim();
    if (!cur) continue;
    if (!out) {
      out = cur;
    } else {
      out += needsSpaceBetween(prev, cur, languageHint) ? " " + cur : cur;
    }
    prev = cur;
  }
  return out;
}

/** 依语言策略拼接 segments[].text 成 full_text */
function joinSegments(segs: LyricsSegment[], languageHint?: string): string {
  if (!segs || !segs.length) return "";
  let out = "";
  let prev = "";
  for (const s of segs) {
    const cur = String(s.text || "").trim();
    if (!cur) continue;
    if (!out) {
      out = cur;
    } else {
      out += needsSpaceBetween(prev, cur, languageHint) ? " " + cur : cur;
    }
    prev = cur;
  }
  return out;
}

// ============================================================
// 原有清洗链（safeWord/safeSegment）嵌入语言策略
// ============================================================

function safeWord(word: any): { word: string } | null {
  if (!word || typeof word !== "object") return null;
  const w = String(word.word ?? "").trim();
  if (!w) return null;
  const start = Number(word.start);
  const end = Number(word.end);
  const prob = Number(word.prob);
  return {
    word: w,
    start: Number.isFinite(start) && start >= 0 ? start : 0,
    end: Number.isFinite(end) && end >= 0 ? end : 0,
    prob: Number.isFinite(prob) && prob >= 0 && prob <= 1 ? prob : 1,
  } as any;
}

function safeSegment(s: any, idx: number, languageHint?: string): LyricsSegment | null {
  if (!s || typeof s !== "object") return null;
  let rawText = String(s.text ?? "").trim();
  let words: any[] | undefined;
  if (Array.isArray(s.words) && s.words.length) {
    const cleaned = s.words.map(safeWord).filter(Boolean) as any[];
    if (cleaned.length) {
      words = cleaned;
      // 修复：Xenova 原 seg.text 常出现「英文无空格拼接」或「CJK 多空格」脏值。
      // 无论 rawText 是否为空，只要有 words 就按语言策略重拼 text，保证一致性。
      const rebuilt = joinWords(cleaned, languageHint);
      if (rebuilt) rawText = rebuilt;
    }
  }
  const text = rawText || "[空段]";
  const start = Number(s.start);
  const end = Number(s.end);
  const confidence = Number(s.confidence);
  return {
    id: idx,
    start: Number.isFinite(start) && start >= 0 ? start : 0,
    end: Number.isFinite(end) && end >= 0 ? end : (start || 0) + 0.1,
    text,
    confidence: Number.isFinite(confidence) && confidence >= 0 && confidence <= 1 ? confidence : 1,
    words,
  };
}

export function normalizeLyricsResult(raw: any): LyricsResult {
  const src = raw && typeof raw === "object" ? raw : {};
  const lang = String(src.language || "zh").trim() || "zh";
  const duration = Number(src.duration_sec);
  const segs: LyricsSegment[] = Array.isArray(src.segments)
    ? src.segments.map((s: any, i: number) => safeSegment(s, i, lang)).filter(Boolean) as LyricsSegment[]
    : [];
  const langProb = Number(src.language_probability);
  const segsJoined = joinSegments(segs, lang);
  const fullText = (src.full_text && typeof src.full_text === "string" && src.full_text.trim())
    ? String(src.full_text).trim()
    : segsJoined;
  return {
    task_id: src.task_id ? String(src.task_id) : undefined,
    language: lang,
    language_probability: Number.isFinite(langProb) && langProb >= 0 && langProb <= 1 ? langProb : 1,
    duration_sec: Number.isFinite(duration) && duration >= 0 ? duration : 0,
    segments: segs.map((s, i) => ({ ...s, id: i })),
    full_text: fullText,
  };
}

export function postprocessLyrics(ai: LyricsResult, opts: PostProcessOptions): LyricsResult {
  const cleaned = normalizeLyricsResult(ai);
  const segments = cleaned.segments.map<LyricsSegment>((s, i) => ({
    id: i,
    start: s.start,
    end: s.end,
    text: s.text,
    confidence: s.confidence ?? 1,
    words: s.words,
  }));
  return {
    task_id: cleaned.task_id,
    language: cleaned.language,
    language_probability: cleaned.language_probability,
    duration_sec: cleaned.duration_sec,
    segments,
    full_text: joinSegments(segments, cleaned.language),
  };
}

export type { LyricsSegment };
