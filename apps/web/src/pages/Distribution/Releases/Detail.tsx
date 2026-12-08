import React, { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate, useParams } from "react-router-dom";
import { AlertCircle, ArrowLeft, CheckCircle2, ChevronRight, Circle, ExternalLink, ImageIcon, Loader2, Pencil, RefreshCw, XCircle } from "lucide-react";
import type { DspRuleDto, GenreDto, ReleaseDetailViewDto, ReleaseProgressMoveMusicDto, ReleaseProgressTrackDto } from "@airtone/shared";
import { useDistribution, useDistributionErrorMessage } from "@/contexts/DistributionContext";
import { AcrPanel, hasAcrContent } from "../AcrPanel.js";
import { statusLabel } from "./index.js";

type Tr = (k: string, o?: any) => string;

// 仅 DRAFT / FIX_REQUIRED 可编辑（与上游一致）；PENDING_REVIEW 之后只读
const EDITABLE = new Set(["DRAFT", "FIX_REQUIRED"]);

/** 上游 MMD（Move Music Distribution）分发状态主线，顺序对齐上游 admin mmStatusSteps。 */
const MMD_STEPS = ["offline", "ready", "approval", "locked", "delivering", "distributed", "live"] as const;

export function ReleaseDetailPage(): React.ReactElement {
  const { id } = useParams<{ id: string }>();
  const releaseId = Number(id);
  const { api } = useDistribution();
  const errText = useDistributionErrorMessage();
  const { t, i18n } = useTranslation(["distribution", "common"]);
  const tr = t as unknown as Tr;
  const nav = useNavigate();

  const [view, setView] = useState<ReleaseDetailViewDto | null>(null);
  const [genres, setGenres] = useState<GenreDto[]>([]);
  const [dspRules, setDspRules] = useState<DspRuleDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  /** ACR 版权告警面板默认折叠。 */
  const [acrOpen, setAcrOpen] = useState(false);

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

  // 流派名录：code → 名称（含子流派及其父流派），用于把上游返回的 code 还原成名称
  useEffect(() => {
    void api.genres().then(g => setGenres(g.items)).catch(() => {});
    void api.dspRules().then(r => setDspRules(r.items)).catch(() => {});
  }, [api]);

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
  // 详情优先使用独立 ACR 接口（全量命中），旧服务端降级到 progress.acr。
  const acr = view.acr ?? progress.acr;

  const genreMap = new Map(genres.map(g => [g.code, g]));
  const lang = i18n.language;

  const syncByTrack = new Map<number, string | null>();
  for (const s of progress.tracks_progress) {
    if (s.track_id !== null) syncByTrack.set(s.track_id, s.sync_status);
  }

  // MMD 分发状态：存在且非本地失败态时，进度条以 MMD 为准驱动（其余情况回到本系统 5 步）。
  const mmRaw = progress.move_music?.upstream_status ?? "";
  const mmStatus = mmRaw.toLowerCase();
  const hasMm = mmStatus.length > 0;
  const mmIndex = (MMD_STEPS as readonly string[]).indexOf(mmStatus);
  const mmDriven = mmIndex >= 0 && !progress.failed;
  const mmText = hasMm ? mmLabel(tr, mmRaw) : "—";
  const barSteps: Array<{ key: string; label: string }> = mmDriven
    ? MMD_STEPS.map(s => ({ key: s, label: mmLabel(tr, s) }))
    : progress.steps.map(s => ({ key: s, label: statusLabel(tr, s) }));
  const barIndex = mmDriven ? mmIndex : progress.current_step_index;
  const showMmDetail = Boolean(
    progress.move_music?.external_id ||
    progress.move_music?.qc_feedback ||
    progress.move_music?.has_acr_alert ||
    progress.move_music?.distribute_error
  );

  // 已提交分发 / 已上架（含 MMD 分发态）时展示分销店铺卡片
  const DISTRIBUTED_STATUSES = new Set(["SUBMITTED_TO_DSP", "PUBLISHED"]);
  const showStores = DISTRIBUTED_STATUSES.has(detail.status) || mmStatus === "distributed" || mmStatus === "live";
  const stores = view.stores ?? [];
  const storeLinks = view.store_links ?? [];
  const storeNameById = new Map(dspRules.map(r => [r.store_id, r.dsp_name]));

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
        <div className="relative flex flex-wrap items-start gap-6">
          <CoverPreview url={detail.cover_url} alt={detail.title} emptyLabel={tr("detail.cover_none")} errorLabel={tr("detail.cover_failed")} />
          <div className="min-w-0 flex-1">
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

      {/* 进度：单条进度条；MMD 分发状态生效时以 MMD 为准驱动 */}
      <section className="panel">
        <div className="border-b px-6 py-4" style={{ borderColor: "var(--border-primary)" }}>
          <span className="label-mono">{tr("detail.progress")}</span>
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-3 p-6">
          {barSteps.map((step, i) => {
            const done = i < barIndex;
            const current = i === barIndex;
            return (
              <React.Fragment key={step.key}>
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
                    {step.label}
                  </span>
                </div>
                {i < barSteps.length - 1 ? <div className="h-px w-6" style={{ backgroundColor: "var(--border-primary)" }} /> : null}
              </React.Fragment>
            );
          })}
        </div>
        <div className="grid grid-cols-1 gap-x-8 gap-y-4 border-t px-6 py-5 sm:grid-cols-2 lg:grid-cols-4" style={{ borderColor: "var(--border-primary)" }}>
          <Info label={tr("detail.local_status")} value={statusLabel(tr, progress.local_status)} />
          <Info label={tr("detail.distribution_status")} value={mmText} />
          <Info label={tr("detail.qc")} value={qcLabel(tr, progress.move_music)} />
          <Info label={tr("detail.sync")} value={syncSummary(tr, progress.tracks_progress)} />
        </div>
        {showMmDetail ? (
          <div className="space-y-4 border-t px-6 py-5" style={{ borderColor: "var(--border-primary)" }}>
            {progress.move_music?.external_id ? (
              <Info label={tr("detail.external_id")} value={progress.move_music.external_id} />
            ) : null}
            {progress.move_music?.qc_feedback ? (
              <Notice text={progress.move_music.qc_feedback} label={tr("detail.qc_feedback")} tone="warn" />
            ) : null}
            {progress.move_music?.has_acr_alert && !(acr && hasAcrContent(acr)) ? (
              <Notice text={tr("detail.acr_alert_hint")} label={tr("detail.acr_alert")} tone="warn" />
            ) : null}
            {progress.move_music?.distribute_error ? (
              <Notice text={progress.move_music.distribute_error} label={tr("detail.distribute_error")} tone="error" />
            ) : null}
          </div>
        ) : null}
      </section>

      {/* 分销店铺（已提交分发 / 已上架） */}
      {showStores ? (
        <section className="panel">
          <div className="flex items-center justify-between border-b px-6 py-4" style={{ borderColor: "var(--border-primary)" }}>
            <span className="label-mono">{tr("detail.stores_heading")}</span>
            {stores.length > 0 ? (
              <span className="text-xs" style={{ color: "var(--fg-muted)" }}>{tr("detail.stores_count", { n: stores.length })}</span>
            ) : null}
          </div>
          {stores.length === 0 ? (
            <div className="p-6 text-sm" style={{ color: "var(--fg-muted)" }}>{tr("detail.stores_empty")}</div>
          ) : (
            <div className="flex flex-wrap gap-2 p-6">
              {stores.map((storeId, i) => (
                <span
                  key={`${storeId}-${i}`}
                  className="chip"
                  style={{ color: "var(--accent)", borderColor: "var(--accent)" }}
                >
                  {storeNameById.get(storeId) ?? storeId}
                </span>
              ))}
            </div>
          )}
          {storeLinks.length > 0 ? (
            <div className="border-t px-6 py-5" style={{ borderColor: "var(--border-primary)" }}>
              <span className="label-mono">{tr("detail.store_links_heading")}</span>
              <div className="mt-3 flex flex-wrap gap-x-5 gap-y-2">
                {storeLinks.map(link => (
                  <a
                    key={link.store}
                    href={link.url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-sm hover:underline"
                    style={{ color: "var(--accent)" }}
                  >
                    {link.label} <ExternalLink size={12} />
                  </a>
                ))}
              </div>
            </div>
          ) : null}
        </section>
      ) : null}

      {/* ACR 版权告警 / 声明详情（对齐 Workplace，默认折叠） */}
      {acr && hasAcrContent(acr) ? (
        <section className="panel">
          <button
            type="button"
            className="flex w-full items-center justify-between px-6 py-4 text-left"
            aria-expanded={acrOpen}
            onClick={() => setAcrOpen(o => !o)}
          >
            <span className="label-mono">{tr("acr.heading")}</span>
            <ChevronRight
              size={14}
              className={`transition-transform ${acrOpen ? "rotate-90" : ""}`}
              style={{ color: "var(--fg-muted)" }}
            />
          </button>
          {acrOpen ? (
            <div className="border-t p-6" style={{ borderColor: "var(--border-primary)" }}>
              <AcrPanel acr={acr} tr={tr} reason={view.acr_reason} />
            </div>
          ) : null}
        </section>
      ) : null}

      {/* 元数据 */}
      <section className="panel">
        <div className="border-b px-6 py-4" style={{ borderColor: "var(--border-primary)" }}>
          <span className="label-mono">{tr("detail.metadata")}</span>
        </div>
        <dl className="grid grid-cols-1 gap-x-8 gap-y-4 p-6 sm:grid-cols-3">
          <Info label={tr("detail.artist")} value={detail.primary_artist ?? "—"} />
          <Info label={tr("detail.label")} value={detail.label ?? "—"} />
          <Info label={tr("detail.genre")} value={resolveGenre(genreMap, detail.primary_genre, detail.primary_genre_display, lang)} />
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
                  <th className="px-6 py-3 text-left font-mono text-[10px] uppercase tracking-widest" style={{ color: "var(--fg-muted)" }}>{tr("detail.sync")}</th>
                  <th className="px-6 py-3 text-right font-mono text-[10px] uppercase tracking-widest" style={{ color: "var(--fg-muted)" }}>{tr("detail.duration")}</th>
                </tr>
              </thead>
              <tbody>
                {detail.tracks.map((track, i) => (
                  <tr key={track.track_id ?? i} className="border-b last:border-0" style={{ borderColor: "var(--border-primary)" }}>
                    <td className="px-6 py-3 font-mono" style={{ color: "var(--fg-muted)" }}>{track.track_no ?? i + 1}</td>
                    <td className="px-6 py-3" style={{ color: "var(--fg-primary)" }}>{track.title}</td>
                    <td className="px-6 py-3 font-mono" style={{ color: "var(--fg-secondary)" }}>{track.isrc ?? "—"}</td>
                    <td className="px-6 py-3" style={{ color: "var(--fg-secondary)" }}>{resolveGenre(genreMap, track.genre_code, track.genre_display, lang)}</td>
                    <td className="px-6 py-3"><SyncBadge status={track.track_id !== null ? syncByTrack.get(track.track_id) ?? null : null} tr={tr} /></td>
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

function genreLabel(g: GenreDto, lang: string): string {
  if (lang.startsWith("zh")) return g.name_zh ?? g.name_en ?? g.code;
  return g.name_en ?? g.name_zh ?? g.code;
}

/** 把上游返回的流派 code 还原成名称；子流派显示为「父流派 / 子流派」。 */
function resolveGenre(map: Map<string, GenreDto>, code: string | null, display: string | null, lang: string): string {
  if (code) {
    const g = map.get(code);
    if (g) {
      const self = genreLabel(g, lang);
      const parent = g.parent_code ? map.get(g.parent_code) : null;
      return parent ? `${genreLabel(parent, lang)} / ${self}` : self;
    }
  }
  return display ?? code ?? "—";
}

function CoverPreview({ url, alt, emptyLabel, errorLabel }: { url: string | null; alt: string; emptyLabel: string; errorLabel: string }): React.ReactElement {
  const [failed, setFailed] = useState(false);
  const show = Boolean(url) && !failed;
  return (
    <div className="h-40 w-40 shrink-0 overflow-hidden rounded-lg border" style={{ borderColor: "var(--border-primary)", backgroundColor: "var(--bg-tertiary)" }}>
      {show ? (
        <img src={url as string} alt={alt} className="h-full w-full object-cover" loading="lazy" onError={() => setFailed(true)} />
      ) : (
        <div className="flex h-full w-full flex-col items-center justify-center gap-1 px-3 text-center">
          <ImageIcon size={20} style={{ color: "var(--fg-disabled)" }} />
          <span className="text-[11px]" style={{ color: "var(--fg-muted)" }}>{url && failed ? errorLabel : emptyLabel}</span>
        </div>
      )}
    </div>
  );
}

function Notice({ label, text, tone }: { label: string; text: string; tone: "warn" | "error" }): React.ReactElement {
  const color = tone === "error" ? "#ef4444" : "#f59e0b";
  return (
    <div className="flex items-start gap-3 rounded-md border px-3 py-2" style={{ borderColor: color, backgroundColor: "var(--bg-tertiary)" }}>
      <AlertCircle size={14} style={{ color }} className="mt-0.5 shrink-0" />
      <div className="min-w-0">
        <div className="label-mono" style={{ color }}>{label}</div>
        <div className="mt-0.5 text-sm" style={{ color: "var(--fg-secondary)" }}>{text}</div>
      </div>
    </div>
  );
}

function SyncBadge({ status, tr }: { status: string | null; tr: Tr }): React.ReactElement {
  if (!status) return <span style={{ color: "var(--fg-muted)" }}>—</span>;
  const key = status.toLowerCase();
  const color = key === "synced" ? "var(--success)" : key === "failed" ? "#ef4444" : key === "mapped" ? "var(--accent)" : "var(--fg-muted)";
  return <span className="chip" style={{ color, borderColor: color }}>{syncLabel(tr, key)}</span>;
}

function syncLabel(tr: Tr, status: string | null): string {
  switch ((status ?? "").toLowerCase()) {
    case "pending": return tr("detail.sync_status.pending");
    case "synced": return tr("detail.sync_status.synced");
    case "failed": return tr("detail.sync_status.failed");
    case "mapped": return tr("detail.sync_status.mapped");
    case "unbound": return tr("detail.sync_status.unbound");
    default: return status ?? "—";
  }
}

/** MMD 分发状态码 → 本地化标签（对齐上游 releases.mm_* / admin mm 标签）。未知码原样返回。 */
function mmLabel(tr: Tr, status: string | null | undefined): string {
  if (!status) return "—";
  const key = status.toLowerCase().replace(/-/g, "_");
  const i18nKey = `detail.mm_status.${key}`;
  const v = tr(i18nKey);
  return v === i18nKey ? status : v;
}

function qcLabel(tr: Tr, mm: ReleaseProgressMoveMusicDto | null): string {
  if (!mm || mm.qc_passed === null) return tr("detail.qc_pending");
  return mm.qc_passed ? tr("detail.qc_passed") : tr("detail.qc_failed");
}

function syncSummary(tr: Tr, list: ReleaseProgressTrackDto[]): string {
  if (list.length === 0) return "—";
  const counts = new Map<string, number>();
  for (const t of list) {
    const key = (t.sync_status ?? "pending").toLowerCase();
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return [...counts.entries()].map(([k, v]) => `${syncLabel(tr, k)} ${v}`).join(" · ");
}
