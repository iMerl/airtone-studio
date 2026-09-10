/** D2 skeleton，D3/D4 补充：speaker 归一化 + 合并短句 + 拆长句 + 置信度聚合 + 空值清洗 */
import type { LyricsGranularity, LyricsResult, LyricsSegment } from "@airtone/shared";

export interface PostProcessOptions {
  granularity: LyricsGranularity;
  punctuation: boolean;
  minSegmentSec?: number;
  maxSegmentSec?: number;
}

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

function safeSegment(s: any, idx: number): LyricsSegment | null {
  if (!s || typeof s !== "object") return null;
  let rawText = String(s.text ?? "").trim();
  let words: any[] | undefined;
  if (Array.isArray(s.words) && s.words.length) {
    const cleaned = s.words.map(safeWord).filter(Boolean) as any[];
    if (cleaned.length) {
      words = cleaned;
      if (!rawText) rawText = cleaned.map(w => w.word).join(" ").trim();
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
    ? src.segments.map(safeSegment).filter(Boolean) as LyricsSegment[]
    : [];
  const fullText = (src.full_text && typeof src.full_text === "string")
    ? String(src.full_text).trim()
    : segs.map(s => s.text).join(" ").trim();
  const langProb = Number(src.language_probability);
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
    full_text: segments.map(s => s.text).join(" ").trim(),
  };
}

export type { LyricsSegment };
