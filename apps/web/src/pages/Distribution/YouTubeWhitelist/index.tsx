import React, { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { AlertCircle, CheckCircle2, ExternalLink, Loader2, RefreshCw, ShieldCheck } from "lucide-react";
import type { YouTubeWhitelistDto, YouTubeWhitelistIsrcOptionDto } from "@airtone/shared";
import { useDistribution, useDistributionErrorMessage } from "@/contexts/DistributionContext";
import { useToast } from "@/components/ui/toast";

type Tr = (k: string, o?: any) => string;

const INPUT = "w-full rounded-md border px-3 py-2 bg-[var(--bg-primary)] outline-none text-sm disabled:opacity-50";
const borderStyle: React.CSSProperties = { borderColor: "var(--border-primary)", color: "var(--fg-primary)" };

/** 白名单状态 → 颜色（对齐上游 whitelist.html 的 statusClass）。 */
const STATUS_COLOR: Record<string, string> = {
  COMPLETED: "var(--success)",
  APPROVED: "var(--success)",
  PENDING: "var(--fg-muted)",
  PENDING_APPROVAL: "var(--warning)",
  REJECTED: "#ef4444",
  FAILED: "#ef4444",
};

export function YouTubeWhitelistPage(): React.ReactElement {
  const { api } = useDistribution();
  const errText = useDistributionErrorMessage();
  const { t } = useTranslation(["distribution", "common"]);
  const tr = t as unknown as Tr;
  const toast = useToast();

  const [videoUrl, setVideoUrl] = useState("");
  const [isrc, setIsrc] = useState("");
  const [items, setItems] = useState<YouTubeWhitelistDto[]>([]);
  const [isrcOptions, setIsrcOptions] = useState<YouTubeWhitelistIsrcOptionDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [refreshing, setRefreshing] = useState<number | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [formErr, setFormErr] = useState<string | null>(null);

  const load = useCallback(async (): Promise<void> => {
    setLoading(true);
    setErr(null);
    try {
      const [res, options] = await Promise.all([
        api.youtubeWhitelist(),
        api.whitelistIsrcOptions().catch(() => [] as YouTubeWhitelistIsrcOptionDto[]),
      ]);
      setItems(res.items);
      setIsrcOptions(options);
    } catch (e) {
      setErr(errText(e));
    } finally {
      setLoading(false);
    }
  }, [api, errText]);

  useEffect(() => { void load(); }, [load]);

  async function submit(): Promise<void> {
    const url = videoUrl.trim();
    const code = isrc.trim().toUpperCase();
    if (!url || !code) return;
    setSubmitting(true);
    setFormErr(null);
    try {
      await api.createYoutubeWhitelist({ video_url: url, isrc: code });
      setVideoUrl("");
      setIsrc("");
      toast.success({ title: tr("whitelist.submit_done") });
      await load();
    } catch (e) {
      setFormErr(errText(e));
    } finally {
      setSubmitting(false);
    }
  }

  async function refreshOne(item: YouTubeWhitelistDto): Promise<void> {
    setRefreshing(item.id);
    setErr(null);
    try {
      await api.refreshYoutubeWhitelist(item.id);
      await load();
    } catch (e) {
      setErr(errText(e));
    } finally {
      setRefreshing(null);
    }
  }

  function statusLabel(status: string): string {
    const key = `whitelist.status_${status.trim().toLowerCase().replace(/\s+/g, "_")}`;
    const v = tr(key);
    return v === key ? status : v;
  }

  const matchedIsrc = isrcOptions.find(o => o.isrc === isrc.trim().toUpperCase());

  return (
    <div className="mx-auto max-w-6xl px-6 py-8 space-y-6">
      <section className="panel relative overflow-hidden p-8">
        <div className="pointer-events-none absolute inset-0" style={{ background: "radial-gradient(600px 280px at 90% -20%, var(--accent-weak), transparent 60%)" }} />
        <div className="relative flex flex-wrap items-end justify-between gap-4">
          <div>
            <span className="chip chip-accent">{tr("whitelist.title_en")}</span>
            <h1 className="mt-3 text-3xl font-light tracking-tight" style={{ color: "var(--fg-primary)" }}>{tr("whitelist.title_zh")}</h1>
            <p className="mt-2 max-w-2xl text-sm leading-relaxed" style={{ color: "var(--fg-secondary)" }}>{tr("whitelist.subtitle")}</p>
          </div>
          <button className="btn-ghost" disabled={loading} onClick={() => void load()}>
            {loading ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />} {tr("whitelist.refresh_list")}
          </button>
        </div>
      </section>

      <section className="panel">
        <div className="flex items-center gap-2 border-b px-6 py-4" style={{ borderColor: "var(--border-primary)" }}>
          <ShieldCheck size={15} style={{ color: "var(--accent)" }} />
          <span className="label-mono">{tr("whitelist.form_heading")}</span>
        </div>
        <div className="space-y-4 p-6">
          {formErr ? (
            <div className="flex items-start gap-3 rounded-md border px-4 py-3" style={{ borderColor: "rgba(239,68,68,0.45)", backgroundColor: "rgba(239,68,68,0.07)" }}>
              <AlertCircle size={15} style={{ color: "#ef4444" }} className="mt-0.5 shrink-0" />
              <div className="text-sm" style={{ color: "var(--fg-secondary)" }}>{formErr}</div>
            </div>
          ) : null}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <label className="block">
              <span className="label-mono">{tr("whitelist.video_url")}</span>
              <input className={INPUT + " mt-1.5"} style={borderStyle} value={videoUrl} disabled={submitting}
                onChange={e => setVideoUrl(e.target.value)} placeholder="https://www.youtube.com/watch?v=..." />
              <span className="mt-1.5 block text-xs" style={{ color: "var(--fg-muted)" }}>{tr("whitelist.video_url_hint")}</span>
            </label>
            <label className="block">
              <span className="label-mono">{tr("whitelist.isrc")}</span>
              <input className={INPUT + " mt-1.5 font-mono uppercase"} style={borderStyle} value={isrc} disabled={submitting}
                list="whitelist-isrc-options" autoComplete="off"
                onChange={e => setIsrc(e.target.value)} placeholder="USXXX0000001" />
              {/* 从已发行曲目中联想 ISRC，选中后下方回显对应曲名 */}
              <datalist id="whitelist-isrc-options">
                {isrcOptions.map(o => (
                  <option key={`${o.release_id}-${o.isrc}`} value={o.isrc}>{o.title}</option>
                ))}
              </datalist>
              <span className="mt-1.5 block text-xs" style={{ color: matchedIsrc ? "var(--success)" : "var(--fg-muted)" }}>
                {matchedIsrc
                  ? `${tr("whitelist.isrc_matched")}: ${matchedIsrc.title}`
                  : tr("whitelist.isrc_hint")}
              </span>
            </label>
          </div>
          <div className="flex items-center justify-between gap-3">
            <span className="text-xs" style={{ color: "var(--fg-muted)" }}>{tr("whitelist.quota_hint")}</span>
            <button className="btn-primary" disabled={submitting || !videoUrl.trim() || !isrc.trim()} onClick={() => void submit()}>
              {submitting ? <Loader2 size={14} className="animate-spin" /> : <ShieldCheck size={14} />} {tr(submitting ? "whitelist.submitting" : "whitelist.submit")}
            </button>
          </div>
        </div>
      </section>

      <section className="panel">
        <div className="flex items-center justify-between border-b px-6 py-4" style={{ borderColor: "var(--border-primary)" }}>
          <span className="label-mono">{tr("whitelist.list_heading")} · {items.length}</span>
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
            <ShieldCheck size={36} style={{ color: "var(--accent)", opacity: 0.5 }} />
            <span className="label-mono">{tr("whitelist.empty")}</span>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b" style={{ borderColor: "var(--border-primary)" }}>
                  <Th>{tr("whitelist.col_video")}</Th>
                  <Th>{tr("whitelist.col_track")}</Th>
                  <Th>{tr("whitelist.col_isrc")}</Th>
                  <Th>{tr("whitelist.col_status")}</Th>
                  <Th>{tr("whitelist.col_created")}</Th>
                  <Th align="right">{tr("whitelist.col_actions")}</Th>
                </tr>
              </thead>
              <tbody>
                {items.map(item => (
                  <tr key={item.id} className="border-b last:border-0" style={{ borderColor: "var(--border-primary)" }}>
                    <td className="px-6 py-3">
                      <a className="inline-flex items-center gap-1.5 break-all text-xs" style={{ color: "var(--accent)" }}
                        href={item.video_url} target="_blank" rel="noopener noreferrer">
                        {item.video_url} <ExternalLink size={11} className="shrink-0" />
                      </a>
                    </td>
                    <td className="px-6 py-3 text-xs" style={{ color: "var(--fg-secondary)" }}>{item.track_title ?? "—"}</td>
                    <td className="px-6 py-3 font-mono text-xs" style={{ color: "var(--fg-secondary)" }}>{item.isrc}</td>
                    <td className="px-6 py-3">
                      <span className="chip" style={{ borderColor: STATUS_COLOR[item.status] ?? "var(--border-primary)", color: STATUS_COLOR[item.status] ?? "var(--fg-muted)" }}>
                        {statusLabel(item.status)}
                      </span>
                      {item.approval_needed && item.approval_status ? (
                        <span className="ml-2 text-[10px]" style={{ color: "var(--fg-muted)" }}>
                          {tr("whitelist.approval")}: {item.approval_status}
                        </span>
                      ) : null}
                      {item.rejection_reason ? (
                        <span className="ml-2 text-[10px]" style={{ color: "#ef4444" }}>{item.rejection_reason}</span>
                      ) : null}
                    </td>
                    <td className="px-6 py-3 text-xs" style={{ color: "var(--fg-muted)" }}>
                      {item.created_at ? new Date(item.created_at).toLocaleString() : "—"}
                    </td>
                    <td className="px-6 py-3 text-right">
                      <button className="btn-ghost !px-2 !py-1 text-xs" disabled={refreshing === item.id} onClick={() => void refreshOne(item)}>
                        {refreshing === item.id ? <Loader2 size={12} className="animate-spin" /> : <RefreshCw size={12} />} {tr("whitelist.refresh")}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="panel p-6">
        <div className="flex items-start gap-3 text-xs" style={{ color: "var(--fg-muted)" }}>
          <CheckCircle2 size={14} style={{ color: "var(--success)" }} className="mt-0.5 shrink-0" />
          <p className="leading-relaxed">{tr("whitelist.desc_note")}</p>
        </div>
      </section>
    </div>
  );
}

function Th({ children, align = "left" }: { children: React.ReactNode; align?: "left" | "right" }): React.ReactElement {
  return (
    <th className={`px-6 py-3 font-mono text-[10px] uppercase tracking-widest ${align === "right" ? "text-right" : "text-left"}`} style={{ color: "var(--fg-muted)" }}>
      {children}
    </th>
  );
}
