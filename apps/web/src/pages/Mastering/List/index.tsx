import React, { useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { CheckCircle2, Clock3, XCircle, Search, Filter, ArrowRight, Trash2, Loader2 } from "lucide-react";
import { useApiKey } from "@/contexts/ApiKeyContext";
import { useToast } from "@/components/ui/toast";
import { fmtDate } from "@/lib/utils";
import type { TaskRO, TaskStatus, TaskModule } from "@airtone/shared";

const STATUS_STYLES: Record<string, { fg: string; bg: string; border: string; icon: any }> = {
  completed:  { fg: "var(--success)", bg: "rgba(16,185,129,.1)",  border: "var(--success)", icon: CheckCircle2 },
  processing: { fg: "var(--accent)",  bg: "var(--accent-weak)",    border: "var(--accent)",  icon: Clock3 },
  pending:    { fg: "var(--fg-muted)",bg: "var(--bg-tertiary)",    border: "var(--border-primary)", icon: Clock3 },
  queued:     { fg: "var(--info)",    bg: "rgba(59,130,246,.1)",   border: "var(--info)",    icon: Clock3 },
  failed:     { fg: "var(--error)",   bg: "rgba(239,68,68,.1)",    border: "var(--error)",   icon: XCircle },
  cancelled:  { fg: "var(--fg-muted)",bg: "var(--bg-tertiary)",    border: "var(--border-primary)", icon: XCircle },
};

export function MasteringListPage(): React.ReactElement {
  const { t: tr } = useTranslation("mastering");
  const [sp] = useSearchParams();
  const nav = useNavigate();
  const toast = useToast();
  const { fetchWithAuth } = useApiKey();
  const [items, setItems] = useState<TaskRO[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [pageSize] = useState(20);
  const [status, setStatus] = useState<TaskStatus | undefined>(sp.get("status") as TaskStatus | undefined);
  const [title, setTitle] = useState<string>(sp.get("q") ?? "");
  const [tick, setTick] = useState(0);
  const [pendingDelete, setPendingDelete] = useState<{ task: TaskRO | null; busy: boolean }>({ task: null, busy: false });

  useEffect(() => {
    const query = new URLSearchParams();
    query.set("page", String(page));
    query.set("page_size", String(pageSize));
    if (status) query.set("status", status);
    if (title) query.set("title_like", title);
    fetchWithAuth(`/api/tasks?${query.toString()}`)
      .then(r => r.ok ? r.json() : { items: [], total: 0 })
      .then(d => { setItems(d.items ?? []); setTotal(d.total ?? 0); });
  }, [page, pageSize, status, title, fetchWithAuth, tick]);

  // 列表页存在未完成任务时轮询刷新，保证批量提交后能实时看到进度
  const hasActive = items.some(t => t.status === "pending" || t.status === "queued" || t.status === "processing");
  useEffect(() => {
    if (!hasActive) return;
    const timer = setInterval(() => setTick(v => v + 1), 2500);
    return () => clearInterval(timer);
  }, [hasActive]);

  const confirmDelete = async (): Promise<void> => {
    const target = pendingDelete.task;
    if (!target) return;
    setPendingDelete(d => ({ ...d, busy: true }));
    try {
      const res = await fetchWithAuth(`/api/tasks/${target.id}`, { method: "DELETE" });
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        throw new Error(body?.message ?? tr("list.delete.failed"));
      }
      toast.success({ title: tr("list.delete.deleted") });
      setPendingDelete({ task: null, busy: false });
      setTick(v => v + 1);
    } catch (e) {
      toast.error({ title: e instanceof Error ? e.message : tr("list.delete.failed") });
      setPendingDelete(d => ({ ...d, busy: false }));
    }
  };

  return (
    <div className="mx-auto max-w-7xl px-6 py-8 space-y-6">
      <header className="flex flex-col gap-1">
        <span className="font-mono text-[10px] uppercase tracking-[0.22em]" style={{ color: "var(--fg-muted)" }}>TASKS · 任务列表</span>
        <h1 className="text-3xl font-light tracking-tight" style={{ color: "var(--fg-primary)" }}>最近处理任务</h1>
        <p className="text-sm" style={{ color: "var(--fg-secondary)" }}>共 {total} 条 · 可按状态/标题筛选。</p>
      </header>

      <section className="panel p-4">
        <div className="flex flex-col md:flex-row gap-3 md:items-center md:justify-between">
          <div className="flex items-center gap-2 rounded-md border px-3 py-2 flex-1 max-w-md"
            style={{ borderColor: "var(--border-primary)", backgroundColor: "var(--bg-secondary)" }}>
            <Search size={14} style={{ color: "var(--fg-muted)" }} />
            <input
              className="w-full bg-transparent outline-none text-sm"
              placeholder="搜索标题关键词..."
              value={title}
              onChange={e => setTitle(e.target.value)}
              style={{ color: "var(--fg-primary)" }}
            />
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <span className="chip"><Filter size={12} /> 状态</span>
            {(["all", "pending", "queued", "processing", "completed", "failed"] as const).map(s => (
              <button key={s} onClick={() => setStatus(s === "all" ? undefined : s as TaskStatus)}
                className={["rounded-md border px-3 py-1 text-xs transition-all",
                  (s === "all" ? !status : status === s) ? "border-[var(--accent)] bg-[var(--accent-weak)] text-[var(--accent)]" : ""].join(" ")}
                style={{ borderColor: (s === "all" ? !status : status === s) ? "var(--accent)" : "var(--border-primary)", backgroundColor: "transparent", color: "var(--fg-secondary)" }}>
                {s.toUpperCase()}
              </button>
            ))}
          </div>
        </div>
      </section>

      <section className="panel">
        <div className="grid grid-cols-12 gap-4 border-b px-5 py-3 font-mono text-[10px] uppercase tracking-[0.2em]" style={{ borderColor: "var(--border-primary)", color: "var(--fg-muted)" }}>
          <div className="col-span-5">标题 / 模块</div>
          <div className="col-span-2 hidden md:block">创建时间</div>
          <div className="col-span-2 hidden md:block">时长</div>
          <div className="col-span-2 md:col-span-1">状态</div>
          <div className="col-span-3 md:col-span-2">进度</div>
        </div>
        <div className="divide-y" style={{ borderColor: "var(--border-primary)" }}>
          {items.length === 0 && (
            <div className="py-16 text-center" style={{ color: "var(--fg-muted)" }}>
              <div className="label-mono mb-1">NO TASKS</div>
              <p className="text-sm" style={{ color: "var(--fg-secondary)" }}>暂无数据</p>
            </div>
          )}
          {items.map(t => {
            const s = STATUS_STYLES[t.status] ?? STATUS_STYLES.pending!;
            const Icon = s.icon;
            const detailTo = t.module === "smart_mastering" ? `/mastering/tasks/${t.id}` : `/tasks/${t.id}`;
            const canDelete = t.status !== "pending" && t.status !== "queued" && t.status !== "processing";
            return (
              <div
                key={t.id}
                role="link"
                tabIndex={0}
                onClick={() => nav(detailTo)}
                onKeyDown={e => { if (e.key === "Enter") nav(detailTo); }}
                className="grid grid-cols-12 gap-4 items-center px-5 py-3 cursor-pointer hover:bg-[var(--bg-hover)] transition-colors"
              >
                <div className="col-span-12 md:col-span-5 flex items-center gap-3 min-w-0">
                  <div className="flex h-8 w-8 items-center justify-center rounded-md border shrink-0" style={{ borderColor: s.border, backgroundColor: s.bg, color: s.fg }}>
                    <Icon size={14} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-medium" style={{ color: "var(--fg-primary)" }}>{t.title}</div>
                    <div className="mt-0.5 flex items-center gap-2">
                      <span className="chip">{t.module}</span>
                      <span className="font-mono text-[10px] uppercase tracking-widest md:hidden" style={{ color: "var(--fg-muted)" }}>{fmtDate(t.created_at)}</span>
                    </div>
                  </div>
                </div>
                <div className="col-span-2 hidden md:block font-mono text-[11px]" style={{ color: "var(--fg-secondary)" }}>{fmtDate(t.created_at)}</div>
                <div className="col-span-2 hidden md:block font-mono text-[11px]" style={{ color: "var(--fg-secondary)" }}>{t.duration_fmt ?? "—"}</div>
                <div className="col-span-2 md:col-span-1"><span className="chip" style={{ color: s.fg, borderColor: s.border, backgroundColor: s.bg }}>{t.status}</span></div>
                <div className="col-span-12 md:col-span-2 flex items-center gap-3">
                  <div className="flex-1 h-1.5 rounded-full overflow-hidden" style={{ backgroundColor: "var(--bg-tertiary)" }}>
                    <div className="h-full rounded-full transition-all" style={{ width: `${t.progress}%`, backgroundColor: s.fg }} />
                  </div>
                  <span className="font-mono text-[10px] whitespace-nowrap" style={{ color: "var(--fg-muted)" }}>{t.progress.toFixed(0)}%</span>
                  {canDelete && (
                    <button
                      type="button"
                      title={tr("list.delete.action")}
                      onClick={e => { e.preventDefault(); e.stopPropagation(); setPendingDelete({ task: t, busy: false }); }}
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
            <div className="text-lg" style={{ color: "var(--fg-primary)" }}>{tr("list.delete.title")}</div>
            <p className="mt-2 text-sm" style={{ color: "var(--fg-secondary)" }}>
              {tr("list.delete.confirm", { title: pendingDelete.task.title })}
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button className="btn-ghost" disabled={pendingDelete.busy} onClick={() => setPendingDelete({ task: null, busy: false })}>{tr("list.delete.cancel")}</button>
              <button
                className="btn-primary"
                disabled={pendingDelete.busy}
                style={{ backgroundColor: "rgba(239,68,68,0.9)", borderColor: "rgba(239,68,68,0.9)" }}
                onClick={() => void confirmDelete()}
              >
                {pendingDelete.busy ? <Loader2 size={14} className="animate-spin" /> : <Trash2 size={14} />} {tr("list.delete.confirm_btn")}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
