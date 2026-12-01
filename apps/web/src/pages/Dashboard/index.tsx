import React, { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { motion } from "framer-motion";
import { AudioLines, Sparkles, CheckCircle2, Clock3, XCircle, TrendingUp, Music2, Activity, ArrowRight, Coins, Globe, BarChart3, AlertCircle, Loader2, RefreshCw } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { LucideIcon } from "lucide-react";
import { useApiKey } from "@/contexts/ApiKeyContext";
import { useSettings } from "@/contexts/SettingsContext";
import { useDistribution } from "@/contexts/DistributionContext";
import { statusLabel } from "@/pages/Distribution/Releases/index.js";
import { fmtDate } from "@/lib/utils";
import type { DistributionDashboardSummaryDto, TaskRO } from "@airtone/shared";

interface DashboardRO {
  total: number;
  processing: number;
  completed_24h: number;
  failed: number;
  avg_mastering_ms: number;
  avg_aerotone_ms: number;
  recent: TaskRO[];
}

const DEFAULT_DASH: DashboardRO = {
  total: 0, processing: 0, completed_24h: 0, failed: 0, avg_mastering_ms: 0, avg_aerotone_ms: 0, recent: [],
};

const STATUS_STYLES: Record<string, { fg: string; bg: string; border: string }> = {
  completed:  { fg: "var(--success)", bg: "rgba(16,185,129,.1)",  border: "var(--success)" },
  processing: { fg: "var(--accent)",  bg: "var(--accent-weak)",    border: "var(--accent)" },
  pending:    { fg: "var(--fg-muted)",bg: "var(--bg-tertiary)",    border: "var(--border-primary)" },
  queued:     { fg: "var(--info)",    bg: "rgba(59,130,246,.1)",   border: "var(--info)" },
  failed:     { fg: "var(--error)",   bg: "rgba(239,68,68,.1)",    border: "var(--error)" },
  cancelled:  { fg: "var(--fg-muted)",bg: "var(--bg-tertiary)",    border: "var(--border-primary)" },
};

export function DashboardPage(): React.ReactElement {
  const { t } = useTranslation(["dashboard", "distribution", "common", "tasks"]);
  const { fetchWithAuth } = useApiKey();
  const { settings } = useSettings();
  const { api: distApi, account, status: distStatus } = useDistribution();
  const [data, setData] = useState<DashboardRO>(DEFAULT_DASH);
  const [selftest, setSelftest] = useState<any>(null);
  const [dist, setDist] = useState<DistributionDashboardSummaryDto | null>(null);
  const [distErr, setDistErr] = useState<string | null>(null);
  const [distLoading, setDistLoading] = useState(false);

  useEffect(() => {
    fetchWithAuth("/api/tasks/dashboard").then(r => r.ok ? r.json() : DEFAULT_DASH).then(setData);
    fetchWithAuth("/api/diagnostics/selftest?skip_queue=1").then(r => r.ok ? r.json() : null).then(setSelftest);
  }, [fetchWithAuth]);

  const loadDist = useCallback(async (): Promise<void> => {
    if (!account?.connected) { setDist(null); setDistErr(null); return; }
    setDistLoading(true);
    setDistErr(null);
    try {
      setDist(await distApi.dashboardSummary());
    } catch (e) {
      setDist(null);
      setDistErr(e instanceof Error ? e.message : String(e));
    } finally {
      setDistLoading(false);
    }
  }, [distApi, account?.connected]);

  useEffect(() => { void loadDist(); }, [loadDist]);

  return (
    <div className="mx-auto max-w-7xl px-6 py-8 space-y-6">
      {/* ============ HERO ============ */}
      <section className="panel relative overflow-hidden p-8">
        <div className="pointer-events-none absolute inset-0" style={{
          background: "radial-gradient(600px 280px at 90% -20%, var(--accent-weak), transparent 60%)"
        }} />
        <div className="relative grid grid-cols-1 gap-6 lg:grid-cols-3 items-center">
          <div className="lg:col-span-2 min-w-0">
            <div className="flex flex-wrap items-center gap-2 mb-3">
              <span className="chip chip-accent">{t("dashboard:hero.chip_brand")}</span>
              <span className="chip">{t("dashboard:hero.chip_melosian")}</span>
              <span className="chip">{t("dashboard:hero.chip_standalone")}</span>
            </div>
            <h1 className="text-3xl font-light tracking-tight" style={{ color: "var(--fg-primary)" }} dangerouslySetInnerHTML={{ __html: t("dashboard:hero.greeting") }} />
            <p className="mt-2 max-w-2xl text-base leading-relaxed" style={{ color: "var(--fg-secondary)" }} dangerouslySetInnerHTML={{ __html: t("dashboard:hero.desc_line1") }} />
            <p className="mt-2 max-w-2xl text-base leading-relaxed" style={{ color: "var(--fg-secondary)" }}>
              {t("dashboard:hero.desc_line2")}
            </p>
            <div className="mt-5 flex flex-wrap items-center gap-3">
              <Link to="/mastering/create" className="btn-primary min-w-[200px]">
                <Sparkles size={16} /> <span className="font-mono text-[10px] uppercase tracking-widest mr-1 opacity-80">NEW</span> {t("dashboard:hero.btn_mastering")}
              </Link>
              <Link to="/aerotone/create" className="btn-ghost min-w-[200px]">
                <AudioLines size={16} /> {t("dashboard:hero.btn_aerotone")}
              </Link>
              <div className="ml-2 flex items-center gap-2 font-mono text-[10px] uppercase tracking-widest" style={{color: "var(--fg-muted)"}}>
                {selftest?.ok ? <CheckCircle2 size={14} style={{color: "var(--success)"}} /> : <Clock3 size={14} />}
                {t("common:label_en.self_test")} {selftest?.ok ? t("dashboard:hero.selftest_pass") : selftest ? t("dashboard:hero.selftest_skip") : t("dashboard:hero.selftest_loading")}
              </div>
            </div>
          </div>
          <div className="lg:col-span-1">
            <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="panel-elevated p-5" style={{ boxShadow: "var(--glow)" }}>
              <div className="flex items-center justify-between">
                <span className="label-mono">{t("common:label_en.system_runtime")}</span>
                <Activity size={14} style={{ color: "var(--accent)" }} />
              </div>
              <div className="mt-4 space-y-3">
                <Row label={t("dashboard:runtime.row_dsp_engine")} value={settings?.dsp_engine.toUpperCase() ?? "FFmpeg"} sub={settings?.app_version ? `v${settings.app_version}` : ""} />
                <Row label={t("dashboard:runtime.row_concurrency")} value={String(settings?.ffmpeg_concurrency ?? 2)} sub={t("dashboard:runtime.row_concurrency_sub")} />
                <Row label={t("dashboard:runtime.row_preset")} value={settings?.default_mastering_preset ?? "default"} />
                <Row label={t("dashboard:runtime.row_ir")} value={settings?.default_ir_id ? `#${settings.default_ir_id}` : "—"} sub={t("dashboard:runtime.row_ir_sub")} />
              </div>
            </motion.div>
          </div>
        </div>
      </section>

      {/* ============ 3 KPI ============ */}
      <section className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <Kpi accent title_en={t("dashboard:kpi.total.title_en")} title_zh={t("dashboard:kpi.total.title_zh")} value={data.total} icon={Music2} trend={t("dashboard:kpi.total.trend")} color="var(--accent)" />
        <Kpi title_en={t("dashboard:kpi.processing.title_en")} title_zh={t("dashboard:kpi.processing.title_zh")} value={data.processing} icon={TrendingUp} trend={t("dashboard:kpi.processing.trend")} color="var(--info)" />
        <Kpi title_en={t("dashboard:kpi.success_24h.title_en")} title_zh={t("dashboard:kpi.success_24h.title_zh")} value={data.completed_24h} icon={CheckCircle2} trend={data.failed > 0 ? t("dashboard:kpi.success_24h.trend_fail", { count: data.failed }) : t("dashboard:kpi.success_24h.trend_ok")} color={data.failed > 0 ? "var(--error)" : "var(--success)"} />
      </section>

      {/* ============ 发行摘要（对齐 Workplace 创作者仪表盘） ============ */}
      {distStatus?.enabled && !account?.connected ? (
        <section className="panel flex flex-wrap items-center justify-between gap-4 p-6">
          <div>
            <div className="label-mono">{t("distribution:dashboard.connect_title")}</div>
            <p className="mt-1 text-sm" style={{ color: "var(--fg-secondary)" }}>{t("distribution:dashboard.connect_desc")}</p>
          </div>
          <Link to="/distribution/account" className="btn-primary">
            {t("distribution:dashboard.connect_cta")} <ArrowRight size={14} />
          </Link>
        </section>
      ) : null}

      {distErr ? (
        <section className="panel p-6">
          <div className="label-mono">{t("distribution:dashboard.title_en")}</div>
          <div className="mt-2 flex flex-wrap items-center gap-3 text-sm" style={{ color: "var(--fg-secondary)" }}>
            <AlertCircle size={15} style={{ color: "#ef4444" }} />
            <span>{t("distribution:dashboard.load_failed")}</span>
            <span className="text-xs" style={{ color: "var(--fg-muted)" }}>{distErr}</span>
            <button className="btn-ghost !px-2 !py-1 text-xs" disabled={distLoading} onClick={() => void loadDist()}>
              {distLoading ? <Loader2 size={13} className="animate-spin" /> : <RefreshCw size={13} />} {t("distribution:dashboard.retry")}
            </button>
          </div>
        </section>
      ) : null}

      {dist ? (
        <section className="panel">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b px-5 py-4" style={{ borderColor: "var(--border-primary)" }}>
            <div>
              <div className="label-mono">{t("distribution:dashboard.title_en")}</div>
              <div className="mt-0.5 text-sm" style={{ color: "var(--fg-secondary)" }}>{t("distribution:dashboard.subtitle")}</div>
            </div>
            <div className="flex items-center gap-2">
              <button className="btn-ghost !px-2 !py-1 text-xs" disabled={distLoading} onClick={() => void loadDist()}>
                {distLoading ? <Loader2 size={13} className="animate-spin" /> : <RefreshCw size={13} />} {t("distribution:dashboard.refresh")}
              </button>
              <Link to="/distribution/releases" className="btn-ghost">
                {t("common:btn.view_all")} <ArrowRight size={14} />
              </Link>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4 p-5 lg:grid-cols-4">
            <DistMetric icon={Coins} label={t("distribution:dashboard.quota")} value={dist.release_quota.toLocaleString()} color="var(--accent)" />
            <DistMetric icon={Globe} label={t("distribution:dashboard.active")} value={dist.active_releases.toLocaleString()} color="var(--info)" />
            <DistMetric icon={CheckCircle2} label={t("distribution:dashboard.published")} value={dist.published_releases.toLocaleString()} color="var(--success)" />
            <DistMetric icon={BarChart3} label={t("distribution:dashboard.sales")} value={dist.total_sales.toLocaleString()} color="var(--warning)" />
          </div>

          {dist.recent_releases.length > 0 ? (
            <div className="border-t" style={{ borderColor: "var(--border-primary)" }}>
              <div className="px-5 pt-4 font-mono text-[10px] uppercase tracking-widest" style={{ color: "var(--fg-muted)" }}>
                {t("distribution:dashboard.recent")}
              </div>
              <ul className="divide-y" style={{ borderColor: "var(--border-primary)" }}>
                {dist.recent_releases.slice(0, 6).map(r => (
                  <li key={r.id} className="flex items-center gap-3 px-5 py-3">
                    <span className="w-14 shrink-0 font-mono text-[10px] tracking-widest" style={{ color: "var(--fg-muted)" }}>#{r.id}</span>
                    <Link to={`/distribution/releases/${r.id}`} className="min-w-0 flex-1 truncate text-sm hover:underline" style={{ color: "var(--fg-primary)" }}>
                      {r.title || "—"}
                    </Link>
                    <span className="chip shrink-0">{statusLabel(t as any, r.status)}</span>
                    <span className="hidden shrink-0 font-mono text-[10px] tracking-widest sm:inline" style={{ color: "var(--fg-muted)" }}>
                      {r.created_at ? fmtDate(r.created_at) : "—"}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </section>
      ) : null}

      {/* ============ Recent 10 ============ */}
      <section className="panel">
        <div className="flex items-center justify-between border-b px-5 py-4" style={{ borderColor: "var(--border-primary)" }}>
          <div>
            <div className="label-mono">{t("dashboard:recent.title_en")}</div>
            <div className="text-sm mt-0.5" style={{ color: "var(--fg-secondary)" }}>{t("dashboard:recent.subtitle")}</div>
          </div>
          <Link to="/mastering/tasks" className="btn-ghost">
            {t("common:btn.view_all")} <ArrowRight size={14} />
          </Link>
        </div>
        <div className="divide-y" style={{ borderColor: "var(--border-primary)" }}>
          {data.recent.length === 0 && (
            <div className="flex flex-col items-center justify-center gap-2 py-16 text-center" style={{ color: "var(--fg-muted)" }}>
              <Sparkles size={36} style={{ color: "var(--accent)", opacity: 0.5 }} />
              <div className="label-mono">{t("dashboard:recent.empty_title")}</div>
              <p className="text-sm" style={{ color: "var(--fg-secondary)" }}>{t("dashboard:recent.empty_desc")}</p>
            </div>
          )}
          {data.recent.map(task => {
            const s = STATUS_STYLES[task.status] ?? STATUS_STYLES.pending!;
            return (
              <Link key={task.id} to={task.module === "aerotone" ? `/tasks/${task.id}` : `/mastering/tasks/${task.id}`}
                className="flex items-center gap-4 px-5 py-3 hover:bg-[var(--bg-hover)] transition-colors">
                <div className="flex h-8 w-8 items-center justify-center rounded-md border shrink-0"
                  style={{ borderColor: s.border, backgroundColor: s.bg, color: s.fg }}>
                  {task.status === "completed" ? <CheckCircle2 size={14} /> :
                   task.status === "failed" ? <XCircle size={14} /> :
                   task.status === "processing" ? <Clock3 size={14} className="animate-pulse" /> :
                   <Sparkles size={14} />}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-medium truncate" style={{ color: "var(--fg-primary)" }}>{task.title}</div>
                  <div className="flex items-center gap-3 mt-0.5">
                    <span className="chip">{task.module}</span>
                    <span className="font-mono text-[10px] uppercase tracking-widest" style={{ color: "var(--fg-muted)" }}>{fmtDate(task.created_at)}</span>
                    {task.duration_fmt && <span className="font-mono text-[10px] uppercase tracking-widest" style={{ color: "var(--fg-muted)" }}>{t("dashboard:recent.duration_label")} {task.duration_fmt}</span>}
                  </div>
                </div>
                <div className="w-[45%] hidden md:block">
                  {task.status === "processing" && (
                    <div className="h-1.5 w-full rounded-full overflow-hidden" style={{ backgroundColor: "var(--bg-tertiary)" }}>
                      <div className="h-full rounded-full" style={{ width: `${task.progress}%`, backgroundColor: "var(--accent)" }} />
                    </div>
                  )}
                </div>
                <span className="chip shrink-0" style={{ color: s.fg, borderColor: s.border, backgroundColor: s.bg }}>{t(`common:status.${task.status}`)}</span>
              </Link>
            );
          })}
        </div>
      </section>
    </div>
  );
}

function Row({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="flex items-center justify-between">
      <div className="label-mono">{label}</div>
      <div className="text-right">
        <div className="text-sm font-medium" style={{ color: "var(--fg-primary)" }}>{value}</div>
        {sub && <div className="font-mono text-[10px] uppercase tracking-widest" style={{ color: "var(--fg-muted)" }}>{sub}</div>}
      </div>
    </div>
  );
}

function DistMetric({ icon: Icon, label, value, color }: { icon: LucideIcon; label: string; value: string; color: string }) {
  return (
    <div className="rounded-md border p-4" style={{ borderColor: "var(--border-primary)", backgroundColor: "var(--bg-tertiary)" }}>
      <div className="flex items-center gap-2">
        <Icon size={14} style={{ color }} />
        <span className="font-mono text-[10px] uppercase tracking-widest" style={{ color: "var(--fg-muted)" }}>{label}</span>
      </div>
      <div className="mt-2 text-2xl font-light tracking-tight" style={{ color: "var(--fg-primary)" }}>{value}</div>
    </div>
  );
}

function Kpi({ title_en, title_zh, value, accent, icon: Icon, trend, color }: any) {
  return (
    <motion.div whileHover={{ y: -2 }} className={["panel p-5", accent ? "border-[var(--accent)]" : ""].join(" ")} style={accent ? { borderWidth: 1, boxShadow: "var(--glow)" } : {}}>
      <div className="flex items-center justify-between">
        <div>
          <div className="label-mono">{title_en}</div>
          <div className="text-sm mt-0.5" style={{ color: "var(--fg-secondary)" }}>{title_zh}</div>
        </div>
        <div className="flex h-9 w-9 items-center justify-center rounded-md border" style={{ borderColor: color, backgroundColor: color + "22", color }}>
          <Icon size={18} />
        </div>
      </div>
      <div className="mt-4 flex items-baseline justify-between gap-3">
        <div className="text-3xl font-light tracking-tight" style={{ color: "var(--fg-primary)" }}>{value}</div>
        <div className="font-mono text-[10px] uppercase tracking-widest" style={{ color: "var(--fg-muted)" }}>{trend}</div>
      </div>
    </motion.div>
  );
}
