import React, { useEffect, useState } from "react";
import { useParams, Link } from "react-router-dom";
import { motion } from "framer-motion";
import { AudioLines, Download, AlertTriangle, CheckCircle2, Clock3, ArrowLeft } from "lucide-react";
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

export function TaskDetailPage({ module: _module }: { module: string | null }): React.ReactElement {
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

  return (
    <div className="mx-auto max-w-7xl px-6 py-8 space-y-6">
      <div className="flex items-center gap-3">
        <Link to="/mastering/tasks" className="btn-ghost"><ArrowLeft size={14} /> 返回</Link>
        <div className="label-mono">TASK ID · {taskId}</div>
      </div>

      <section className="panel relative overflow-hidden p-6">
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2 mb-2">
              <span className="chip">{task?.module ?? "—"}</span>
              <span className="chip" style={{ color: s.fg, borderColor: s.border, backgroundColor: s.bg }}>{status.toUpperCase()}</span>
              <span className="chip" style={{ color: wsStatus === "open" ? "var(--success)" : "var(--fg-muted)", borderColor: wsStatus === "open" ? "var(--success)" : "var(--border-primary)" }}>
                WS {wsStatus.toUpperCase()}
              </span>
            </div>
            <h1 className="text-3xl font-light tracking-tight" style={{ color: "var(--fg-primary)" }}>{task?.title ?? "加载中..."}</h1>
            <div className="mt-2 flex flex-wrap items-center gap-x-6 gap-y-1 text-sm" style={{ color: "var(--fg-secondary)" }}>
              <span>创建于 {fmtDate(task?.created_at)}</span>
              {task?.started_at && <span>开始于 {fmtDate(task.started_at)}</span>}
              {task?.finished_at && <span>完成于 {fmtDate(task.finished_at)}</span>}
              {task?.duration_fmt && <span>总处理时长 <b style={{ color: "var(--fg-primary)" }}>{task.duration_fmt}</b></span>}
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
            <span className="label-mono">{task?.current_step ?? "等待处理"}</span>
            <span className="font-mono text-[11px]" style={{ color: "var(--fg-muted)" }}>{progress.toFixed(0)}%</span>
          </div>
          <div className="h-2 w-full rounded-full overflow-hidden" style={{ backgroundColor: "var(--bg-tertiary)" }}>
            <motion.div className="h-full rounded-full" style={{ backgroundColor: s.fg, boxShadow: status === "processing" ? "var(--glow)" : "none" }} animate={{ width: `${progress}%` }} transition={{ type: "spring", stiffness: 200, damping: 30 }} />
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-5">
        <section className="panel p-5 lg:col-span-3">
          <div className="label-mono mb-3">OUTPUT FILES · 输出文件下载</div>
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
                  <button className="btn-primary !py-1.5 !px-3 text-xs">下载</button>
                </a>
              ))}
            </div>
          )}
        </section>
        <section className="panel p-5 lg:col-span-2 space-y-3">
          <div className="label-mono mb-1">REPORT · 响度 / 统计报告</div>
          {!task?.reports || Object.keys(task.reports).length === 0 ? (
            <div className="text-xs" style={{ color: "var(--fg-muted)" }}>暂无报告。</div>
          ) : (
            <pre className="rounded-md border p-3 font-mono text-[11px] overflow-x-auto"
              style={{ borderColor: "var(--border-primary)", backgroundColor: "var(--bg-secondary)", color: "var(--fg-secondary)", maxHeight: 360 }}>
{JSON.stringify(task.reports, null, 2)}
            </pre>
          )}
          {task?.error_code && (
            <div className="rounded-md border p-3 text-xs" style={{ borderColor: "var(--error)", backgroundColor: "rgba(239,68,68,0.08)", color: "var(--error)" }}>
              <div className="font-mono text-[10px] uppercase tracking-widest mb-1">ERROR · {task.error_code}</div>
              <div>{task.error_message ?? "Unknown"}</div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
