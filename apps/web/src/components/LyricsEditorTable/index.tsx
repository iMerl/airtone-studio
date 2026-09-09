import React, { useCallback, useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState } from "react";
import {
  ChevronRight, SplitSquareVertical, Merge, Plus, Trash2, Undo2, Redo2, Save, RotateCcw,
  Play, Pause, Volume2, FolderOpen, Download, Archive,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import { cn, fmtBytes } from "@/lib/utils";
import { useApiKey } from "@/contexts/ApiKeyContext";
import { useToast } from "@/components/ui/toast";
import {
  LyricsResult,
  LyricsSegment,
  LyricsOutputFormat,
  SAVE_LYRICS_EDITS_SCHEMA,
} from "@airtone/shared";

const FMTS: readonly LyricsOutputFormat[] = ["lrc", "srt", "vtt", "json", "txt"] as const;
const FMT_LABEL: Record<LyricsOutputFormat, { en: string; zh: string }> = {
  lrc:  { en: "LRC",  zh: "LRC 歌词" },
  srt:  { en: "SRT",  zh: "SRT 字幕" },
  vtt:  { en: "VTT",  zh: "WebVTT" },
  json: { en: "JSON", zh: "结构化 JSON" },
  txt:  { en: "TXT",  zh: "纯文本" },
};

type Action =
  | { type: "set"; segments: LyricsSegment[] }
  | { type: "editText"; id: number; text: string }
  | { type: "editStart"; id: number; value: number }
  | { type: "editEnd"; id: number; value: number }
  | { type: "editConf"; id: number; value: number }
  | { type: "split"; id: number; atSec: number; leftText: string; rightText: string }
  | { type: "merge"; id: number }
  | { type: "insertAfter"; id: number }
  | { type: "delete"; id: number }
  | { type: "undo" }
  | { type: "redo" };

interface State {
  segments: LyricsSegment[];
  past: LyricsSegment[][];
  future: LyricsSegment[][];
}

const MAX_HISTORY = 20;

function clone(segments: LyricsSegment[]): LyricsSegment[] {
  return segments.map(s => ({ ...s, words: s.words ? s.words.map(w => ({ ...w })) : undefined }));
}
function renumber(segments: LyricsSegment[]): LyricsSegment[] {
  return segments.map((s, i) => ({ ...s, id: i }));
}
function push(state: State, next: LyricsSegment[]): State {
  const past = [...state.past, clone(state.segments)];
  if (past.length > MAX_HISTORY) past.shift();
  return { segments: renumber(next), past, future: [] };
}

function reducer(state: State, action: Action): State {
  switch (action.type) {
    case "set":
      return { segments: renumber(action.segments), past: [], future: [] };
    case "editText": {
      const n = clone(state.segments);
      const s = n[action.id]; if (!s) return state;
      s.text = action.text;
      return push(state, n);
    }
    case "editStart": {
      const n = clone(state.segments);
      const s = n[action.id]; if (!s) return state;
      s.start = Math.max(0, Math.min(s.end, action.value));
      return push(state, n);
    }
    case "editEnd": {
      const n = clone(state.segments);
      const s = n[action.id]; if (!s) return state;
      s.end = Math.max(s.start, action.value);
      return push(state, n);
    }
    case "editConf": {
      const n = clone(state.segments);
      const s = n[action.id]; if (!s) return state;
      s.confidence = Math.max(0, Math.min(1, action.value));
      return push(state, n);
    }
    case "split": {
      const idx = state.segments.findIndex(x => x.id === action.id);
      if (idx < 0) return state;
      const src = state.segments[idx]!;
      const at = Math.max(src.start + 0.1, Math.min(src.end - 0.1, action.atSec));
      const left: LyricsSegment = { ...src, end: at, text: action.leftText, words: src.words?.filter(w => w.end <= at) };
      const right: LyricsSegment = { ...src, start: at, text: action.rightText, words: src.words?.filter(w => w.start >= at) };
      const n = [...state.segments.slice(0, idx), left, right, ...state.segments.slice(idx + 1)];
      return push(state, n);
    }
    case "merge": {
      const idx = state.segments.findIndex(x => x.id === action.id);
      if (idx < 0 || idx + 1 >= state.segments.length) return state;
      const a = state.segments[idx]!; const b = state.segments[idx + 1]!;
      const merged: LyricsSegment = {
        id: a.id,
        start: a.start,
        end: b.end,
        text: (a.text + (a.text && /[。.!?！？、,，\s]$/.test(a.text) ? " " : "") + b.text).trim(),
        confidence: ((a.confidence ?? 0.9) + (b.confidence ?? 0.9)) / 2,
        words: [...(a.words ?? []), ...(b.words ?? [])],
      };
      const n = [...state.segments.slice(0, idx), merged, ...state.segments.slice(idx + 2)];
      return push(state, n);
    }
    case "insertAfter": {
      const idx = state.segments.findIndex(x => x.id === action.id);
      if (idx < 0) return state;
      const prev = state.segments[idx]!;
      const start = prev.end;
      const end = start + 1.5;
      const seg: LyricsSegment = { id: idx + 1, start, end, text: "", confidence: 0.9 };
      const n = [...state.segments.slice(0, idx + 1), seg, ...state.segments.slice(idx + 1)];
      return push(state, n);
    }
    case "delete": {
      const idx = state.segments.findIndex(x => x.id === action.id);
      if (idx < 0) return state;
      const n = state.segments.filter((_, i) => i !== idx);
      return push(state, n);
    }
    case "undo": {
      if (!state.past.length) return state;
      const past = [...state.past]; const prev = past.pop()!;
      const future = [clone(state.segments), ...state.future].slice(0, MAX_HISTORY);
      return { segments: renumber(prev), past, future };
    }
    case "redo": {
      if (!state.future.length) return state;
      const future = [...state.future]; const next = future.shift()!;
      const past = [...state.past, clone(state.segments)].slice(-MAX_HISTORY);
      return { segments: renumber(next), past, future };
    }
  }
}

function fmtHMS(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return "00:00.00";
  const m = Math.floor(sec / 60);
  const s = sec - m * 60;
  return `${String(m).padStart(2, "0")}:${s.toFixed(2).padStart(5, "0")}`;
}

function fmtHMSfull(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return "00:00:00,000";
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec - h * 3600) / 60);
  const s = sec - h * 3600 - m * 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${s.toFixed(3).padStart(6, "0")}`;
}

interface Props {
  taskId: string;
  result: LyricsResult | null;
  inputs?: { audioUrl?: string };
  outputs: Partial<Record<LyricsOutputFormat, string>>;
  outputDirHint?: string | null;
  onDirty?: (d: boolean) => void;
}

export function LyricsEditorTable(props: Props): React.ReactElement {
  const { taskId, result, inputs, outputs, outputDirHint, onDirty } = props;
  const { t } = useTranslation(["lyrics", "tasks", "common"]);
  const { fetchWithAuth } = useApiKey();
  const toast = useToast();

  const initial = result?.segments ?? [];
  const [state, dispatch] = useReducer(reducer, initial, segs => ({ segments: renumber(segs), past: [], future: [] }));
  const [activeId, setActiveId] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [currentSec, setCurrentSec] = useState(0);
  const [volume, setVolume] = useState(1);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioUrl = inputs?.audioUrl ?? "";

  useEffect(() => {
    if (!result) return;
    dispatch({ type: "set", segments: result.segments ?? [] });
  }, [result?.task_id, result?.segments?.length]);

  const dirty = useMemo(() => {
    if (!result?.segments || !state.segments) return false;
    if (state.past.length === 0) return false;
    const a = JSON.stringify(state.segments);
    const b = JSON.stringify(result.segments);
    return a !== b;
  }, [state.segments, state.past.length, result?.segments]);

  useEffect(() => { onDirty?.(dirty); }, [dirty, onDirty]);

  const activeSec = currentSec;
  const playingIdx = useMemo(() => {
    if (!state.segments.length || !playing && !activeSec) return -1;
    let lo = 0; let hi = state.segments.length - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1; const s = state.segments[mid]!;
      if (activeSec < s.start) hi = mid - 1;
      else if (activeSec > s.end) lo = mid + 1;
      else return mid;
    }
    const nearest = state.segments.reduce<number>((acc, s, i) => {
      const diff = Math.min(Math.abs(activeSec - s.start), Math.abs(activeSec - s.end));
      const accS = state.segments[acc]!; const accD = Math.min(Math.abs(activeSec - accS.start), Math.abs(activeSec - accS.end));
      return diff < accD ? i : acc;
    }, 0);
    const s = state.segments[nearest]!;
    if (activeSec < s.start - 2 || activeSec > s.end + 5) return -1;
    return nearest;
  }, [activeSec, state.segments, playing]);

  const scrollRef = useRef<HTMLDivElement | null>(null);
  const ROW_H = 56;
  const OVERSCAN = 8;
  const [scrollTop, setScrollTop] = useState(0);
  const [viewportH, setViewportH] = useState(480);

  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const ro = new ResizeObserver(entries => {
      for (const e of entries) setViewportH(Math.max(200, e.contentRect.height));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    if (playingIdx < 0) return;
    const el = scrollRef.current; if (!el) return;
    const y = playingIdx * ROW_H;
    const mid = el.scrollTop + viewportH / 2 - ROW_H / 2;
    if (Math.abs(y - mid) > viewportH * 0.35) {
      el.scrollTo?.({ top: y - viewportH / 2 + ROW_H / 2, behavior: "smooth" });
    }
  }, [playingIdx, viewportH]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      if (!mod) return;
      if (e.key.toLowerCase() === "z" && !e.shiftKey) { e.preventDefault(); dispatch({ type: "undo" }); return; }
      if ((e.key.toLowerCase() === "z" && e.shiftKey) || e.key.toLowerCase() === "y") { e.preventDefault(); dispatch({ type: "redo" }); return; }
      if (e.key.toLowerCase() === "s") {
        e.preventDefault();
        void save();
        return;
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.segments, taskId]);

  const save = useCallback(async () => {
    if (!taskId) return;
    setSaving(true);
    try {
      const payload = SAVE_LYRICS_EDITS_SCHEMA.parse({ segments: state.segments });
      const r = await fetchWithAuth(`/api/lyrics/tasks/${taskId}/save-edits`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!r.ok) throw new Error(r.statusText);
      toast.success({ title: t("tasks:detail.output_saved", "已保存修订") });
      dispatch({ type: "set", segments: payload.segments });
    } catch (e: any) {
      toast.error({ title: t("common:toast.error.create_failed"), description: e?.message ?? String(e) });
    } finally {
      setSaving(false);
    }
  }, [fetchWithAuth, state.segments, taskId, t, toast]);

  const restore = useCallback(async () => {
    if (!taskId) return;
    setRestoring(true);
    try {
      const r = await fetchWithAuth(`/api/lyrics/tasks/${taskId}/restore-ai`, { method: "POST" });
      if (!r.ok) throw new Error(r.statusText);
      toast.success({ title: t("tasks:detail.report_restored", "已恢复 AI 原始结果") });
      setTimeout(() => window.location.reload(), 350);
    } catch (e: any) {
      toast.error({ title: t("common:toast.error.create_failed"), description: e?.message ?? String(e) });
    } finally { setRestoring(false); }
  }, [fetchWithAuth, taskId, t, toast]);

  const visibleStart = Math.max(0, Math.floor(scrollTop / ROW_H) - OVERSCAN);
  const visibleEnd = Math.min(state.segments.length, Math.ceil((scrollTop + viewportH) / ROW_H) + OVERSCAN);
  const visibleRows = state.segments.slice(visibleStart, visibleEnd);

  const totalDuration = state.segments.length ? state.segments[state.segments.length - 1]!.end : 0;

  return (
    <div className="flex flex-col gap-4">
      {/* ================ Toolbar ================ */}
      <div className="flex flex-wrap items-center gap-2 panel px-4 py-3">
        <div className="inline-flex items-center rounded-md border p-0.5" style={{ borderColor: "var(--border-primary)", backgroundColor: "var(--bg-secondary)" }}>
          <button className="rounded px-2 py-1 text-sm" onClick={() => dispatch({ type: "undo" })} disabled={state.past.length === 0}
            title="Ctrl+Z 撤销">
            <Undo2 size={14} /> <span className="ml-1 font-mono text-[10px] uppercase tracking-wider opacity-70">UNDO</span>
          </button>
          <button className="rounded px-2 py-1 text-sm" onClick={() => dispatch({ type: "redo" })} disabled={state.future.length === 0}
            title="Ctrl+Y / Ctrl+Shift+Z 重做">
            <Redo2 size={14} /> <span className="ml-1 font-mono text-[10px] uppercase tracking-wider opacity-70">REDO</span>
          </button>
        </div>
        <div className="w-px self-stretch" style={{ backgroundColor: "var(--border-primary)" }} />
        <div className="inline-flex items-center gap-1 text-xs" style={{ color: "var(--fg-secondary)" }}>
          <Volume2 size={13} />
          <input type="range" min={0} max={1} step={0.01} value={volume} onChange={e => {
            const v = Number(e.target.value); setVolume(v);
            if (audioRef.current) audioRef.current.volume = v;
          }} className="w-24" />
          <span className="font-mono w-8 text-right">{Math.round(volume * 100)}</span>
        </div>
        <div className="inline-flex items-center gap-2 rounded-md border px-3 py-1.5" style={{ borderColor: "var(--border-primary)", backgroundColor: "var(--bg-secondary)" }}>
          <button
            onClick={() => {
              const a = audioRef.current; if (!a) return;
              if (a.paused) { a.play().catch(() => {}); setPlaying(true); }
              else { a.pause(); setPlaying(false); }
            }}
            disabled={!audioUrl}
            className={cn("flex items-center gap-1 text-sm", !audioUrl ? "opacity-40" : "")}
            style={{ color: "var(--accent)" }}
          >
            {playing ? <Pause size={14} /> : <Play size={14} />}
            <span className="font-mono text-[10px] uppercase tracking-wider">{playing ? "PAUSE" : "PLAY"}</span>
          </button>
          <span className="font-mono text-xs" style={{ color: "var(--fg-muted)" }}>{fmtHMS(currentSec)} / {fmtHMS(totalDuration || 0)}</span>
        </div>
        <div className="flex-1" />
        {outputDirHint ? (
          <div className="inline-flex items-center gap-2 rounded-md border px-3 py-1.5 text-xs" style={{ borderColor: "var(--border-primary)", backgroundColor: "var(--bg-secondary)" }}>
            <FolderOpen size={13} style={{ color: "var(--fg-muted)" }} />
            <span style={{ color: "var(--fg-secondary)" }} className="font-mono truncate max-w-[260px]" title={outputDirHint}>{outputDirHint}</span>
          </div>
        ) : null}
        <a className="btn-ghost inline-flex items-center gap-1" href={`/api/lyrics/tasks/${taskId}/download-zip`} target="_blank" rel="noreferrer">
          <Archive size={14} />
          <span className="hidden sm:inline font-mono text-[10px] uppercase tracking-widest mr-1">ALL ZIP</span>
          <span>{t("tasks:list.download")}</span>
        </a>
        <button className="btn-ghost inline-flex items-center gap-1" onClick={() => void restore()} disabled={restoring}>
          <RotateCcw size={14} />
          <span className="hidden sm:inline font-mono text-[10px] uppercase tracking-widest mr-1">RESTORE AI</span>
          <span>{restoring ? "…" : t("tasks:detail.undo_title", "恢复 AI")}</span>
        </button>
        <button className="btn-primary inline-flex items-center gap-1" onClick={() => void save()} disabled={saving}>
          <Save size={14} />
          <span className="hidden sm:inline font-mono text-[10px] uppercase tracking-widest mr-1 opacity-80">SAVE</span>
          <span>{dirty ? (saving ? "…" : t("tasks:detail.save_title", "保存")) : t("tasks:detail.no_changes", "未修改")}</span>
        </button>
      </div>

      {/* ================ Audio ================ */}
      {audioUrl && (
        <audio
          ref={audioRef}
          src={audioUrl}
          preload="metadata"
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          onTimeUpdate={e => setCurrentSec((e.target as HTMLAudioElement).currentTime)}
          onSeeked={e => setCurrentSec((e.target as HTMLAudioElement).currentTime)}
          className="hidden"
        />
      )}

      {/* ================ Download quick links ================ */}
      <div className="flex flex-wrap gap-2">
        {FMTS.map(f => {
          const u = outputs[f];
          return (
            <a key={f}
              className={cn("inline-flex items-center gap-2 rounded-md border px-3 py-1.5 text-xs transition-colors hover:border-[var(--accent)] hover:text-[var(--accent)]", !u && "opacity-40 pointer-events-none")}
              href={u || "#"} target={u ? "_blank" : undefined} rel="noreferrer"
              style={{ borderColor: "var(--border-primary)", backgroundColor: "var(--bg-secondary)", color: u ? "var(--fg-primary)" : "var(--fg-muted)" }}
            >
              <Download size={12} style={{ color: u ? "var(--accent)" : "var(--fg-muted)" }} />
              <span className="font-mono uppercase tracking-wider text-[10px]">{FMT_LABEL[f].en}</span>
              <span style={{ color: "var(--fg-secondary)" }}>{FMT_LABEL[f].zh}</span>
            </a>
          );
        })}
      </div>

      {/* ================ Table virtual ================ */}
      <div className="panel p-0 overflow-hidden" style={{ borderColor: "var(--border-primary)" }}>
        {/* Header */}
        <div className="grid grid-cols-[minmax(0,60px)_minmax(0,120px)_minmax(0,120px)_minmax(0,1fr)_minmax(0,220px)] items-center gap-3 border-b px-3 py-2 bg-[var(--bg-tertiary)]"
          style={{ borderColor: "var(--border-primary)" }}
        >
          <div className="font-mono text-[10px] uppercase tracking-wider" style={{ color: "var(--fg-muted)" }}>#</div>
          <div className="font-mono text-[10px] uppercase tracking-wider" style={{ color: "var(--fg-muted)" }}>START</div>
          <div className="font-mono text-[10px] uppercase tracking-wider" style={{ color: "var(--fg-muted)" }}>END</div>
          <div className="font-mono text-[10px] uppercase tracking-wider" style={{ color: "var(--fg-muted)" }}>LYRICS TEXT</div>
          <div className="font-mono text-[10px] uppercase tracking-wider text-right" style={{ color: "var(--fg-muted)" }}>ACTIONS</div>
        </div>
        {/* Body */}
        <div
          ref={scrollRef}
          onScroll={e => setScrollTop((e.target as HTMLDivElement).scrollTop)}
          className="relative overflow-y-auto"
          style={{ height: Math.max(260, viewportH), maxHeight: "62vh" }}
        >
          <div style={{ height: state.segments.length * ROW_H, position: "relative" }}>
            {visibleRows.map((row, i) => {
              const idx = visibleStart + i;
              const isActive = idx === playingIdx;
              const isEditing = activeId === row.id;
              return (
                <div
                  key={row.id}
                  onClick={() => setActiveId(row.id)}
                  className={cn(
                    "grid grid-cols-[minmax(0,60px)_minmax(0,120px)_minmax(0,120px)_minmax(0,1fr)_minmax(0,220px)] items-center gap-3 px-3 border-b transition-colors"
                  )}
                  style={{
                    position: "absolute",
                    top: idx * ROW_H,
                    height: ROW_H,
                    width: "100%",
                    borderColor: isActive ? "var(--accent)" : "var(--border-primary)",
                    backgroundColor: isActive ? "var(--accent-weak)" : (isEditing ? "var(--bg-secondary)" : "transparent"),
                    boxShadow: isActive ? "inset 3px 0 0 var(--accent)" : undefined,
                  }}
                >
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs" style={{ color: isActive ? "var(--accent)" : "var(--fg-muted)" }}>{String(idx + 1).padStart(3, "0")}</span>
                    {audioUrl ? (
                      <button title={t("tasks:detail.play_segment", "播放此段")}
                        onClick={(e) => {
                          e.stopPropagation();
                          const a = audioRef.current; if (!a) return;
                          a.currentTime = Math.max(0, row.start);
                          a.play().catch(() => {});
                        }}
                        className="rounded border px-1"
                        style={{ borderColor: "var(--border-primary)", color: "var(--fg-muted)" }}
                      >
                        <ChevronRight size={12} />
                      </button>
                    ) : null}
                  </div>
                  <TimeInput value={row.start} onCommit={v => dispatch({ type: "editStart", id: row.id, value: v })} min={0} max={row.end} />
                  <TimeInput value={row.end} onCommit={v => dispatch({ type: "editEnd", id: row.id, value: v })} min={row.start} />
                  <input
                    value={row.text}
                    onChange={e => dispatch({ type: "editText", id: row.id, text: e.target.value })}
                    placeholder={t("lyrics:editor.placeholder_text", "歌词文本…")}
                    className="w-full rounded-md border px-2 py-1 text-sm outline-none"
                    style={{ borderColor: "var(--border-primary)", backgroundColor: "var(--bg-secondary)", color: "var(--fg-primary)" }}
                  />
                  <div className="flex items-center justify-end gap-1">
                    <ConfidencePill value={row.confidence} onCommit={v => dispatch({ type: "editConf", id: row.id, value: v })} />
                    <IconBtn title={t("lyrics:editor.split", "拆分")} onClick={(e) => {
                      e.stopPropagation();
                      const mid = (row.start + row.end) / 2;
                      const t0 = row.text || "";
                      const half = Math.floor(t0.length / 2);
                      dispatch({ type: "split", id: row.id, atSec: mid, leftText: t0.slice(0, half), rightText: t0.slice(half) });
                    }} icon={SplitSquareVertical} />
                    <IconBtn title={t("lyrics:editor.merge_next", "合并下一条")} onClick={(e) => { e.stopPropagation(); dispatch({ type: "merge", id: row.id }); }} icon={Merge} disabled={idx + 1 >= state.segments.length} />
                    <IconBtn title={t("lyrics:editor.insert", "下插一条")} onClick={(e) => { e.stopPropagation(); dispatch({ type: "insertAfter", id: row.id }); }} icon={Plus} />
                    <IconBtn title={t("lyrics:editor.delete", "删除")} onClick={(e) => {
                      e.stopPropagation();
                      if (window.confirm(`删除第 ${idx + 1} 条歌词？`)) dispatch({ type: "delete", id: row.id });
                    }} icon={Trash2} />
                  </div>
                </div>
              );
            })}
            {state.segments.length === 0 ? (
              <div className="absolute inset-0 flex items-center justify-center" style={{ color: "var(--fg-muted)" }}>
                <div className="text-center">
                  <div className="font-mono text-[10px] uppercase tracking-widest mb-1">NO SEGMENTS</div>
                  <div className="text-sm">{result ? "暂无识别结果" : t("tasks:detail.pending_text", "等待任务完成…")}</div>
                </div>
              </div>
            ) : null}
          </div>
        </div>
      </div>

      {/* ================ Stats ================ */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label_en="SEGMENTS" label_zh="句段数" value={String(state.segments.length)} />
        <Stat label_en="TOTAL DURATION" label_zh="总时长" value={fmtHMS(totalDuration)} />
        <Stat label_en="TEXT CHARS" label_zh="字符数" value={String(state.segments.reduce((a, s) => a + [...s.text].length, 0))} />
        <Stat label_en="AVG CONF" label_zh="平均置信" value={avg(state.segments.map(s => s.confidence).filter(x => typeof x === "number" && Number.isFinite(x)) as number[])?.toFixed(3) ?? "—"} />
      </div>

      {/* unused import guards to prevent tsc drop */}
      <div className="hidden">{fmtBytes(0)} {fmtHMSfull(0)}</div>
    </div>
  );
}

function Stat({ label_en, label_zh, value }: { label_en: string; label_zh: string; value: string }) {
  return (
    <div className="rounded-md border px-3 py-2.5" style={{ borderColor: "var(--border-primary)", backgroundColor: "var(--bg-secondary)" }}>
      <div className="font-mono text-[9px] uppercase tracking-widest mb-1" style={{ color: "var(--fg-muted)" }}>{label_en} · {label_zh}</div>
      <div className="text-xl font-light leading-none" style={{ color: "var(--fg-primary)" }}>{value}</div>
    </div>
  );
}

function IconBtn({ icon: Icon, onClick, title, disabled }: { icon: any; onClick: (e: React.MouseEvent) => void; title: string; disabled?: boolean }) {
  return (
    <button title={title} onClick={onClick} disabled={disabled}
      className={cn("rounded border p-1 transition-colors hover:border-[var(--accent)] hover:text-[var(--accent)]", disabled && "opacity-30 pointer-events-none")}
      style={{ borderColor: "var(--border-primary)", color: "var(--fg-secondary)", backgroundColor: "transparent" }}
    >
      <Icon size={14} />
    </button>
  );
}

function TimeInput({ value, onCommit, min, max }: { value: number; onCommit: (v: number) => void; min?: number; max?: number }) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(fmtHMS(value));
  useEffect(() => setText(fmtHMS(value)), [value]);
  const apply = () => {
    setEditing(false);
    const m = /^(?:(\d+):)?(\d{1,2})(?:[.:,](\d{1,3}))?$/.exec(text.trim());
    if (!m) { setText(fmtHMS(value)); return; }
    const mm = Number(m[1] ?? 0);
    const ss = Number(m[2]);
    const cs = parseFloat("0." + (m[3] ?? "0"));
    let sec = mm * 60 + ss + cs;
    if (typeof min === "number" && min !== undefined) sec = Math.max(min, sec);
    if (typeof max === "number" && max !== undefined) sec = Math.min(max, sec);
    onCommit(sec);
  };
  if (editing) {
    return (
      <input
        autoFocus
        value={text}
        onChange={e => setText(e.target.value)}
        onBlur={apply}
        onKeyDown={e => { if (e.key === "Enter") apply(); if (e.key === "Escape") { setText(fmtHMS(value)); setEditing(false); } }}
        className="w-full rounded-md border px-2 py-1 font-mono text-xs outline-none"
        style={{ borderColor: "var(--accent)", backgroundColor: "var(--accent-weak)", color: "var(--accent)" }}
      />
    );
  }
  return (
    <button onClick={e => { e.stopPropagation(); setEditing(true); }}
      className="rounded-md border px-2 py-1 text-left font-mono text-xs transition-colors hover:border-[var(--accent)]"
      style={{ borderColor: "var(--border-primary)", backgroundColor: "var(--bg-secondary)", color: "var(--fg-primary)" }}
    >{fmtHMS(value)}</button>
  );
}

function ConfidencePill({ value, onCommit }: { value: number; onCommit: (v: number) => void }) {
  const [editing, setEditing] = useState(false);
  const c = typeof value === "number" && Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : 0.9;
  const color = c >= 0.9 ? "var(--success)" : c >= 0.7 ? "var(--accent)" : "var(--error)";
  if (editing) {
    return (
      <input
        autoFocus type="number" step={0.01} min={0} max={1}
        value={c.toFixed(2)}
        onChange={e => onCommit(Number(e.target.value))}
        onBlur={() => setEditing(false)}
        onKeyDown={e => { if (e.key === "Enter") setEditing(false); }}
        className="w-20 rounded-md border px-1 py-0.5 font-mono text-[10px] text-right outline-none"
        style={{ borderColor: color, backgroundColor: "var(--accent-weak)", color }}
      />
    );
  }
  return (
    <button onClick={e => { e.stopPropagation(); setEditing(true); }}
      className="rounded-md border px-1.5 py-0.5 font-mono text-[10px]"
      style={{ borderColor: color + "55", color, backgroundColor: "transparent" }}
      title="confidence · 点击编辑"
    >{c.toFixed(2)}</button>
  );
}

function avg(arr: number[]): number | null {
  if (!arr.length) return null;
  let s = 0; for (const x of arr) s += x; return s / arr.length;
}
