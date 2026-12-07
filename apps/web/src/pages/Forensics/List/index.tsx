import React, { useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { CheckCircle2, Clock3, XCircle, ArrowRight, ScanSearch, Sparkles, Trash2, Loader2 } from "lucide-react";
import { useApiKey } from "@/contexts/ApiKeyContext";
import { useToast } from "@/components/ui/toast";
import { fmtDate } from "@/lib/utils";
import type { TaskRO } from "@airtone/shared";

const STATUS_STYLES: Record<string, { fg: string; bg: string; border: string; icon: any }> = {
  completed:  { fg: "var(--success)", bg: "rgba(16,185,129,.1)",  border: "var(--success)", icon: CheckCircle2 },
  processing: { fg: "var(--accent)",  bg: "var(--accent-weak)",    border: "var(--accent)",  icon: Clock3 },
  pending:    { fg: "var(--fg-muted)", bg: "var(--bg-tertiary)",    border: "var(--border-primary)", icon: Clock3 },
  queued:     { fg: "var(--info)",    bg: "rgba(59,130,246,.1)",   border: "var(--info)",    icon: Clock3 },
  failed:     { fg: "var(--error)",   bg: "rgba(239,68,68,.1)",    border: "var(--error)",   icon: XCircle },
  cancelled:  { fg: "var(--fg-muted)", bg: "var(--bg-tertiary)",    border: "var(--border-primary)", icon: XCircle },
};

export function ForensicsListPage(): React.ReactElement {
  const { t } = useTranslation(["forensics", "common"]);
  const [sp, setSp] = useSearchParams();
  const tab = sp.get("tab") === "cleanup" ? "cleanup" : "forensics";
  const nav = useNavigate();
  const { fetchWithAuth } = useApiKey();
  const toast = useToast();

  const [items, setItems] = useState<TaskRO[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const pageSize = 20;
  const [tick, setTick] = useState(0);
  const [pendingDelete, setPendingDelete] = useState<{ task: TaskRO | null; busy: boolean }>({ task: null, busy: false });

  useEffect(() => {
    const query = new URLSearchParams();
    query.set("module", tab);
    query.set("page", String(page));
    query.set("page_size", String(pageSize));
    fetchWithAuth(`/api/tasks?${query.toString()}`)
      .then(r => r.ok ? r.json() : { items: [], total: 0 })
      .then(d => { setItems(d.items ?? []); setTotal(d.total ?? 0); });
  }, [tab, page, fetchWithAuth, tick]);

  const confirmDelete = async (): Promise<void> => {
    const target = pendingDelete.task;
    if (!target) return;
    setPendingDelete(d => ({ ...d, busy: true }));
    try {
      const res = await fetchWithAuth(`/api/tasks/${target.id}`, { method: "DELETE" });
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        throw new Error(body?.message ?? t("forensics:list.delete.action"));
      }
      toast.success({ title: t("forensics:list.delete.deleted") });
      setPendingDelete({ task: null, busy: false });
      setTick(v => v + 1);
    } catch (e) {
      toast.error({ title: e instanceof Error ? e.message : t("forensics:list.delete.action") });
      setPendingDelete(d => ({ ...d, busy: false }));
    }
  };

  return (
    <div className="mx-auto max-w-7xl px-6 py-8 space-y-6">
      <header className="flex flex-col gap-1">
        <span className="font-mono text-[10px] uppercase tracking-[0.22em]" style={{ color: "var(--fg-muted)" }}>{t("forensics:list.title_en")}</span>
        <h1 className="text-3xl font-light tracking-tight" style={{ color: "var(--fg-primary)" }}>{t("forensics:list.title_zh")}</h1>
        <p className="text-sm" style={{ color: "var(--fg-secondary)" }}>{t("forensics:list.desc", { total })}</p>
      </header>

      <section className="panel p-2">
        <div className="flex flex-wrap gap-2">
          {([
            ["forensics", t("forensics:list.detect_tab"), ScanSearch],
            ["cleanup", t("forensics:list.cleanup_tab"), Sparkles],
          ] as const).map(([key, label, Icon]) => (
            <button
              key={key}
              onClick={() => { setPage(1); setSp(key === "cleanup" ? { tab: "cleanup" } : {}); }}
              className="inline-flex items-center gap-2 rounded-md border px-4 py-2 text-sm"
              style={{
                borderColor: tab === key ? "var(--accent)" : "var(--border-primary)",
                backgroundColor: tab === key ? "var(--accent-weak)" : "transparent",
                color: tab === key ? "var(--accent)" : "var(--fg-secondary)",
              }}
            >
              <Icon size={14} /> {label}
            </button>
          ))}
        </div>
      </section>

      <section className="panel">
        <div className="grid grid-cols-12 gap-4 border-b px-5 py-3 font-mono text-[10px] uppercase tracking-[0.2em]" style={{ borderColor: "var(--border-primary)", color: "var(--fg-muted)" }}>
          <div className="col-span-5">TITLE / MODULE</div>
          <div className="col-span-2 hidden md:block">CREATED</div>
          <div className="col-span-2 hidden md:block">DURATION</div>
          <div className="col-span-2 md:col-span-1">STATUS</div>
          <div className="col-span-3 md:col-span-2">PROGRESS</div>
        </div>
        <div className="divide-y" style={{ borderColor: "var(--border-primary)" }}>
          {items.length === 0 && (
            <div className="py-16 text-center" style={{ color: "var(--fg-muted)" }}>
              <div className="label-mono mb-1">NO TASKS</div>
              <p className="text-sm" style={{ color: "var(--fg-secondary)" }}>{t("forensics:list.empty")}</p>
            </div>
          )}
          {items.map(task => {
            const s = STATUS_STYLES[task.status] ?? STATUS_STYLES.pending!;
            const Icon = s.icon;
            const cleanupReport = task.module === "cleanup"
              ? (task.reports?.cleanup as { no_watermark_detected?: boolean } | undefined)
              : undefined;
            const canDelete = task.status !== "pending" && task.status !== "queued" && task.status !== "processing";
            return (
              <div
                key={task.id}
                role="link"
                tabIndex={0}
                onClick={() => nav(`/forensics/tasks/${task.id}`)}
                onKeyDown={e => { if (e.key === "Enter") nav(`/forensics/tasks/${task.id}`); }}
                className="grid w-full grid-cols-12 gap-4 items-center px-5 py-3 text-left cursor-pointer hover:bg-[var(--bg-hover)] transition-colors"
              >
                <div className="col-span-12 md:col-span-5 flex items-center gap-3 min-w-0">
                  <div className="flex h-8 w-8 items-center justify-center rounded-md border shrink-0" style={{ borderColor: s.border, backgroundColor: s.bg, color: s.fg }}>
                    <Icon size={14} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-medium" style={{ color: "var(--fg-primary)" }}>{task.title}</div>
                    <div className="mt-0.5 flex items-center gap-2">
                      <span className="chip">{task.module}</span>
                      {cleanupReport?.no_watermark_detected && (
                        <span className="chip" style={{ color: "var(--accent)", borderColor: "var(--accent)", backgroundColor: "transparent" }}>
                          {t("forensics:report.no_watermark_short")}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
                <div className="col-span-2 hidden md:block font-mono text-[11px]" style={{ color: "var(--fg-secondary)" }}>{fmtDate(task.created_at)}</div>
                <div className="col-span-2 hidden md:block font-mono text-[11px]" style={{ color: "var(--fg-secondary)" }}>{task.duration_fmt ?? "—"}</div>
                <div className="col-span-2 md:col-span-1"><span className="chip" style={{ color: s.fg, borderColor: s.border, backgroundColor: s.bg }}>{task.status}</span></div>
                <div className="col-span-12 md:col-span-2 flex items-center gap-3">
                  <div className="flex-1 h-1.5 rounded-full overflow-hidden" style={{ backgroundColor: "var(--bg-tertiary)" }}>
                    <div className="h-full rounded-full transition-all" style={{ width: `${task.progress}%`, backgroundColor: s.fg }} />
                  </div>
                  <span className="font-mono text-[10px] whitespace-nowrap" style={{ color: "var(--fg-muted)" }}>{task.progress.toFixed(0)}%</span>
                  {canDelete && (
                    <button
                      type="button"
                      title={t("forensics:list.delete.action")}
                      onClick={e => { e.preventDefault(); e.stopPropagation(); setPendingDelete({ task, busy: false }); }}
                      className="btn-ghost !px-2 !py-1 shrink-0"
                    >
                      <Trash2 size={13} />
                    </button>
                  )}
                  <ArrowRight size={12} style={{ color: "var(--fg-muted)" }} className="shrink-0" />
                </div>
              </div>
            );
          })}
        </div>
        <div className="flex items-center justify-between border-t px-5 py-4" style={{ borderColor: "var(--border-primary)" }}>
          <div className="label-mono">PAGE {page} · {pageSize} / {total}</div>
          <div className="flex gap-2">
            <button onClick={() => setPage(p => Math.max(1, p - 1))} className="btn-ghost" disabled={page <= 1}>上一页</button>
            <button onClick={() => setPage(p => p + 1)} className="btn-ghost" disabled={items.length < pageSize}>下一页</button>
          </div>
        </div>
      </section>

      {pendingDelete.task ? (
        <div
          className="fixed inset-0 z-[90] flex items-center justify-center bg-black/60 p-4"
          onClick={() => (pendingDelete.busy ? undefined : setPendingDelete({ task: null, busy: false }))}
        >
          <div className="panel w-full max-w-sm p-6" onClick={e => e.stopPropagation()}>
            <div className="text-lg" style={{ color: "var(--fg-primary)" }}>{t("forensics:list.delete.title")}</div>
            <p className="mt-2 text-sm" style={{ color: "var(--fg-secondary)" }}>
              {t("forensics:list.delete.confirm", { title: pendingDelete.task.title })}
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button className="btn-ghost" disabled={pendingDelete.busy} onClick={() => setPendingDelete({ task: null, busy: false })}>{t("forensics:list.delete.cancel")}</button>
              <button
                className="btn-primary"
                disabled={pendingDelete.busy}
                style={{ backgroundColor: "rgba(239,68,68,0.9)", borderColor: "rgba(239,68,68,0.9)" }}
                onClick={() => void confirmDelete()}
              >
                {pendingDelete.busy ? <Loader2 size={14} className="animate-spin" /> : <Trash2 size={14} />} {t("forensics:list.delete.confirm_btn")}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
