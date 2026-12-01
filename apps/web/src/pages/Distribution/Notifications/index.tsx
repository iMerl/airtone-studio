import React, { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { AlertCircle, ArrowRight, Bell, CheckCircle2, Info, Loader2, RefreshCw } from "lucide-react";
import type { DistributionNotificationDto } from "@airtone/shared";
import { NOTIFICATIONS_SEEN_KEY, useDistribution, useDistributionErrorMessage } from "@/contexts/DistributionContext";

type Tr = (k: string, o?: any) => string;

const PAGE_SIZE = 30;

const INFO_STYLE: { color: string; Icon: typeof Info } = { color: "var(--info)", Icon: Info };

/** 通知类型 → 图标与颜色（对齐上游移动端 type：info/success/warning/error）。 */
const TYPE_STYLE: Record<string, { color: string; Icon: typeof Info }> = {
  success: { color: "var(--success)", Icon: CheckCircle2 },
  warning: { color: "var(--warning)", Icon: AlertCircle },
  error: { color: "#ef4444", Icon: AlertCircle },
  info: INFO_STYLE,
};

export function NotificationsPage(): React.ReactElement {
  const { api, markNotificationsSeen } = useDistribution();
  const errText = useDistributionErrorMessage();
  const { t } = useTranslation(["distribution", "common"]);
  const tr = t as unknown as Tr;
  const nav = useNavigate();

  const [items, setItems] = useState<DistributionNotificationDto[]>([]);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  // 进入页面时冻结「上次已读时间点」：之后的已读写入不影响本次的新增标记
  const [seenBaseline] = useState<string | null>(() => {
    try { return localStorage.getItem(NOTIFICATIONS_SEEN_KEY); } catch { return null; }
  });

  const load = useCallback(async (): Promise<void> => {
    setLoading(true);
    setErr(null);
    try {
      const res = await api.notifications({ page, page_size: PAGE_SIZE });
      setItems(res.items);
      setTotal(res.total);
      // 成功拉取后写入已读时间点并清空侧栏角标
      markNotificationsSeen();
    } catch (e) {
      setErr(errText(e));
    } finally {
      setLoading(false);
    }
  }, [api, page, errText, markNotificationsSeen]);

  useEffect(() => { void load(); }, [load]);

  /** 是否晚于上次已读时间点（首次使用视为全部新增）。 */
  function isNew(item: DistributionNotificationDto): boolean {
    if (!item.created_at) return false;
    if (!seenBaseline) return true;
    const base = Date.parse(seenBaseline);
    return Number.isFinite(base) ? Date.parse(item.created_at) > base : true;
  }

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <div className="mx-auto max-w-4xl px-6 py-8 space-y-6">
      <section className="panel relative overflow-hidden p-8">
        <div className="pointer-events-none absolute inset-0" style={{ background: "radial-gradient(600px 280px at 90% -20%, var(--accent-weak), transparent 60%)" }} />
        <div className="relative flex flex-wrap items-end justify-between gap-4">
          <div>
            <span className="chip chip-accent">{tr("notifications.title_en")}</span>
            <h1 className="mt-3 text-3xl font-light tracking-tight" style={{ color: "var(--fg-primary)" }}>{tr("notifications.title_zh")}</h1>
            <p className="mt-2 max-w-2xl text-sm leading-relaxed" style={{ color: "var(--fg-secondary)" }}>{tr("notifications.subtitle")}</p>
          </div>
          <button className="btn-ghost" disabled={loading} onClick={() => void load()}>
            {loading ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />} {tr("notifications.refresh")}
          </button>
        </div>
      </section>

      <section className="panel">
        <div className="flex items-center justify-between border-b px-6 py-4" style={{ borderColor: "var(--border-primary)" }}>
          <span className="label-mono">{tr("notifications.list_heading")} · {total}</span>
          <span className="font-mono text-[10px] tracking-widest" style={{ color: "var(--fg-muted)" }}>{page} / {totalPages}</span>
        </div>

        {err ? (
          <div className="m-6 flex items-start gap-3 rounded-md border px-4 py-3" style={{ borderColor: "rgba(239,68,68,0.45)", backgroundColor: "rgba(239,68,68,0.07)" }}>
            <AlertCircle size={15} style={{ color: "#ef4444" }} className="mt-0.5 shrink-0" />
            <div className="text-sm" style={{ color: "var(--fg-secondary)" }}>{err}</div>
          </div>
        ) : null}

        {loading ? (
          <div className="flex items-center gap-3 px-6 py-12 text-sm" style={{ color: "var(--fg-muted)" }}>
            <Loader2 size={16} className="animate-spin" /> {tr("common:status.loading")}
          </div>
        ) : items.length === 0 ? (
          <div className="flex flex-col items-center gap-2 px-6 py-16 text-center" style={{ color: "var(--fg-muted)" }}>
            <Bell size={36} style={{ color: "var(--accent)", opacity: 0.5 }} />
            <span className="label-mono">{tr("notifications.empty")}</span>
            <p className="text-xs" style={{ color: "var(--fg-secondary)" }}>{tr("notifications.empty_desc")}</p>
          </div>
        ) : (
          <ul className="divide-y" style={{ borderColor: "var(--border-primary)" }}>
            {items.map(item => {
              const style = TYPE_STYLE[item.type] ?? INFO_STYLE;
              const Icon = style.Icon;
              return (
                <li key={item.id} className="flex items-start gap-3 px-6 py-4">
                  <Icon size={16} className="mt-0.5 shrink-0" style={{ color: style.color }} />
                  <span
                    className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full"
                    style={{ backgroundColor: isNew(item) ? "var(--accent)" : "transparent" }}
                    aria-label={isNew(item) ? tr("notifications.new") : undefined}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                      <span className="text-sm" style={{ color: "var(--fg-primary)" }}>{item.title}</span>
                      {isNew(item) ? (
                        <span className="font-mono text-[9px] uppercase tracking-widest" style={{ color: "var(--accent)" }}>{tr("notifications.new")}</span>
                      ) : null}
                      <span className="font-mono text-[10px] tracking-widest" style={{ color: "var(--fg-muted)" }}>
                        {item.created_at ? new Date(item.created_at).toLocaleString() : "—"}
                      </span>
                    </div>
                    {item.body ? <p className="mt-1 text-xs leading-relaxed" style={{ color: "var(--fg-secondary)" }}>{item.body}</p> : null}
                  </div>
                  {item.release_id != null ? (
                    <button className="btn-ghost shrink-0 !px-2 !py-1 text-xs" onClick={() => nav(`/distribution/releases/${item.release_id}`)}>
                      {tr("notifications.view_release")} <ArrowRight size={12} />
                    </button>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}

        {totalPages > 1 ? (
          <div className="flex items-center justify-end gap-2 border-t px-6 py-4" style={{ borderColor: "var(--border-primary)" }}>
            <button className="btn-ghost" disabled={loading || page <= 1} onClick={() => setPage(p => Math.max(1, p - 1))}>
              {tr("pagination.prev")}
            </button>
            <button className="btn-ghost" disabled={loading || page >= totalPages} onClick={() => setPage(p => Math.min(totalPages, p + 1))}>
              {tr("pagination.next")}
            </button>
          </div>
        ) : null}
      </section>
    </div>
  );
}
