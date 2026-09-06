import React, { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useParams, Link } from "react-router-dom";
import { motion } from "framer-motion";
import { AudioLines, Download, AlertTriangle, CheckCircle2, XCircle, Clock3, ArrowLeft } from "lucide-react";
import { useApiKey } from "@/contexts/ApiKeyContext";
import { useTaskRealtime } from "@/hooks/useTaskRealtime";
import { fmtDate, fmtBytes } from "@/lib/utils";
import type { TaskRO } from "@airtone/shared";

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
  const { t } = useTranslation(["tasks", "common"]);
  const { taskId } = useParams<{ taskId: string }>();
  const { fetchWithAuth } = useApiKey();
  const { lastProgress, status: wsStatus, reconnect } = useTaskRealtime(taskId);
  const [task, setTask] = useState<TaskRO | null>(null);
  const [poll, setPoll] = useState(0);

  useEffect(() => {
    if (!taskId) return;
    fetchWithAuth(`/api/tasks/${taskId}`)
      .then(r => r.ok ? r.json() : null)
      .then(t => setTask(t));
  }, [taskId, fetchWithAuth, poll]);

  useEffect(() => {
    if (!task || task.status === "completed" || task.status === "failed" || task.status === "cancelled") return;
    const t = setInterval(() => setPoll(p => p + 1), 2500);
    return () => clearInterval(t);
  }, [task]);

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
    const name = PLATFORM_NAMES[p.platform] ?? p.platform;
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
      <div className="flex items-center gap-3">
        <Link to="/mastering/tasks" className="btn-ghost"><ArrowLeft size={14} /> 返回</Link>
        <div className="label-mono">{t("tasks:detail.title_en")} · {t("tasks:detail.title_zh")}</div>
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
            <h1 className="text-3xl font-light tracking-tight" style={{ color: "var(--fg-primary)" }}>{task?.title ?? t("common:status.loading")}</h1>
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
                <a key={k} href={v} target="_blank" rel="noreferrer"
                  className="flex items-center justify-between rounded-md border px-4 py-3 hover:border-[var(--accent)] hover:bg-[var(--bg-hover)] transition-colors"
                  style={{ borderColor: "var(--border-primary)", backgroundColor: "var(--bg-secondary)" }}>
                  <div className="flex items-center gap-3">
                    <Download size={16} style={{ color: "var(--accent)" }} />
                    <div>
                      <div className="text-sm font-medium" style={{ color: "var(--fg-primary)" }}>{k.toUpperCase()}</div>
                      <div className="font-mono text-[10px] uppercase tracking-widest" style={{ color: "var(--fg-muted)" }}>{v.split("/").pop()}</div>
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
              {!task.reports.loudness && !task.reports.stats_diff ? (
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
    </div>
  );
}
