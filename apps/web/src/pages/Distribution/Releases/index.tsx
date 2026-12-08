import React, { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { AlertCircle, Globe, Loader2, Plus, RefreshCw, Search, X } from "lucide-react";
import type { ReleaseSummaryDto } from "@airtone/shared";
import { WORKPLACE_RELEASE_STATUS } from "@airtone/shared";
import { useDistribution, useDistributionErrorMessage } from "@/contexts/DistributionContext";

type Tr = (k: string, o?: any) => string;

const PAGE_SIZE = 20;
/** 可选页大小（上游接口 page_size 上限 200）。 */
const PAGE_SIZES = [20, 50, 100] as const;
const STATUS_COLOR: Record<string, string> = {
  DRAFT: "var(--fg-muted)",
  PENDING_REVIEW: "var(--warning)",
  FIX_REQUIRED: "#ef4444",
  APPROVED: "var(--info)",
  SUBMITTED_TO_DSP: "var(--accent)",
  PUBLISHED: "var(--success)",
  BLOCKED: "#ef4444",
};

export function statusLabel(tr: Tr, status: string): string {
  const key = `status.${status.toLowerCase()}`;
  const v = tr(key);
  return v === key ? status : v;
}

export function ReleasesPage(): React.ReactElement {
  const { api, refresh } = useDistribution();
  const errText = useDistributionErrorMessage();
  const { t } = useTranslation(["distribution", "common"]);
  const tr = t as unknown as Tr;
  const nav = useNavigate();

  const [items, setItems] = useState<ReleaseSummaryDto[]>([]);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [status, setStatus] = useState("");
  const [acrOnly, setAcrOnly] = useState(false);
  const [keyword, setKeyword] = useState("");
  const [q, setQ] = useState("");
  const [pageSize, setPageSize] = useState<number>(PAGE_SIZE);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(async (): Promise<void> => {
    setLoading(true);
    setErr(null);
    try {
      const list = await api.releases({
        status: status || undefined,
        acr_alert: acrOnly ? true : undefined,
        q: q || undefined,
        page,
        page_size: pageSize,
      });
      setItems(list.items);
      setTotal(list.total);
    } catch (e) {
      setErr(errText(e));
    } finally {
      setLoading(false);
    }
  }, [api, status, acrOnly, q, page, pageSize, errText]);

  useEffect(() => { void load(); }, [load]);

  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  return (
    <div className="mx-auto max-w-6xl px-6 py-8 space-y-6">
      <section className="panel relative overflow-hidden p-8">
        <div className="pointer-events-none absolute inset-0" style={{ background: "radial-gradient(600px 280px at 90% -20%, var(--accent-weak), transparent 60%)" }} />
        <div className="relative flex flex-wrap items-end justify-between gap-4">
          <div>
            <span className="chip chip-accent">{tr("releases.title_en")}</span>
            <h1 className="mt-3 text-3xl font-light tracking-tight" style={{ color: "var(--fg-primary)" }}>{tr("releases.title_zh")}</h1>
            <p className="mt-2 max-w-2xl text-sm leading-relaxed" style={{ color: "var(--fg-secondary)" }}>{tr("releases.subtitle")}</p>
          </div>
          <div className="flex items-center gap-2">
            <button className="btn-ghost" disabled={loading} onClick={() => { void refresh(); void load(); }}>
              {loading ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />} {tr("releases.refresh")}
            </button>
            <button className="btn-primary" onClick={() => nav("/distribution/release/new")}>
              <Plus size={14} /> {tr("releases.new")}
            </button>
          </div>
        </div>
      </section>

      <section className="panel">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b px-6 py-4" style={{ borderColor: "var(--border-primary)" }}>
          <span className="label-mono">{tr("releases.list_label")}</span>
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative">
              <Search size={13} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2" style={{ color: "var(--fg-muted)" }} />
              <input
                className="w-52 rounded-md border py-1.5 pl-8 pr-7 text-xs bg-[var(--bg-primary)] outline-none"
                style={{ borderColor: "var(--border-primary)", color: "var(--fg-primary)" }}
                value={keyword}
                placeholder={tr("releases.search_placeholder")}
                onChange={e => {
                  const v = e.target.value;
                  setKeyword(v);
                  // 清空输入框时自动回到无关键词的第一页
                  if (!v.trim() && q) { setQ(""); setPage(1); }
                }}
                onKeyDown={e => { if (e.key === "Enter") { setQ(keyword.trim()); setPage(1); } }}
              />
              {keyword ? (
                <button
                  type="button"
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded p-0.5"
                  style={{ color: "var(--fg-muted)" }}
                  title={tr("releases.clear_search")}
                  onClick={() => { setKeyword(""); if (q) { setQ(""); setPage(1); } }}
                >
                  <X size={12} />
                </button>
              ) : null}
            </div>
            <button className="btn-ghost !px-2 !py-1 text-xs" onClick={() => { setQ(keyword.trim()); setPage(1); }}>
              <Search size={13} /> {tr("releases.search")}
            </button>
            <label className="flex items-center gap-2 text-xs" style={{ color: "var(--fg-secondary)" }}>
              <input
                type="checkbox"
                checked={acrOnly}
                onChange={e => { setAcrOnly(e.target.checked); setPage(1); }}
                className="h-3.5 w-3.5 accent-[#ef4444]"
              />
              {tr("releases.acr_only")}
            </label>
            <select
              className="rounded-md border px-3 py-1.5 text-xs bg-[var(--bg-primary)] outline-none"
              style={{ borderColor: "var(--border-primary)", color: "var(--fg-primary)" }}
              value={status}
              onChange={e => { setStatus(e.target.value); setPage(1); }}
            >
              <option value="">{tr("releases.all_status")}</option>
              {WORKPLACE_RELEASE_STATUS.map(s => <option key={s} value={s}>{statusLabel(tr, s)}</option>)}
            </select>
            <select
              className="rounded-md border px-3 py-1.5 text-xs bg-[var(--bg-primary)] outline-none"
              style={{ borderColor: "var(--border-primary)", color: "var(--fg-primary)" }}
              value={pageSize}
              title={tr("releases.page_size")}
              onChange={e => { setPageSize(Number(e.target.value)); setPage(1); }}
            >
              {PAGE_SIZES.map(n => <option key={n} value={n}>{tr("releases.page_size_n", { n })}</option>)}
            </select>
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
          <div className="p-10 text-center">
            <Globe size={28} style={{ color: "var(--fg-muted)" }} className="mx-auto" />
            <div className="mt-3 text-sm" style={{ color: "var(--fg-muted)" }}>{tr("releases.empty")}</div>
            <button className="btn-primary mt-4" onClick={() => nav("/distribution/release/new")}>
              <Plus size={14} /> {tr("releases.new")}
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b" style={{ borderColor: "var(--border-primary)" }}>
                  <Th>{tr("releases.col.title")}</Th>
                  <Th>{tr("releases.col.type")}</Th>
                  <Th>{tr("releases.col.status")}</Th>
                  <Th>{tr("releases.col.release_date")}</Th>
                  <Th>{tr("releases.col.catalogue")}</Th>
                  <Th>{tr("releases.col.upc")}</Th>
                  <Th right>{tr("releases.col.tracks")}</Th>
                  <Th>{tr("releases.col.created")}</Th>
                </tr>
              </thead>
              <tbody>
                {items.map(r => (
                  <tr
                    key={r.id}
                    className="cursor-pointer border-b last:border-0 hover:bg-[var(--bg-hover)]"
                    style={{ borderColor: "var(--border-primary)" }}
                    onClick={() => nav(`/distribution/releases/${r.id}`)}
                  >
                    <Td>
                      <span className="inline-flex items-center gap-2">
                        <span style={{ color: "var(--fg-primary)" }}>{r.title || tr("releases.untitled")}</span>
                        {r.acr_alert ? (
                          <span
                            className="font-mono text-sm font-bold leading-none"
                            style={{ color: "#ef4444" }}
                            title={tr("releases.acr_badge")}
                            aria-label={tr("releases.acr_badge")}
                          >
                            !
                          </span>
                        ) : null}
                      </span>
                    </Td>
                    <Td mono>{r.release_type}</Td>
                    <Td>
                      <span className="chip" style={{ borderColor: STATUS_COLOR[r.status] ?? "var(--border-primary)", color: STATUS_COLOR[r.status] ?? "var(--fg-muted)" }}>
                        {statusLabel(tr, r.status)}
                      </span>
                    </Td>
                    <Td mono className="whitespace-nowrap">{r.release_date ?? "—"}</Td>
                    <Td mono>{r.catalogue_number ?? "—"}</Td>
                    <Td mono>{r.upc ?? "—"}</Td>
                    <Td right mono>{r.track_count != null ? r.track_count : "—"}</Td>
                    <Td className="whitespace-nowrap">{r.created_at ? new Date(r.created_at).toLocaleDateString() : "—"}</Td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {totalPages > 1 ? (
          <div className="flex items-center justify-between border-t px-6 py-3" style={{ borderColor: "var(--border-primary)" }}>
            <span className="text-xs" style={{ color: "var(--fg-muted)" }}>{tr("releases.page_info", { page, total: totalPages })}</span>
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
  return <th className={`whitespace-nowrap px-6 py-3 font-mono text-[10px] uppercase tracking-widest ${right ? "text-right" : "text-left"}`} style={{ color: "var(--fg-muted)" }}>{children}</th>;
}

function Td({ children, right, mono, className = "" }: { children: React.ReactNode; right?: boolean; mono?: boolean; className?: string }): React.ReactElement {
  return <td className={`px-6 py-3 ${right ? "text-right" : ""} ${mono ? "font-mono" : ""} ${className}`} style={{ color: "var(--fg-secondary)" }}>{children}</td>;
}
