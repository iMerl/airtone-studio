import React, { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { motion } from "framer-motion";
import {
  ArrowLeft, Clock3, Download, FileJson, ShieldAlert, XCircle, Trash2, Loader2,
} from "lucide-react";
import { useApiKey } from "@/contexts/ApiKeyContext";
import { useToast } from "@/components/ui/toast";
import { SpectrumChart } from "../components/SpectrumChart";
import type { CleanupReport, ForensicsReport, ForensicsSignal, TaskRO } from "@airtone/shared";

const STATUS_STYLES: Record<string, { fg: string; bg: string; border: string }> = {
  completed:  { fg: "var(--success)", bg: "rgba(16,185,129,.1)",  border: "var(--success)" },
  processing: { fg: "var(--accent)",  bg: "var(--accent-weak)",    border: "var(--accent)" },
  pending:    { fg: "var(--fg-muted)", bg: "var(--bg-tertiary)",    border: "var(--border-primary)" },
  queued:     { fg: "var(--info)",    bg: "rgba(59,130,246,.1)",   border: "var(--info)" },
  failed:     { fg: "var(--error)",   bg: "rgba(239,68,68,.1)",    border: "var(--error)" },
};

export function ForensicsDetailPage(): React.ReactElement {
  const { t } = useTranslation(["forensics", "common"]);
  const { taskId } = useParams<{ taskId: string }>();
  const { fetchWithAuth } = useApiKey();
  const nav = useNavigate();
  const toast = useToast();
  const [task, setTask] = useState<TaskRO | null>(null);
  const [tick, setTick] = useState(0);
  const [pendingDelete, setPendingDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (!taskId) return;
    fetchWithAuth(`/api/tasks/${taskId}`)
      .then(r => r.ok ? r.json() : null)
      .then(d => { if (d) setTask(d); })
      .catch(() => {});
  }, [taskId, fetchWithAuth, tick]);

  useEffect(() => {
    if (task && (task.status === "completed" || task.status === "failed" || task.status === "cancelled")) return;
    const timer = setInterval(() => setTick(v => v + 1), 2500);
    return () => clearInterval(timer);
  }, [task?.status]);

  const isCleanup = task?.module === "cleanup";
  const backRoute = isCleanup ? "/forensics/tasks?tab=cleanup" : "/forensics/tasks";
  const isActive = task?.status === "pending" || task?.status === "queued" || task?.status === "processing";

  const confirmDelete = async (): Promise<void> => {
    if (!taskId) return;
    setDeleting(true);
    try {
      const res = await fetchWithAuth(`/api/tasks/${taskId}`, { method: "DELETE" });
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        throw new Error(body?.message ?? t("forensics:list.delete.action"));
      }
      toast.success({ title: t("forensics:list.delete.deleted") });
      nav(backRoute);
    } catch (e) {
      toast.error({ title: e instanceof Error ? e.message : t("forensics:list.delete.action") });
      setDeleting(false);
    }
  };
  const detectionReport = useMemo<ForensicsReport | null>(() => {
    const raw = task?.reports?.forensics;
    return raw && typeof raw === "object" ? raw as ForensicsReport : null;
  }, [task?.reports]);
  const cleanupReport = useMemo<CleanupReport | null>(() => {
    const raw = task?.reports?.cleanup;
    return raw && typeof raw === "object" ? raw as CleanupReport : null;
  }, [task?.reports]);

  const status = task?.status ?? "pending";
  const s = STATUS_STYLES[status] ?? STATUS_STYLES.pending!;

  return (
    <div className="mx-auto max-w-6xl px-6 py-8 space-y-6">
      <div className="flex items-center justify-between">
        <Link to={backRoute} className="btn-ghost">
          <ArrowLeft size={14} /> {t("forensics:list.title_zh")}
        </Link>
        <div className="flex items-center gap-2">
          {task && !isActive ? (
            <button className="btn-ghost" style={{ color: "var(--error)" }} onClick={() => setPendingDelete(true)}>
              <Trash2 size={14} /> {t("forensics:list.delete.action")}
            </button>
          ) : null}
          <span className="chip" style={{ color: s.fg, borderColor: s.border, backgroundColor: s.bg }}>{status}</span>
          <span className="font-mono text-[10px] uppercase tracking-widest" style={{ color: "var(--fg-muted)" }}>{task?.duration_fmt ?? "—"}</span>
        </div>
      </div>

      <header className="flex flex-col gap-1">
        <span className="font-mono text-[10px] uppercase tracking-[0.22em]" style={{ color: "var(--fg-muted)" }}>
          {isCleanup ? t("forensics:cleanup.title_en") : t("forensics:create.title_en")}
        </span>
        <h1 className="text-2xl font-light tracking-tight" style={{ color: "var(--fg-primary)" }}>{task?.title ?? "—"}</h1>
      </header>

      {status !== "completed" && (
        <section className="panel p-6">
          <div className="flex items-center gap-3">
            {status === "failed" ? <XCircle style={{ color: "var(--error)" }} /> : <Clock3 style={{ color: "var(--accent)" }} />}
            <div className="flex-1">
              <div className="text-sm" style={{ color: "var(--fg-primary)" }}>
                {status === "failed" ? (task?.error_message ?? "failed") : t("forensics:report.processing")}
              </div>
              <div className="mt-1 font-mono text-[10px] uppercase tracking-widest" style={{ color: "var(--fg-muted)" }}>{task?.current_step ?? "queued"}</div>
            </div>
            <span className="font-mono text-sm" style={{ color: "var(--fg-secondary)" }}>{(task?.progress ?? 0).toFixed(0)}%</span>
          </div>
          <div className="mt-4 h-1.5 rounded-full overflow-hidden" style={{ backgroundColor: "var(--bg-tertiary)" }}>
            <motion.div className="h-full" style={{ backgroundColor: "var(--accent)" }} animate={{ width: `${task?.progress ?? 0}%` }} />
          </div>
        </section>
      )}

      {status === "completed" && detectionReport && <DetectionView report={detectionReport} outputs={task?.outputs ?? {}} />}
      {status === "completed" && cleanupReport && <CleanupView report={cleanupReport} outputs={task?.outputs ?? {}} />}
      {status === "completed" && !detectionReport && !cleanupReport && (
        <section className="panel p-8 text-center text-sm" style={{ color: "var(--fg-muted)" }}>{t("forensics:report.no_report")}</section>
      )}

      {pendingDelete ? (
        <div
          className="fixed inset-0 z-[90] flex items-center justify-center bg-black/60 p-4"
          onClick={() => (deleting ? undefined : setPendingDelete(false))}
        >
          <div className="panel w-full max-w-sm p-6" onClick={e => e.stopPropagation()}>
            <div className="text-lg" style={{ color: "var(--fg-primary)" }}>{t("forensics:list.delete.title")}</div>
            <p className="mt-2 text-sm" style={{ color: "var(--fg-secondary)" }}>
              {t("forensics:list.delete.confirm", { title: task?.title ?? "" })}
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button className="btn-ghost" disabled={deleting} onClick={() => setPendingDelete(false)}>{t("forensics:list.delete.cancel")}</button>
              <button
                className="btn-primary"
                disabled={deleting}
                style={{ backgroundColor: "rgba(239,68,68,0.9)", borderColor: "rgba(239,68,68,0.9)" }}
                onClick={() => void confirmDelete()}
              >
                {deleting ? <Loader2 size={14} className="animate-spin" /> : <Trash2 size={14} />} {t("forensics:list.delete.confirm_btn")}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function DetectionView({ report, outputs }: { report: ForensicsReport; outputs: Record<string, string> }): React.ReactElement {
  const { t } = useTranslation(["forensics", "common"]);
  const [open, setOpen] = useState<string | null>(null);

  const leanLabel = report.lean === "ai_leaning"
    ? t("forensics:report.lean_ai")
    : report.lean === "human_leaning" ? t("forensics:report.lean_human") : t("forensics:report.lean_inconclusive");
  const color = report.lean === "ai_leaning" ? "var(--error)" : report.lean === "human_leaning" ? "var(--success)" : "var(--accent)";
  const confidenceLabel = t(`forensics:report.confidence_${report.confidence}`);

  const signals = report.signals.filter(s => s.id !== "container_meta");
  const containerSignal = report.signals.find(s => s.id === "container_meta");

  return (
    <>
      <section className="panel p-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <div className="label-mono">{t("forensics:report.suspicion")}</div>
            <div className="mt-1 flex items-baseline gap-3">
              <span className="text-5xl font-light tracking-tight" style={{ color }}>{(report.suspicion * 100).toFixed(1)}%</span>
              <span className="chip" style={{ color, borderColor: color, backgroundColor: "transparent" }}>{leanLabel}</span>
            </div>
          </div>
          <div className="text-right">
            <div className="label-mono">{t("forensics:report.confidence")}</div>
            <div className="mt-1 font-mono text-sm" style={{ color: "var(--fg-primary)" }}>{confidenceLabel}</div>
          </div>
        </div>
        <div className="mt-5 h-2 w-full overflow-hidden rounded-full" style={{ backgroundColor: "var(--bg-tertiary)" }}>
          <motion.div className="h-full rounded-full" style={{ backgroundColor: color }} initial={{ width: 0 }} animate={{ width: `${report.suspicion * 100}%` }} />
        </div>
      </section>

      <section className="panel">
        <div className="flex items-center justify-between border-b px-5 py-3" style={{ borderColor: "var(--border-primary)" }}>
          <div className="font-mono text-[10px] uppercase tracking-[0.2em]" style={{ color: "var(--fg-muted)" }}>{t("forensics:report.signals")}</div>
          <div className="flex items-center gap-2">
            <span className="chip">{report.sample_rate} Hz</span>
            <span className="chip">{report.num_channels} ch</span>
          </div>
        </div>
        <div className="divide-y" style={{ borderColor: "var(--border-primary)" }}>
          {signals.length === 0 && (
            <div className="px-5 py-6 text-sm" style={{ color: "var(--fg-muted)" }}>{t("forensics:report.no_signals")}</div>
          )}
          {signals.map(sig => (
            <SignalRow key={sig.id} signal={sig} open={open === sig.id} onToggle={() => setOpen(open === sig.id ? null : sig.id)} />
          ))}
        </div>
      </section>

      {report.spectrum_preview.length > 0 && (
        <section className="panel p-5">
          <div className="label-mono mb-3">{t("forensics:report.spectrum")}</div>
          <SpectrumChart values={report.spectrum_preview} />
          <div className="mt-2 flex justify-between font-mono text-[10px] uppercase tracking-widest" style={{ color: "var(--fg-muted)" }}>
            <span>30 Hz</span>
            <span>{Math.round(report.sample_rate / 2000)} kHz</span>
          </div>
        </section>
      )}

      <section className="grid gap-4 md:grid-cols-2">
        <div className="panel p-5">
          <div className="label-mono mb-3">{t("forensics:report.provenance")}</div>
          <dl className="space-y-2 text-sm">
            <Row label="C2PA" value={report.provenance.c2pa ? t("forensics:report.detected") : t("forensics:report.absent")} />
            <Row label="SynthID" value={report.provenance.synthid === "detected" ? t("forensics:report.detected") : t("forensics:report.unknown")} />
            <Row label={t("forensics:report.encoder")} value={report.provenance.encoder ?? "—"} />
            <Row label={t("forensics:report.format")} value={report.provenance.format_name ?? "—"} />
          </dl>
          {containerSignal && (
            <p className="mt-3 text-xs leading-relaxed" style={{ color: "var(--fg-muted)" }}>{containerSignal.detail}</p>
          )}
        </div>

        <div className="panel p-5">
          <div className="flex items-center gap-2">
            <ShieldAlert size={14} style={{ color: "var(--accent)" }} />
            <div className="label-mono">{t("forensics:report.limitations")}</div>
          </div>
          <ul className="mt-3 space-y-2 text-xs leading-relaxed" style={{ color: "var(--fg-secondary)" }}>
            {report.limitations.map((l, i) => (
              <li key={i} className="flex gap-2">
                <span style={{ color: "var(--accent)" }}>·</span>
                <span>{l}</span>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {outputs.report_json && (
        <div className="flex justify-end">
          <a className="btn-ghost" href={outputs.report_json} download>
            <FileJson size={14} /> {t("forensics:report.download_report")}
          </a>
        </div>
      )}
    </>
  );
}

function SignalRow({ signal, open, onToggle }: { signal: ForensicsSignal; open: boolean; onToggle: () => void }): React.ReactElement {
  const { t } = useTranslation(["forensics", "common"]);
  const color = signal.score >= 0.66 ? "var(--error)" : signal.score >= 0.42 ? "var(--accent)" : "var(--success)";
  return (
    <div>
      <button onClick={onToggle} className="flex w-full items-center gap-4 px-5 py-3 text-left hover:bg-[var(--bg-hover)]">
        <span className="w-52 shrink-0 text-sm" style={{ color: "var(--fg-primary)" }}>{t(`forensics:feature.${signal.id}`)}</span>
        <div className="flex-1 h-1.5 rounded-full overflow-hidden" style={{ backgroundColor: "var(--bg-tertiary)" }}>
          <div className="h-full rounded-full" style={{ width: `${signal.score * 100}%`, backgroundColor: color }} />
        </div>
        <span className="w-12 shrink-0 text-right font-mono text-xs" style={{ color }}>{(signal.score * 100).toFixed(0)}</span>
        <span className="w-16 shrink-0 text-right font-mono text-[10px] uppercase tracking-widest" style={{ color: "var(--fg-muted)" }}>
          {t("forensics:report.weight")} {signal.weight.toFixed(2)}
        </span>
      </button>
      {open && (
        <div className="border-t px-5 py-3" style={{ borderColor: "var(--border-primary)", backgroundColor: "var(--bg-secondary)" }}>
          <p className="text-xs leading-relaxed" style={{ color: "var(--fg-secondary)" }}>{signal.detail}</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {Object.entries(signal.metrics).map(([k, v]) => (
              <span key={k} className="chip font-mono text-[10px]">{k}: {String(v)}</span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function CleanupView({ report, outputs }: { report: CleanupReport; outputs: Record<string, string> }): React.ReactElement {
  const { t } = useTranslation(["forensics", "common"]);
  return (
    <>
      {(report.no_watermark_detected || report.regions.length === 0) && (
        <section className="panel p-5" style={{ borderColor: "var(--accent)", backgroundColor: "var(--accent-weak)" }}>
          <div className="flex items-start gap-3">
            <ShieldAlert size={18} className="mt-0.5 shrink-0" style={{ color: "var(--accent)" }} />
            <div className="min-w-0 flex-1">
              <div className="text-sm font-medium" style={{ color: "var(--fg-primary)" }}>{t("forensics:report.no_watermark_title")}</div>
              <p className="mt-1 text-xs leading-relaxed" style={{ color: "var(--fg-secondary)" }}>{t("forensics:report.no_watermark_desc")}</p>
            </div>
            <Link to="/forensics/cleanup" className="btn-ghost shrink-0">{t("forensics:report.go_manual")}</Link>
          </div>
        </section>
      )}

      <section className="grid gap-4 md:grid-cols-3">
        <div className="panel p-5">
          <div className="label-mono">{t("forensics:report.regions_found")}</div>
          <div className="mt-2 text-3xl font-light" style={{ color: "var(--accent)" }}>{report.regions.length}</div>
        </div>
        <div className="panel p-5">
          <div className="label-mono">{t("forensics:report.residual")}</div>
          <div className="mt-2 text-3xl font-light" style={{ color: "var(--accent)" }}>{report.residual_db !== null ? `${report.residual_db} dB` : "—"}</div>
        </div>
        <div className="panel p-5">
          <div className="label-mono">METHOD</div>
          <div className="mt-2 text-sm" style={{ color: "var(--fg-primary)" }}>{report.method}</div>
          <div className="mt-1 font-mono text-[10px] uppercase tracking-widest" style={{ color: "var(--fg-muted)" }}>{report.sample_rate} Hz · {report.num_channels} ch</div>
        </div>
      </section>

      {report.regions.length > 0 && (
        <section className="panel">
          <div className="grid grid-cols-12 gap-3 border-b px-5 py-3 font-mono text-[10px] uppercase tracking-[0.2em]" style={{ borderColor: "var(--border-primary)", color: "var(--fg-muted)" }}>
            <div className="col-span-6">TIME RANGE</div>
            <div className="col-span-4">BAND</div>
            <div className="col-span-2 text-right">ATTENUATION</div>
          </div>
          <div className="divide-y" style={{ borderColor: "var(--border-primary)" }}>
            {report.regions.map((r, i) => (
              <div key={i} className="grid grid-cols-12 gap-3 px-5 py-3 items-center">
                <div className="col-span-6 font-mono text-xs" style={{ color: "var(--fg-primary)" }}>{r.start_sec.toFixed(2)}s → {r.end_sec.toFixed(2)}s</div>
                <div className="col-span-4 font-mono text-xs" style={{ color: "var(--fg-secondary)" }}>{r.low_hz}–{r.high_hz} Hz</div>
                <div className="col-span-2 text-right font-mono text-xs" style={{ color: r.attenuation_db >= 6 ? "var(--success)" : "var(--accent)" }}>{r.attenuation_db} dB</div>
              </div>
            ))}
          </div>
        </section>
      )}

      {report.notes.length > 0 && (
        <section className="panel p-5">
          <div className="label-mono mb-3">{t("forensics:report.notes")}</div>
          <ul className="space-y-2 text-xs leading-relaxed" style={{ color: "var(--fg-secondary)" }}>
            {report.notes.map((n, i) => (
              <li key={i} className="flex gap-2"><span style={{ color: "var(--accent)" }}>·</span><span>{n}</span></li>
            ))}
          </ul>
        </section>
      )}

      <div className="flex justify-end gap-2">
        {outputs.report_json && (
          <a className="btn-ghost" href={outputs.report_json} download><FileJson size={14} /> {t("forensics:report.download_report")}</a>
        )}
        {outputs.cleaned_wav && report.regions.length > 0 && (
          <a className="btn-primary" href={outputs.cleaned_wav} download><Download size={14} /> {t("forensics:report.download_wav")}</a>
        )}
      </div>
    </>
  );
}

function Row({ label, value }: { label: string; value: string }): React.ReactElement {
  return (
    <div className="flex items-center justify-between gap-3">
      <dt style={{ color: "var(--fg-muted)" }}>{label}</dt>
      <dd className="font-mono text-xs" style={{ color: "var(--fg-primary)" }}>{value}</dd>
    </div>
  );
}
