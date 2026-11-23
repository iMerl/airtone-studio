import React, { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { AlertCircle, ChartColumn, Loader2, Music3, RefreshCw, TrendingUp } from "lucide-react";
import type { RevenueSummaryDto, RevenueTrendDto } from "@airtone/shared";
import { useDistribution, useDistributionErrorMessage } from "@/contexts/DistributionContext";

type Tr = (k: string, o?: any) => string;

const PAGE_SIZE = 20;

export function RevenuePage(): React.ReactElement {
  const { api } = useDistribution();
  const errText = useDistributionErrorMessage();
  const { t } = useTranslation(["distribution", "common"]);
  const tr = t as unknown as Tr;

  const [summary, setSummary] = useState<RevenueSummaryDto | null>(null);
  const [items, setItems] = useState<RevenueTrendDto[]>([]);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(async (): Promise<void> => {
    setLoading(true);
    setErr(null);
    try {
      const [sum, list] = await Promise.all([
        api.revenueSummary(),
        api.revenueTrends({ page, page_size: PAGE_SIZE }),
      ]);
      setSummary(sum);
      setItems(list.items);
      setTotal(list.total);
    } catch (e) {
      setErr(errText(e));
    } finally {
      setLoading(false);
    }
  }, [api, page, errText]);

  useEffect(() => { void load(); }, [load]);

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const maxStoreSales = summary && summary.by_store.length > 0
    ? summary.by_store.reduce((max, s) => Math.max(max, s.sales), 0)
    : 0;

  return (
    <div className="mx-auto max-w-5xl px-6 py-8 space-y-6">
      <section className="panel relative overflow-hidden p-8">
        <div className="pointer-events-none absolute inset-0" style={{ background: "radial-gradient(600px 280px at 90% -20%, var(--accent-weak), transparent 60%)" }} />
        <div className="relative flex flex-wrap items-end justify-between gap-4">
          <div>
            <span className="chip chip-accent">{tr("revenue.title_en")}</span>
            <h1 className="mt-3 text-3xl font-light tracking-tight" style={{ color: "var(--fg-primary)" }}>{tr("revenue.title_zh")}</h1>
            <p className="mt-2 max-w-2xl text-sm leading-relaxed" style={{ color: "var(--fg-secondary)" }}>{tr("revenue.subtitle")}</p>
          </div>
          <button className="btn-ghost" disabled={loading} onClick={() => void load()}>
            {loading ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />} {tr("revenue.refresh")}
          </button>
        </div>
      </section>

      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="panel p-6">
          <div className="flex items-center gap-2">
            <TrendingUp size={16} style={{ color: "var(--accent)" }} />
            <span className="label-mono">{tr("revenue.total_sales")}</span>
          </div>
          <div className="mt-3 font-mono text-4xl tracking-tight" style={{ color: "var(--fg-primary)" }}>
            {summary ? summary.total_sales.toLocaleString() : "—"}
          </div>
          <div className="mt-1 text-xs" style={{ color: "var(--fg-muted)" }}>{tr("revenue.total_sales_unit")}</div>
        </div>
        <div className="panel p-6">
          <div className="flex items-center gap-2">
            <Music3 size={16} style={{ color: "var(--fg-muted)" }} />
            <span className="label-mono">{tr("revenue.track_count")}</span>
          </div>
          <div className="mt-3 font-mono text-4xl tracking-tight" style={{ color: "var(--fg-primary)" }}>
            {summary ? summary.track_count.toLocaleString() : "—"}
          </div>
          <div className="mt-1 text-xs" style={{ color: "var(--fg-muted)" }}>{tr("revenue.track_count_unit")}</div>
        </div>
      </section>

      <section className="panel">
        <div className="flex items-center gap-2 border-b px-6 py-4" style={{ borderColor: "var(--border-primary)" }}>
          <ChartColumn size={14} style={{ color: "var(--accent)" }} />
          <span className="label-mono">{tr("revenue.by_store")}</span>
        </div>
        {summary && summary.by_store.length > 0 ? (
          <ul className="divide-y" style={{ borderColor: "var(--border-primary)" }}>
            {summary.by_store.map(s => (
              <li key={s.store_name} className="flex items-center gap-4 px-6 py-3">
                <span className="w-40 shrink-0 truncate text-sm" style={{ color: "var(--fg-primary)" }}>{s.store_name}</span>
                <div className="h-1.5 flex-1 overflow-hidden rounded-full" style={{ backgroundColor: "var(--bg-tertiary)" }}>
                  <div
                    className="h-full rounded-full"
                    style={{
                      width: `${maxStoreSales > 0 ? Math.max(4, Math.round((s.sales / maxStoreSales) * 100)) : 0}%`,
                      backgroundColor: "var(--accent)",
                    }}
                  />
                </div>
                <span className="w-24 shrink-0 text-right font-mono text-sm" style={{ color: "var(--fg-secondary)" }}>{s.sales.toLocaleString()}</span>
              </li>
            ))}
          </ul>
        ) : (
          <div className="p-8 text-center text-sm" style={{ color: "var(--fg-muted)" }}>{tr("revenue.by_store_empty")}</div>
        )}
      </section>

      <section className="panel">
        <div className="flex items-center justify-between gap-3 border-b px-6 py-4" style={{ borderColor: "var(--border-primary)" }}>
          <span className="label-mono">{tr("revenue.consumption")}</span>
        </div>

        {err ? (
          <div className="m-6 flex items-start gap-3 rounded-md border px-4 py-3" style={{ borderColor: "rgba(239,68,68,0.45)", backgroundColor: "rgba(239,68,68,0.07)" }}>
            <AlertCircle size={15} style={{ color: "#ef4444" }} className="mt-0.5 shrink-0" />
            <div className="text-sm" style={{ color: "var(--fg-secondary)" }}>{err}</div>
          </div>
        ) : loading ? (
          <div className="flex items-center gap-2 p-8 text-sm" style={{ color: "var(--fg-muted)" }}>
            <Loader2 size={16} className="animate-spin" /> {tr("common:status.loading")}
          </div>
        ) : items.length === 0 ? (
          <div className="p-8 text-center text-sm" style={{ color: "var(--fg-muted)" }}>{tr("revenue.empty")}</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b" style={{ borderColor: "var(--border-primary)" }}>
                  <Th>{tr("revenue.col.date")}</Th>
                  <Th>{tr("revenue.col.isrc")}</Th>
                  <Th>{tr("revenue.col.store")}</Th>
                  <Th>{tr("revenue.col.territory")}</Th>
                  <Th right>{tr("revenue.col.sales")}</Th>
                </tr>
              </thead>
              <tbody>
                {items.map((row, i) => (
                  <tr key={`${row.isrc ?? "-"}-${row.store_name ?? "-"}-${row.trends_for_date ?? "-"}-${i}`} className="border-b last:border-0" style={{ borderColor: "var(--border-primary)" }}>
                    <Td mono>{row.trends_for_date ?? "—"}</Td>
                    <Td mono>{row.isrc ?? "—"}</Td>
                    <Td>{row.store_name ?? "—"}</Td>
                    <Td>{row.territory ?? "—"}</Td>
                    <Td right mono>{row.number_of_sales.toLocaleString()}</Td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {totalPages > 1 ? (
          <div className="flex items-center justify-between border-t px-6 py-3" style={{ borderColor: "var(--border-primary)" }}>
            <span className="text-xs" style={{ color: "var(--fg-muted)" }}>{tr("revenue.page_info", { page, total: totalPages })}</span>
            <div className="flex gap-2">
              <button className="btn-ghost" disabled={page <= 1} onClick={() => setPage(p => Math.max(1, p - 1))}>{tr("pagination.prev")}</button>
              <button className="btn-ghost" disabled={page >= totalPages} onClick={() => setPage(p => Math.min(totalPages, p + 1))}>{tr("pagination.next")}</button>
            </div>
          </div>
        ) : null}
      </section>
    </div>
  );
}

function Th({ children, right }: { children: React.ReactNode; right?: boolean }): React.ReactElement {
  return <th className={`px-6 py-3 font-mono text-[10px] uppercase tracking-widest ${right ? "text-right" : "text-left"}`} style={{ color: "var(--fg-muted)" }}>{children}</th>;
}

function Td({ children, right, mono }: { children: React.ReactNode; right?: boolean; mono?: boolean }): React.ReactElement {
  return (
    <td className={`px-6 py-3 ${right ? "text-right" : ""} ${mono ? "font-mono" : ""}`} style={{ color: "var(--fg-secondary)" }}>
      {children}
    </td>
  );
}
