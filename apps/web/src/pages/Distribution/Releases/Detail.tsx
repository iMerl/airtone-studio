import React, { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate, useParams } from "react-router-dom";
import { AlertCircle, ArrowLeft, CheckCircle2, Circle, Loader2, Pencil, RefreshCw, XCircle } from "lucide-react";
import type { ReleaseDetailViewDto } from "@airtone/shared";
import { useDistribution, useDistributionErrorMessage } from "@/contexts/DistributionContext";
import { statusLabel } from "./index.js";

type Tr = (k: string, o?: any) => string;

const EDITABLE = new Set(["DRAFT", "FIX_REQUIRED", "PENDING_REVIEW"]);

export function ReleaseDetailPage(): React.ReactElement {
  const { id } = useParams<{ id: string }>();
  const releaseId = Number(id);
  const { api } = useDistribution();
  const errText = useDistributionErrorMessage();
  const { t } = useTranslation(["distribution", "common"]);
  const tr = t as unknown as Tr;
  const nav = useNavigate();

  const [view, setView] = useState<ReleaseDetailViewDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(async (): Promise<void> => {
    if (!Number.isFinite(releaseId)) return;
    setLoading(true);
    setErr(null);
    try {
      setView(await api.releaseDetail(releaseId));
    } catch (e) {
      setErr(errText(e));
    } finally {
      setLoading(false);
    }
  }, [api, releaseId, errText]);

  useEffect(() => { void load(); }, [load]);

  if (loading) {
    return (
      <div className="mx-auto max-w-5xl px-6 py-10 flex items-center gap-2 text-sm" style={{ color: "var(--fg-muted)" }}>
        <Loader2 size={16} className="animate-spin" /> {tr("common:status.loading")}
      </div>
    );
  }

  if (err || !view) {
    return (
      <div className="mx-auto max-w-5xl px-6 py-10 space-y-4">
        <button className="btn-ghost" onClick={() => nav("/distribution/releases")}><ArrowLeft size={14} /> {tr("detail.back")}</button>
        <div className="panel p-6 flex items-start gap-3" style={{ borderColor: "rgba(239,68,68,0.45)" }}>
          <AlertCircle size={16} style={{ color: "#ef4444" }} className="mt-0.5 shrink-0" />
          <div className="text-sm" style={{ color: "var(--fg-secondary)" }}>{err ?? tr("detail.load_failed")}</div>
        </div>
      </div>
    );
  }

  const { detail, progress } = view;

  return (
    <div className="mx-auto max-w-5xl px-6 py-8 space-y-6">
      <div className="flex items-center justify-between gap-3">
        <button className="btn-ghost" onClick={() => nav("/distribution/releases")}><ArrowLeft size={14} /> {tr("detail.back")}</button>
        <div className="flex items-center gap-2">
          <button className="btn-ghost" onClick={() => void load()}><RefreshCw size={14} /> {tr("detail.refresh")}</button>
          {EDITABLE.has(detail.status) ? (
            <button className="btn-primary" onClick={() => nav(`/distribution/release/new?id=${detail.id}`)}>
              <Pencil size={14} /> {tr("detail.edit")}
            </button>
          ) : null}
        </div>
      </div>

      <section className="panel relative overflow-hidden p-8">
        <div className="pointer-events-none absolute inset-0" style={{ background: "radial-gradient(600px 280px at 90% -20%, var(--accent-weak), transparent 60%)" }} />
        <div className="relative flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <span className="chip chip-accent">{statusLabel(tr, detail.status)}</span>
            <h1 className="mt-3 text-3xl font-light tracking-tight" style={{ color: "var(--fg-primary)" }}>{detail.title || tr("releases.untitled")}</h1>
            <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-sm" style={{ color: "var(--fg-secondary)" }}>
              <span>{detail.release_type}</span>
              {detail.catalogue_number ? <span className="font-mono">{detail.catalogue_number}</span> : null}
              {detail.upc ? <span className="font-mono">UPC {detail.upc}</span> : null}
              {detail.release_date ? <span>{t("distribution:detail.release_date")}: {detail.release_date}</span> : null}
            </div>
          </div>
        </div>
      </section>

      {/* 进度 */}
      <section className="panel">
        <div className="border-b px-6 py-4" style={{ borderColor: "var(--border-primary)" }}>
          <span className="label-mono">{tr("detail.progress")}</span>
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-3 p-6">
          {progress.steps.map((step, i) => {
            const done = i < progress.current_step_index;
            const current = i === progress.current_step_index;
            return (
              <React.Fragment key={step}>
                <div className="flex items-center gap-2">
                  {progress.failed && current ? (
                    <XCircle size={16} style={{ color: "#ef4444" }} />
                  ) : done ? (
                    <CheckCircle2 size={16} style={{ color: "var(--success)" }} />
                  ) : current ? (
                    <Circle size={16} style={{ color: "var(--accent)" }} />
                  ) : (
                    <Circle size={16} style={{ color: "var(--fg-disabled)" }} />
                  )}
                  <span className="text-sm" style={{ color: current ? "var(--fg-primary)" : done ? "var(--fg-secondary)" : "var(--fg-muted)" }}>
                    {statusLabel(tr, step)}
                  </span>
                </div>
                {i < progress.steps.length - 1 ? <div className="h-px w-6" style={{ backgroundColor: "var(--border-primary)" }} /> : null}
              </React.Fragment>
            );
          })}
        </div>
      </section>

      {/* 元数据 */}
      <section className="panel">
        <div className="border-b px-6 py-4" style={{ borderColor: "var(--border-primary)" }}>
          <span className="label-mono">{tr("detail.metadata")}</span>
        </div>
        <dl className="grid grid-cols-1 gap-x-8 gap-y-4 p-6 sm:grid-cols-3">
          <Info label={tr("detail.artist")} value={detail.primary_artist ?? "—"} />
          <Info label={tr("detail.label")} value={detail.label ?? "—"} />
          <Info label={tr("detail.genre")} value={detail.primary_genre_display ?? detail.primary_genre ?? "—"} />
          <Info label={tr("detail.language")} value={detail.language ?? "—"} />
          <Info label={tr("detail.explicit")} value={detail.explicit ? tr("bool.yes") : tr("bool.no")} />
          <Info label={tr("detail.submitted_at")} value={detail.submitted_at ? new Date(detail.submitted_at).toLocaleString() : "—"} />
        </dl>
      </section>

      {/* 曲目 */}
      <section className="panel">
        <div className="border-b px-6 py-4" style={{ borderColor: "var(--border-primary)" }}>
          <span className="label-mono">{tr("detail.lineup")} · {detail.tracks.length}</span>
        </div>
        {detail.tracks.length === 0 ? (
          <div className="p-8 text-center text-sm" style={{ color: "var(--fg-muted)" }}>{tr("detail.no_tracks")}</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b" style={{ borderColor: "var(--border-primary)" }}>
                  <th className="px-6 py-3 text-left font-mono text-[10px] uppercase tracking-widest" style={{ color: "var(--fg-muted)" }}>#</th>
                  <th className="px-6 py-3 text-left font-mono text-[10px] uppercase tracking-widest" style={{ color: "var(--fg-muted)" }}>{tr("builder.lineup.title")}</th>
                  <th className="px-6 py-3 text-left font-mono text-[10px] uppercase tracking-widest" style={{ color: "var(--fg-muted)" }}>ISRC</th>
                  <th className="px-6 py-3 text-left font-mono text-[10px] uppercase tracking-widest" style={{ color: "var(--fg-muted)" }}>{tr("detail.genre")}</th>
                  <th className="px-6 py-3 text-right font-mono text-[10px] uppercase tracking-widest" style={{ color: "var(--fg-muted)" }}>{tr("detail.duration")}</th>
                </tr>
              </thead>
              <tbody>
                {detail.tracks.map((track, i) => (
                  <tr key={track.track_id ?? i} className="border-b last:border-0" style={{ borderColor: "var(--border-primary)" }}>
                    <td className="px-6 py-3 font-mono" style={{ color: "var(--fg-muted)" }}>{track.track_no ?? i + 1}</td>
                    <td className="px-6 py-3" style={{ color: "var(--fg-primary)" }}>{track.title}</td>
                    <td className="px-6 py-3 font-mono" style={{ color: "var(--fg-secondary)" }}>{track.isrc ?? "—"}</td>
                    <td className="px-6 py-3" style={{ color: "var(--fg-secondary)" }}>{track.genre_display ?? track.genre_code ?? "—"}</td>
                    <td className="px-6 py-3 text-right font-mono" style={{ color: "var(--fg-secondary)" }}>{formatDuration(track.duration_ms)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

function Info({ label, value }: { label: string; value: string }): React.ReactElement {
  return (
    <div>
      <dt className="label-mono">{label}</dt>
      <dd className="mt-0.5 truncate text-sm" style={{ color: "var(--fg-primary)" }}>{value}</dd>
    </div>
  );
}

function formatDuration(ms: number | null): string {
  if (!ms || ms <= 0) return "—";
  const total = Math.round(ms / 1000);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}
