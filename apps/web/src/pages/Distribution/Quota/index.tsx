import React, { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { AlertCircle, Coins, Download, ExternalLink, Loader2, RefreshCw } from "lucide-react";
import type { QuotaBalanceDto, QuotaConsumptionDto } from "@airtone/shared";
import { useDistribution, useDistributionErrorMessage } from "@/contexts/DistributionContext";

type Tr = (k: string, o?: any) => string;

const ACTIONS = ["release", "upc_allocate", "isrc_allocate", "sla_store", "entity_create", "youtube_whitelist", "admin_adjust", "topup"] as const;
const PAGE_SIZE = 20;

export function QuotaPage(): React.ReactElement {
  const { api, account } = useDistribution();
  const errText = useDistributionErrorMessage();
  const { t } = useTranslation(["distribution", "common"]);
  const tr = t as unknown as Tr;

  const [balance, setBalance] = useState<QuotaBalanceDto | null>(null);
  const [items, setItems] = useState<QuotaConsumptionDto[]>([]);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [action, setAction] = useState("");
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(async (): Promise<void> => {
    setLoading(true);
    setErr(null);
    try {
      const [bal, list] = await Promise.all([
        api.quota(),
        api.consumptions({ action_type: action || undefined, page, page_size: PAGE_SIZE }),
      ]);
      setBalance(bal);
      setItems(list.items);
      setTotal(list.total);
    } catch (e) {
      setErr(errText(e));
    } finally {
      setLoading(false);
    }
  }, [api, action, page, errText]);

  useEffect(() => { void load(); }, [load]);

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  // 充值走上游收银台（AirTone 不处理支付）
  const pricingUrl = account?.base_url ? `${account.base_url.replace(/\/+$/, "")}/pricing` : null;

  const exportCsv = useCallback(async (): Promise<void> => {
    setExporting(true);
    setErr(null);
    try {
      const csv = await api.exportConsumptionsCsv({ action_type: action || undefined });
      const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = `airtone-quota-consumptions-${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch (e) {
      setErr(errText(e));
    } finally {
      setExporting(false);
    }
  }, [api, action, errText]);

  return (
    <div className="mx-auto max-w-5xl px-6 py-8 space-y-6">
      <section className="panel relative overflow-hidden p-8">
        <div className="pointer-events-none absolute inset-0" style={{ background: "radial-gradient(600px 280px at 90% -20%, var(--accent-weak), transparent 60%)" }} />
        <div className="relative flex flex-wrap items-end justify-between gap-4">
          <div>
            <span className="chip chip-accent">{tr("quota.title_en")}</span>
            <h1 className="mt-3 text-3xl font-light tracking-tight" style={{ color: "var(--fg-primary)" }}>{tr("quota.title_zh")}</h1>
            <p className="mt-2 max-w-2xl text-sm leading-relaxed" style={{ color: "var(--fg-secondary)" }}>{tr("quota.subtitle")}</p>
          </div>
          <div className="flex items-center gap-2">
            <a
              className={`btn-primary ${pricingUrl ? "" : "pointer-events-none opacity-40"}`}
              href={pricingUrl ?? undefined}
              target="_blank"
              rel="noopener noreferrer"
              aria-disabled={!pricingUrl}
            >
              <ExternalLink size={14} /> {tr("quota.recharge")}
            </a>
            <button className="btn-ghost" disabled={loading} onClick={() => void load()}>
              {loading ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />} {tr("quota.refresh")}
            </button>
          </div>
        </div>
      </section>

      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="panel p-6">
          <div className="flex items-center gap-2">
            <Coins size={16} style={{ color: "var(--accent)" }} />
            <span className="label-mono">{tr("quota.balance")}</span>
          </div>
          <div className="mt-3 font-mono text-4xl tracking-tight" style={{ color: "var(--fg-primary)" }}>
            {balance ? balance.balance.toLocaleString() : "—"}
          </div>
          <div className="mt-1 text-xs" style={{ color: "var(--fg-muted)" }}>{tr("quota.balance_unit")}</div>
        </div>
        <div className="panel p-6">
          <div className="flex items-center gap-2">
            <Coins size={16} style={{ color: "var(--fg-muted)" }} />
            <span className="label-mono">{tr("quota.distribution_quota")}</span>
          </div>
          <div className="mt-3 font-mono text-4xl tracking-tight" style={{ color: "var(--fg-primary)" }}>
            {balance?.distribution_quota != null ? balance.distribution_quota.toLocaleString() : "—"}
          </div>
          <div className="mt-1 text-xs" style={{ color: "var(--fg-muted)" }}>{tr("quota.account")}{account?.email ? ` · ${account.email}` : ""}</div>
        </div>
      </section>

      <section className="panel">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b px-6 py-4" style={{ borderColor: "var(--border-primary)" }}>
          <span className="label-mono">{tr("quota.consumption")}</span>
          <div className="flex items-center gap-2">
            <select
              className="rounded-md border px-3 py-1.5 text-xs bg-[var(--bg-primary)] outline-none"
              style={{ borderColor: "var(--border-primary)", color: "var(--fg-primary)" }}
              value={action}
              onChange={e => { setAction(e.target.value); setPage(1); }}
            >
              <option value="">{tr("quota.all_actions")}</option>
              {ACTIONS.map(a => <option key={a} value={a}>{tr(`quota.actions.${a}`)}</option>)}
            </select>
            <button className="btn-ghost" disabled={exporting} onClick={() => void exportCsv()}>
              {exporting ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />} {tr("quota.export_csv")}
            </button>
          </div>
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
          <div className="p-8 text-center text-sm" style={{ color: "var(--fg-muted)" }}>{tr("quota.empty")}</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b" style={{ borderColor: "var(--border-primary)" }}>
                  <Th>{tr("quota.col.time")}</Th>
                  <Th>{tr("quota.col.action")}</Th>
                  <Th>{tr("quota.col.target")}</Th>
                  <Th right>{tr("quota.col.points")}</Th>
                  <Th right>{tr("quota.col.after")}</Th>
                </tr>
              </thead>
              <tbody>
                {items.map(row => (
                  <tr key={row.id} className="border-b last:border-0" style={{ borderColor: "var(--border-primary)" }}>
                    <Td>{row.created_at ? new Date(row.created_at).toLocaleString() : "—"}</Td>
                    <Td>{tr(`quota.actions.${row.action_type}`) !== `quota.actions.${row.action_type}` ? tr(`quota.actions.${row.action_type}`) : (row.action_label ?? row.action_type)}</Td>
                    <Td>{row.target_type ? `${row.target_type}${row.target_id ? ` #${row.target_id}` : ""}` : "—"}</Td>
                    <Td right mono style={{ color: row.points > 0 ? "#ef4444" : row.points < 0 ? "var(--success)" : "var(--fg-primary)" }}>
                      {row.points > 0 ? `-${row.points}` : row.points < 0 ? `+${-row.points}` : "0"}
                    </Td>
                    <Td right mono>{row.balance_after.toLocaleString()}</Td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {totalPages > 1 ? (
          <div className="flex items-center justify-between border-t px-6 py-3" style={{ borderColor: "var(--border-primary)" }}>
            <span className="text-xs" style={{ color: "var(--fg-muted)" }}>{tr("quota.page_info", { page, total: totalPages })}</span>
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

function Td({ children, right, mono, style }: { children: React.ReactNode; right?: boolean; mono?: boolean; style?: React.CSSProperties }): React.ReactElement {
  return (
    <td className={`px-6 py-3 ${right ? "text-right" : ""} ${mono ? "font-mono" : ""}`} style={{ color: "var(--fg-secondary)", ...style }}>
      {children}
    </td>
  );
}
