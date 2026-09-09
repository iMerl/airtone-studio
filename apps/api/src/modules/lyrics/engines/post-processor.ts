/** D2 skeleton，D3/D4 补充：speaker 归一化 + 合并短句 + 拆长句 + 置信度聚合 */
import type { LyricsGranularity, LyricsResult, LyricsSegment } from "@airtone/shared";

export interface PostProcessOptions {
  granularity: LyricsGranularity;
  punctuation: boolean;
  minSegmentSec?: number;
  maxSegmentSec?: number;
}

export function postprocessLyrics(ai: LyricsResult, opts: PostProcessOptions): LyricsResult {
  // D2 直接返回；D4 注入切分/合并逻辑
  const segments = ai.segments.map<LyricsSegment>((s, i) => ({
    id: i,
    start: s.start,
    end: s.end,
    text: s.text,
    confidence: s.confidence ?? 1,
    words: s.words,
  }));
  return {
    task_id: ai.task_id,
    language: ai.language,
    language_probability: ai.language_probability,
    duration_sec: ai.duration_sec,
    segments,
    full_text: segments.map(s => s.text).join(" ").trim(),
  };
}

export type { LyricsSegment };
