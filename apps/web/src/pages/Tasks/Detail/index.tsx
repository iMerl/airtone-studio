import React, { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useParams, useLocation, Link, useNavigate } from "react-router-dom";
import { motion } from "framer-motion";
import { AudioLines, Download, AlertTriangle, CheckCircle2, XCircle, Clock3, ArrowLeft, FolderOpen, FileText, Play, WifiOff, Trash2, Loader2 } from "lucide-react";
import { useApiKey } from "@/contexts/ApiKeyContext";
import { useTaskRealtime } from "@/hooks/useTaskRealtime";
import { useToast } from "@/components/ui/toast";
import { fmtDate, fmtBytes } from "@/lib/utils";
import type { TaskRO, LyricsOutputFormat, LyricsResult } from "@airtone/shared";
import { LyricsEditorTable } from "@/components/LyricsEditorTable/index.js";

const STATUS_STYLES: Record<string, { fg: string; bg: string; border: string }> = {
  completed:  { fg: "var(--success)", bg: "rgba(16,185,129,.1)",  border: "var(--success)" },
  processing: { fg: "var(--accent)",  bg: "var(--accent-weak)",    border: "var(--accent)" },
  pending:    { fg: "var(--fg-muted)",bg: "var(--bg-tertiary)",    border: "var(--border-primary)" },
  queued:     { fg: "var(--info)",    bg: "rgba(59,130,246,.1)",   border: "var(--info)" },
  failed:     { fg: "var(--error)",   bg: "rgba(239,68,68,.1)",    border: "var(--error)" },
};

const PLATFORM_NAMES: Record<string, string> = {
  spotify: "Spotify",
  apple: "Apple Music",
  youtube: "YouTube",
  tiktok: "短视频",
  broadcast: "广播电视",
  podcast: "播客",
  custom: "自定义",
};

type ReportRecord = Record<string, unknown>;

interface LoudnessPlatform {
  platform: string;
  platform_name?: string;
  normalization_lufs?: number | null;
  gain_applied_db?: number | null;
  codec?: string;
  integrated_lufs: number | null;
  lra: number | null;
  true_peak_db: number | null;
  passed: boolean;
}

function fmtDb(v: unknown, digits = 1): string {
  if (typeof v !== "number" || !Number.isFinite(v)) return "—";
  return v.toFixed(digits);
}

export function TaskDetailPage({ module: _module }: { module: string | null }): React.ReactElement {
  const { t } = useTranslation(["tasks", "common", "lyrics"]);
  const { taskId } = useParams<{ taskId: string }>();
  const location = useLocation();
  const routeTitle = (location.state as { title?: string } | null)?.title;
  const { fetchWithAuth } = useApiKey();
  const nav = useNavigate();
  const toast = useToast();
  const { lastProgress, status: wsStatus, reconnect } = useTaskRealtime(taskId);
  const [task, setTask] = useState<TaskRO | null>(null);
  const [poll, setPoll] = useState(0);
  const [pendingDelete, setPendingDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (!taskId) return;
    fetchWithAuth(`/api/tasks/${taskId}`)
      .then(r => r.ok ? r.json() : null)
      .then(t => { if (t) setTask(t); })
      .catch(() => {});
  }, [taskId, fetchWithAuth, poll]);

  useEffect(() => {
    if (!taskId) return;
    // 任务未到终态时持续轮询；task 为空（首次加载失败）也继续，避免 WS 断开/首次请求失败导致永久假死
    if (task && (task.status === "completed" || task.status === "failed" || task.status === "cancelled")) return;
    const t = setInterval(() => setPoll(p => p + 1), 2500);
    return () => clearInterval(t);
  }, [taskId, task?.status]);

  const moduleName = task?.module ?? "generic";
  const isLyrics = moduleName === "lyrics";
  const lyricsResult = useMemo<LyricsResult | null>(() => {
    const r = task?.reports?.lyrics_result;
    if (!r || typeof r !== "object") return null;
    return r as LyricsResult;
  }, [task?.reports?.lyrics_result]);
  const lyricsOutputs = useMemo<Partial<Record<LyricsOutputFormat, string>>>(() => {
    if (!task?.outputs || typeof task.outputs !== "object") return {};
    return task.outputs as Partial<Record<LyricsOutputFormat, string>>;
  }, [task?.outputs]);
  const lyricHint = useMemo(() => {
    const o = task?.outputs?.json as string | undefined;
    if (!o || typeof o !== "string" || !o.startsWith("/static/")) return null;
    const rel = o.slice("/static/".length);
    const dir = rel.split("/").slice(0, -1).join("/");
    return dir || null;
  }, [task?.outputs]);
  const backRoute = isLyrics ? "/lyrics/create" : (moduleName === "stem_separation" ? "/stem/create" : (moduleName.startsWith("aerotone") ? "/aerotone/create" : "/mastering/tasks"));
  const isActive = task?.status === "pending" || task?.status === "queued" || task?.status === "processing";

  const confirmDelete = async (): Promise<void> => {
    if (!taskId) return;
    setDeleting(true);
    try {
      const res = await fetchWithAuth(`/api/tasks/${taskId}`, { method: "DELETE" });
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        throw new Error(body?.message ?? t("tasks:detail.delete_btn"));
      }
      toast.success({ title: t("tasks:detail.deleted") });
      nav(backRoute);
    } catch (e) {
      toast.error({ title: e instanceof Error ? e.message : t("tasks:detail.delete_btn") });
      setDeleting(false);
    }
  };

  const status = task?.status ?? "pending";
  const s = STATUS_STYLES[status] ?? STATUS_STYLES.pending!;
  const progress = task?.status === "processing" || task?.status === "queued" || task?.status === "pending"
    ? Math.max(task?.progress ?? 0, lastProgress)
    : (task?.progress ?? 0);

  const currentStepText = (() => {
    if (task?.status === "completed") return t("tasks:detail.progress_completed");
    if (task?.status === "failed") return t("tasks:detail.progress_failed");
    if (task?.status === "queued" || task?.status === "pending") return t("tasks:detail.progress_queue");
    if (task?.status === "processing") {
      const tAny = task as any;
      const step = tAny?.step ?? 1;
      const total = tAny?.total_steps ?? 1;
      return t("tasks:detail.progress_processing", { step, current: step, total });
    }
    return t("tasks:detail.progress_queue");
  })();

  const statusLabel = t(`common:status.${status}`, { defaultValue: status }) as string;

  function Meta({ label, value }: { label: string; value: string }) {
    return (
      <div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-widest">
        <span style={{ color: "var(--fg-muted)" }}>{label}</span>
        <span style={{ color: "var(--fg-secondary)" }}>{value}</span>
      </div>
    );
  }

  function Metric({ value, unit, label }: { value: string; unit: string; label: string }) {
    return (
      <div className="rounded-md border px-3 py-2.5" style={{ borderColor: "var(--border-primary)", backgroundColor: "var(--bg-secondary)" }}>
        <div className="font-mono text-[9px] uppercase tracking-widest mb-1" style={{ color: "var(--fg-muted)" }}>{label}</div>
        <div className="text-xl font-light leading-none" style={{ color: "var(--fg-primary)" }}>{value}</div>
        <div className="font-mono text-[9px] mt-1" style={{ color: "var(--fg-muted)" }}>{unit}</div>
      </div>
    );
  }

  function PlatformRow({ p }: { p: LoudnessPlatform }) {
    const name = p.platform_name ?? PLATFORM_NAMES[p.platform] ?? p.platform;
    const gain = typeof p.gain_applied_db === "number" ? p.gain_applied_db : null;
    return (
      <div className="flex items-center justify-between rounded-md border px-3 py-2"
        style={{ borderColor: p.passed ? "rgba(16,185,129,.25)" : "var(--border-primary)", backgroundColor: "var(--bg-secondary)" }}>
        <div className="flex items-center gap-2">
          {p.passed
            ? <CheckCircle2 size={14} style={{ color: "var(--success)" }} />
            : <XCircle size={14} style={{ color: "var(--error)" }} />}
          <span className="text-sm" style={{ color: "var(--fg-primary)" }}>{name}</span>
        </div>
        <div className="flex items-center gap-3 font-mono text-[11px]">
          <span style={{ color: "var(--fg-secondary)" }}>{fmtDb(p.integrated_lufs)} LUFS</span>
          {gain !== null && (
            <span style={{ color: "var(--fg-muted)" }}>{gain === 0 ? "±0.0" : gain.toFixed(1)} dB</span>
          )}
          <span style={{ color: p.passed ? "var(--success)" : "var(--error)" }}>{p.passed ? "PASS" : "FAIL"}</span>
        </div>
      </div>
    );
  }

  function LoudnessPanel({ report }: { report: ReportRecord }) {
    const perPlatform = (Array.isArray(report.per_platform) ? report.per_platform : []) as LoudnessPlatform[];
    const passedCount = perPlatform.filter(p => p.passed).length;
    return (
      <div className="space-y-4">
        <div className="grid grid-cols-3 gap-2">
          <Metric value={fmtDb(report.integrated_lufs)} unit="LUFS" label={t("tasks:detail.report_lufs_out")} />
          <Metric value={fmtDb(report.true_peak_db)} unit="dBTP" label={t("tasks:detail.report_peak_out")} />
          <Metric value={fmtDb(report.lra_lu)} unit="LU" label={t("tasks:detail.report_dynamic_range")} />
        </div>
        <div>
          <div className="flex items-center justify-between mb-2">
            <span className="font-mono text-[10px] uppercase tracking-widest" style={{ color: "var(--fg-muted)" }}>{t("tasks:detail.info_platform")} · {passedCount}/{perPlatform.length}</span>
          </div>
          <div className="space-y-1.5">
            {perPlatform.map(p => <PlatformRow key={p.platform} p={p} />)}
          </div>
        </div>
        <div className="space-y-1 border-t pt-3" style={{ borderColor: "var(--border-primary)" }}>
          <Meta label="引擎" value={String(report.engine ?? "—")} />
          <Meta label="耗时" value={typeof report.processing_wall_ms === "number" ? `${report.processing_wall_ms} ms` : "—"} />
          {typeof report.md5_output === "string" && report.md5_output && <Meta label="MD5" value={report.md5_output.slice(0, 12)} />}
        </div>
      </div>
    );
  }

  function StatsDiffPanel({ report }: { report: ReportRecord }) {
    const rows = [
      { label: t("tasks:detail.report_lufs_in"), outLabel: t("tasks:detail.report_lufs_out"), inVal: report.input_lufs, outVal: report.output_lufs },
      { label: t("tasks:detail.report_peak_in"), outLabel: t("tasks:detail.report_peak_out"), inVal: report.input_rms_db, outVal: report.output_rms_db },
      { label: "Crest", outLabel: "Crest", inVal: report.input_crest_db, outVal: report.output_crest_db },
    ];
    return (
      <div className="space-y-4">
        <div className="overflow-hidden rounded-md border" style={{ borderColor: "var(--border-primary)" }}>
          <div className="grid grid-cols-3 text-center font-mono text-[10px] uppercase tracking-widest py-1.5" style={{ backgroundColor: "var(--bg-tertiary)", color: "var(--fg-muted)" }}>
            <span>指标</span><span>输入</span><span>输出</span>
          </div>
          {rows.map((r, idx) => (
            <div key={idx} className="grid grid-cols-3 text-center py-2 font-mono text-[11px]" style={{ borderTop: "1px solid var(--border-primary)", color: "var(--fg-secondary)" }}>
              <span style={{ color: "var(--fg-muted)" }}>{idx === 2 ? r.label : r.label.split(" ").slice(-1)[0]}</span>
              <span>{fmtDb(r.inVal)}</span>
              <span style={{ color: "var(--accent)" }}>{fmtDb(r.outVal)}</span>
            </div>
          ))}
        </div>
        {typeof report.ir_used_name === "string" && report.ir_used_name ? (
          <Meta label="IR 脉冲" value={report.ir_used_name} />
        ) : null}
        <div className="space-y-1 border-t pt-3" style={{ borderColor: "var(--border-primary)" }}>
          <Meta label="引擎" value={String(report.engine ?? "—")} />
          <Meta label="耗时" value={typeof report.processing_wall_ms === "number" ? `${report.processing_wall_ms} ms` : "—"} />
          {typeof report.md5_output === "string" && report.md5_output && <Meta label="MD5" value={report.md5_output.slice(0, 12)} />}
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl px-6 py-8 space-y-6">
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <Link to={backRoute} className="btn-ghost"><ArrowLeft size={14} /> 返回</Link>
          <div className="label-mono truncate">{t("tasks:detail.title_en")} · {t("tasks:detail.title_zh")}</div>
        </div>
        {task && !isActive ? (
          <button className="btn-ghost shrink-0" style={{ color: "var(--error)" }} onClick={() => setPendingDelete(true)}>
            <Trash2 size={14} /> {t("tasks:detail.delete")}
          </button>
        ) : null}
      </div>

      <section className="panel relative overflow-hidden p-6">
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2 mb-2">
              <span className="chip">{task?.module ?? "—"}</span>
              <span className="chip" style={{ color: s.fg, borderColor: s.border, backgroundColor: s.bg }}>{statusLabel.toUpperCase()}</span>
              <span className="chip" style={{ color: wsStatus === "open" ? "var(--success)" : "var(--fg-muted)", borderColor: wsStatus === "open" ? "var(--success)" : "var(--border-primary)" }}>
                WS {wsStatus.toUpperCase()}
              </span>
            </div>
            <h1 className="text-3xl font-light tracking-tight" style={{ color: "var(--fg-primary)" }}>{task?.title ?? routeTitle ?? t("common:status.loading")}</h1>
            <div className="mt-2 flex flex-wrap items-center gap-x-6 gap-y-1 text-sm" style={{ color: "var(--fg-secondary)" }}>
              <span>{t("tasks:detail.info_created")} {fmtDate(task?.created_at)}</span>
              {task?.started_at && <span>开始于 {fmtDate(task.started_at)}</span>}
              {task?.finished_at && <span>完成于 {fmtDate(task.finished_at)}</span>}
              {task?.duration_fmt && <span>{t("tasks:detail.info_duration")} <b style={{ color: "var(--fg-primary)" }}>{task.duration_fmt}</b></span>}
              <button onClick={reconnect} className="font-mono text-[10px] uppercase tracking-widest hover:text-[var(--accent)]" style={{ color: "var(--fg-muted)" }}>重连 WS</button>
            </div>
          </div>
          <div className="shrink-0 hidden md:flex h-16 w-16 items-center justify-center rounded-full border-2" style={{ borderColor: s.border, backgroundColor: s.bg }}>
            {status === "failed" ? <AlertTriangle size={24} style={{ color: s.fg }} /> :
             status === "completed" ? <CheckCircle2 size={24} style={{ color: s.fg }} /> :
             <Clock3 size={24} style={{ color: s.fg }} className="animate-pulse" />}
          </div>
        </div>

        <div className="mt-6">
          <div className="flex items-center justify-between mb-2">
            <span className="label-mono">{task?.current_step ?? currentStepText}</span>
            <span className="font-mono text-[11px]" style={{ color: "var(--fg-muted)" }}>{progress.toFixed(0)}%</span>
          </div>
          <div className="h-2 w-full rounded-full overflow-hidden" style={{ backgroundColor: "var(--bg-tertiary)" }}>
            <motion.div className="h-full rounded-full" style={{ backgroundColor: s.fg, boxShadow: status === "processing" ? "var(--glow)" : "none" }} animate={{ width: `${progress}%` }} transition={{ type: "spring", stiffness: 200, damping: 30 }} />
          </div>
          {status === "processing" && (wsStatus === "closed" || wsStatus === "error") ? (
            <div className="mt-2 flex items-center gap-2 text-xs" style={{ color: "var(--fg-muted)" }}>
              <WifiOff size={12} />
              <span>实时进度已断开，正在通过轮询同步（每 2.5s 更新）</span>
            </div>
          ) : null}
        </div>
      </section>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-5">
        <section className="panel p-5 lg:col-span-3">
          <div className="label-mono mb-3">{t("tasks:detail.section_outputs.en")} · {t("tasks:detail.section_outputs.zh")}</div>
          {!task?.outputs || Object.keys(task.outputs).length === 0 ? (
            <div className="text-center py-10" style={{ color: "var(--fg-muted)" }}>
              <AudioLines size={36} style={{ opacity: 0.3 }} className="mx-auto mb-2" />
              <div className="text-sm">任务完成后将展示可下载链接</div>
            </div>
          ) : (
            <div className="space-y-2">
              {Object.entries(task.outputs).map(([k, v]) => (
                <a key={k} href={v} download={String(v).split("/").pop()}
                  className="flex items-center justify-between rounded-md border px-4 py-3 hover:border-[var(--accent)] hover:bg-[var(--bg-hover)] transition-colors"
                  style={{ borderColor: "var(--border-primary)", backgroundColor: "var(--bg-secondary)" }}>
                  <div className="flex items-center gap-3">
                    <Download size={16} style={{ color: "var(--accent)" }} />
                    <div>
                      <div className="text-sm font-medium" style={{ color: "var(--fg-primary)" }}>{k.toUpperCase()}</div>
                      <div className="font-mono text-[10px] uppercase tracking-widest" style={{ color: "var(--fg-muted)" }}>{String(v).split("/").pop()}</div>
                    </div>
                  </div>
                  <button className="btn-primary !py-1.5 !px-3 text-xs">{t("tasks:list.download")}</button>
                </a>
              ))}
            </div>
          )}
        </section>
        <section className="panel p-5 lg:col-span-2 space-y-3">
          <div className="label-mono mb-1">{t("tasks:detail.section_report.en")} · {t("tasks:detail.section_report.zh")}</div>
          {!task?.reports || Object.keys(task.reports).length === 0 ? (
            <div className="text-xs" style={{ color: "var(--fg-muted)" }}>暂无报告。</div>
          ) : (
            <div className="space-y-4">
              {task.reports.loudness ? <LoudnessPanel report={task.reports.loudness as ReportRecord} /> : null}
              {task.reports.stats_diff ? <StatsDiffPanel report={task.reports.stats_diff as ReportRecord} /> : null}
              {task.reports.lyrics_engine_meta ? <LyricsMetaPanel report={task.reports.lyrics_engine_meta as ReportRecord} result={lyricsResult} /> : null}
              {!task.reports.loudness && !task.reports.stats_diff && !task.reports.lyrics_engine_meta ? (
                <pre className="rounded-md border p-3 font-mono text-[11px] overflow-x-auto"
                  style={{ borderColor: "var(--border-primary)", backgroundColor: "var(--bg-secondary)", color: "var(--fg-secondary)", maxHeight: 360 }}>
{JSON.stringify(task.reports, null, 2)}
                </pre>
              ) : null}
            </div>
          )}
          {task?.error_code && (
            <div className="rounded-md border p-3 text-xs" style={{ borderColor: "var(--error)", backgroundColor: "rgba(239,68,68,0.08)", color: "var(--error)" }}>
              <div className="font-mono text-[10px] uppercase tracking-widest mb-1">{t("tasks:detail.error_reason")} · {task.error_code}</div>
              <div>{task.error_message ?? "Unknown"}</div>
            </div>
          )}
        </section>
      </div>

      {isLyrics ? (
        <section className="panel p-5">
          <div className="flex items-center justify-between mb-3">
            <div>
              <div className="label-mono">{t("lyrics:editor.title_en", "LYRICS EDITOR")} · {t("lyrics:editor.title_zh", "歌词编辑器")}</div>
              <div className="text-xs mt-1" style={{ color: "var(--fg-secondary)" }}>
                {t("lyrics:editor.hint", "行内编辑时间 / 文本，支持 Ctrl+Z 撤销、Ctrl+Y 重做；顶栏保存后所有 5 种格式将一起重写")}
              </div>
            </div>
            {audioUrlFromInputs((task as any)?.input_object_key) ? (
              <div className="inline-flex items-center gap-2 chip" style={{ borderColor: "var(--accent)", color: "var(--accent)" }}>
                <Play size={12} />
                <span className="font-mono uppercase text-[10px] tracking-wider">PLAYER LINKED</span>
              </div>
            ) : null}
          </div>
          <LyricsEditorTable
            taskId={taskId ?? ""}
            result={lyricsResult}
            inputs={{ audioUrl: audioUrlFromInputs((task as any)?.input_object_key) }}
            outputs={lyricsOutputs}
            outputDirHint={lyricHint}
          />
        </section>
      ) : null}

      {pendingDelete ? (
        <div
          className="fixed inset-0 z-[90] flex items-center justify-center bg-black/60 p-4"
          onClick={() => (deleting ? undefined : setPendingDelete(false))}
        >
          <div className="panel w-full max-w-sm p-6" onClick={e => e.stopPropagation()}>
            <div className="text-lg" style={{ color: "var(--fg-primary)" }}>{t("tasks:detail.delete")}</div>
            <p className="mt-2 text-sm" style={{ color: "var(--fg-secondary)" }}>{t("tasks:detail.delete_confirm")}</p>
            <div className="mt-5 flex justify-end gap-2">
              <button className="btn-ghost" disabled={deleting} onClick={() => setPendingDelete(false)}>{t("tasks:detail.delete_cancel")}</button>
              <button
                className="btn-primary"
                disabled={deleting}
                style={{ backgroundColor: "rgba(239,68,68,0.9)", borderColor: "rgba(239,68,68,0.9)" }}
                onClick={() => void confirmDelete()}
              >
                {deleting ? <Loader2 size={14} className="animate-spin" /> : <Trash2 size={14} />} {t("tasks:detail.delete_btn")}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function LyricsMetaPanel({ report, result }: { report: ReportRecord; result: LyricsResult | null }) {
  const rows: { k: string; v: string }[] = [
    { k: "ENGINE", v: String(report.engine ?? "transformers.js") },
    { k: "MODEL", v: String(report.model ?? "—") },
    { k: "LANG", v: `${result?.language ?? report.detected_language ?? "—"} · ${typeof report.language_probability === "number" ? report.language_probability.toFixed(2) : "—"}` },
    { k: "SEGMENTS", v: String(typeof report.segment_count === "number" ? report.segment_count : (result?.segments.length ?? "—")) },
    { k: "WORDS", v: typeof report.word_count === "number" ? String(report.word_count) : "—" },
    { k: "AVG CONF", v: typeof report.avg_confidence === "number" ? report.avg_confidence.toFixed(3) : "—" },
    { k: "LOW CONF RATIO", v: typeof report.low_confidence_ratio === "number" ? report.low_confidence_ratio.toFixed(3) : "—" },
    { k: "WALL MS", v: typeof report.processing_wall_ms === "number" ? String(report.processing_wall_ms) : "—" },
    { k: "RTF", v: typeof report.realtime_factor === "number" ? report.realtime_factor.toFixed(3) + "×" : "—" },
  ];
  return (
    <div className="space-y-2">
      <div className="grid grid-cols-2 gap-2">
        {rows.map((r, i) => (
          <div key={i} className="rounded-md border px-3 py-2" style={{ borderColor: "var(--border-primary)", backgroundColor: "var(--bg-secondary)" }}>
            <div className="font-mono text-[9px] uppercase tracking-widest" style={{ color: "var(--fg-muted)" }}>{r.k}</div>
            <div className="text-sm" style={{ color: "var(--fg-primary)" }}>{r.v}</div>
          </div>
        ))}
      </div>
    </div>
  );
}

function audioUrlFromInputs(inputKey: string | undefined): string | undefined {
  if (!inputKey) return undefined;
  if (typeof inputKey === "string" && inputKey.startsWith("/static/")) return inputKey;
  if (typeof inputKey === "string" && inputKey.startsWith("http")) return inputKey;
  // 上传目录的本地绝对路径 → 映射到 /uploads/ 静态前缀（歌词编辑器音频播放）
  if (typeof inputKey === "string") {
    const base = inputKey.split(/[\\/]/).filter(Boolean).pop();
    if (base) return `/uploads/${encodeURIComponent(base)}`;
  }
  return undefined;
}
