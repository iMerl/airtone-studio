import React from "react";
import { useTranslation } from "react-i18next";
import { useSettings } from "@/contexts/SettingsContext";
import { useTheme } from "@/contexts/ThemeContext";
import { useApiKey } from "@/contexts/ApiKeyContext";
import { useToast } from "@/components/ui/toast";
import { FACTORY_SETTINGS, MASTERING_PRESET_LIST, LYRICS_MODEL, LYRICS_OUTPUT_FORMAT, type LyricsModel, type LyricsModelStatusRO, type AppVersionDto, type UpdateCheckDto } from "@airtone/shared";
import { SliderWithNumber } from "@/components/common/SliderWithNumber";
import { useEula } from "@/hooks/useEula";
import { EulaModal } from "@/components/common/EulaModal";
import { UpdateDialog } from "@/components/common/UpdateChecker";
import { fetchAppVersion, fetchUpdateCheck } from "@/lib/update";
import { isPlaceholderMachineId, useLicense } from "@/contexts/LicenseContext";
import { useNavigate } from "react-router-dom";
import { ACTIVATION_ROUTE, LICENSE_STATUS_LABEL_EN, LICENSE_STATUS_LABEL_ZH } from "@/constants/license";
import { Copy, KeyRound, RefreshCw, Clock, Gauge, Mic2, Sparkles, FileText, CheckCircle2, Download, XCircle, Trash2, Gift } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { cn, fmtBytes, fmtSpeed, fmtDuration } from "@/lib/utils";

type TabKey = "dirs" | "engine" | "models" | "ui" | "notify" | "data" | "about";

const MODEL_ORDER: readonly LyricsModel[] = ["tiny", "base", "small", "medium", "large-v3"] as const;
const MODEL_META: Record<LyricsModel, { speedStars: 1 | 2 | 3 | 4 | 5; qualityStars: 1 | 2 | 3 | 4 | 5; icon: LucideIcon }> = {
  "tiny":     { speedStars: 5, qualityStars: 1, icon: Clock },
  "base":     { speedStars: 4, qualityStars: 2, icon: Gauge },
  "small":    { speedStars: 3, qualityStars: 3, icon: Mic2 },
  "medium":   { speedStars: 2, qualityStars: 4, icon: FileText },
  "large-v3": { speedStars: 1, qualityStars: 5, icon: Sparkles },
};

export function SettingsPage(): React.ReactElement {
  const { t } = useTranslation(["settings", "common", "lyrics"]);
  const [tab, setTab] = React.useState<TabKey>("dirs");
  const { settings, loading, patch, reset } = useSettings();
  const { theme, accent, setTheme, setAccent, scale, setScale } = useTheme();
  const { apiKey, setApiKey, fetchWithAuth } = useApiKey();
  const toast = useToast();
  const { version, acceptance, accepted, revoke, reset: resetEula } = useEula();
  const [showEula, setShowEula] = React.useState(false);
  const { info: license, benefits, revoke: revokeLicense, refresh: refreshLicense } = useLicense();
  const nav = useNavigate();
  const [showFactoryDefaults, setShowFactoryDefaults] = React.useState(false);
  const [appInfo, setAppInfo] = React.useState<AppVersionDto | null>(null);
  const [updateInfo, setUpdateInfo] = React.useState<UpdateCheckDto | null>(null);
  const [updateBusy, setUpdateBusy] = React.useState(false);

  React.useEffect(() => {
    void fetchAppVersion(fetchWithAuth).then(setAppInfo);
  }, [fetchWithAuth]);

  const checkUpdate = async () => {
    if (updateBusy) return;
    setUpdateBusy(true);
    const result = await fetchUpdateCheck(fetchWithAuth);
    setUpdateBusy(false);
    if (!result) {
      toast.warn({ title: t("settings:group.about.update.error") });
      return;
    }
    if (!result.has_update) {
      toast.info({ title: t("settings:group.about.update.latest", { version: result.current }) });
      return;
    }
    setUpdateInfo(result);
  };

  const [models, setModels] = React.useState<LyricsModelStatusRO[]>([]);
  const [downloadMirror, setDownloadMirror] = React.useState<Record<LyricsModel, boolean>>({
    tiny: false, base: false, small: true, medium: true, "large-v3": true,
  });
  const modelsRefreshRef = React.useRef<number>(0);

  const refreshModels = React.useCallback(async () => {
    try {
      const r = await fetchWithAuth("/api/lyrics/models/status", { method: "GET" });
      if (r.ok) setModels(await r.json() as LyricsModelStatusRO[]);
    } catch { /* ignore */ }
  }, [fetchWithAuth]);

  React.useEffect(() => {
    void refreshModels();
    const tick = window.setInterval(() => {
      modelsRefreshRef.current++;
      void refreshModels();
    }, 1500);
    return () => window.clearInterval(tick);
  }, [refreshModels]);

  const triggerDownload = async (model: LyricsModel) => {
    try {
      const r = await fetchWithAuth(`/api/lyrics/models/${model}/download`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mirror: downloadMirror[model] ?? false }),
      });
      if (!r.ok) throw new Error(r.statusText);
      toast.success({ title: t("lyrics:toast.download_started") });
    } catch (e: any) { toast.error({ title: t("common:toast.error.create_failed"), description: e?.message ?? String(e) }); }
  };

  const cancelDownload = async (model: LyricsModel) => {
    try {
      const r = await fetchWithAuth(`/api/lyrics/models/${model}/download/cancel`, { method: "POST" });
      if (!r.ok) throw new Error(r.statusText);
      toast.success({ title: t("lyrics:toast.download_cancelled") });
    } catch (e: any) { toast.error({ title: t("common:toast.error.create_failed"), description: e?.message ?? String(e) }); }
  };

  const deleteModel = async (model: LyricsModel) => {
    try {
      const r = await fetchWithAuth(`/api/lyrics/models/${model}/delete`, { method: "POST" });
      if (!r.ok) throw new Error(r.statusText);
      await refreshModels();
      toast.success({ title: t("lyrics:toast.model_deleted") });
    } catch (e: any) { toast.error({ title: t("common:toast.error.create_failed"), description: e?.message ?? String(e) }); }
  };

  const rescanManual = async () => {
    try {
      const r = await fetchWithAuth("/api/lyrics/models/rescan-manual", { method: "POST" });
      if (!r.ok) throw new Error(r.statusText);
      await refreshModels();
      toast.success({ title: t("lyrics:toast.rescan_done") });
    } catch (e: any) { toast.error({ title: t("common:toast.error.create_failed"), description: e?.message ?? String(e) }); }
  };

  const anyStaleManual = () => models.some(s => s.manual_import_available && s.status === "not_downloaded");
  const manualDirAbs = () => {
    const first = models.find(s => s.manual_import_available);
    if (!first) return null;
    try {
      const p = (first as any).target_dir;
      if (!p) return null;
      const parts = p.split(/[\\/]/);
      parts.pop();
      parts.push("manual-import");
      return parts.join(p.includes("/") ? "/" : "\\");
    } catch { return null; }
  };

  const TABS: { key: TabKey; label_zh: string }[] = [
    { key: "dirs",   label_zh: t("settings:tabs.dirs.label_zh") },
    { key: "engine", label_zh: t("settings:tabs.engine.label_zh") },
    { key: "models", label_zh: t("settings:tabs.models.label_zh") },
    { key: "ui",     label_zh: t("settings:tabs.ui.label_zh") },
    { key: "notify", label_zh: t("settings:tabs.notify.label_zh") },
    { key: "data",   label_zh: t("settings:tabs.data.label_zh") },
    { key: "about",  label_zh: t("settings:tabs.about.label_zh") },
  ];

  if (loading || !settings) return <div className="mx-auto max-w-5xl px-6 py-10 text-sm" style={{ color: "var(--fg-muted)" }}>{t("common:status.loading")}</div>;

  const appVersion = appInfo?.version || settings.app_version || "";
  const versionPrefix = appVersion ? t("settings:group.about.version", { version: appVersion }).split(`v${appVersion}`)[0] : "";
  const desc2 = t("settings:group.about.desc_2");
  const desc2Sep = desc2.indexOf(" · ");
  const desc2Prefix = desc2Sep >= 0 ? desc2.slice(0, desc2Sep + 3) : desc2;
  const desc2Chip = desc2Sep >= 0 ? desc2.slice(desc2Sep + 3) : "";

  return (
    <div className="mx-auto max-w-5xl px-6 py-8 space-y-6">
      <header className="flex flex-col gap-1">
        <span className="font-mono text-[10px] uppercase tracking-[0.22em]" style={{ color: "var(--fg-muted)" }}>{t("settings:page_title.en")}</span>
        <h1 className="text-3xl font-light tracking-tight" style={{ color: "var(--fg-primary)" }}>{t("settings:page_title.zh")}</h1>
        <p className="text-sm" style={{ color: "var(--fg-secondary)" }}>{t("settings:subtitle")}</p>
      </header>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <nav className="lg:col-span-3 panel p-2 h-max">
          {TABS.map(t_item => (
            <button key={t_item.key} onClick={() => setTab(t_item.key)}
              className={["flex w-full items-center gap-3 rounded-md px-3 py-2.5 text-sm transition-colors",
                tab === t_item.key ? "text-[var(--fg-primary)] bg-[var(--accent-weak)] border-l-2 border-[var(--accent)]" : "text-[var(--fg-secondary)]"].join(" ")}>
              <span className="label-mono">{t_item.key}</span>
              <span className="ml-auto">{t_item.label_zh}</span>
            </button>
          ))}
        </nav>

        <section className="lg:col-span-9 panel p-6 space-y-6">
          {tab === "dirs" && (
            <Group title_en={t("settings:group.dirs.en")} title_zh={t("settings:group.dirs.zh")}>
              <div className="rounded-md border px-4 py-3" style={{ borderColor: "var(--border-primary)", backgroundColor: "var(--bg-secondary)" }}>
                <div className="label-mono">{t("settings:group.dirs.workspace_root.en")}</div>
                <div className="text-xs mt-0.5" style={{ color: "var(--fg-muted)" }}>{t("settings:group.dirs.workspace_root.desc")}</div>
                <div className="mt-2 font-mono text-xs break-all" style={{ color: "var(--fg-primary)" }}>{settings.workspace_root || "—"}</div>
              </div>
              <TextRow label_en={t("settings:group.dirs.data_dir.en")} label_zh={t("settings:group.dirs.data_dir.zh")} value={settings.data_dir} onChange={v => patch({ data_dir: v })} />
              <TextRow label_en={t("settings:group.dirs.upload_dir.en")} label_zh={t("settings:group.dirs.upload_dir.zh")} value={settings.upload_dir} onChange={v => patch({ upload_dir: v })} />
              <TextRow label_en={t("settings:group.dirs.project_root.en")} label_zh={t("settings:group.dirs.project_root.zh")} value={settings.project_root} onChange={v => patch({ project_root: v })} />
              <TextRow label_en={t("settings:group.dirs.default_export.en")} label_zh={t("settings:group.dirs.default_export.zh")} value={settings.default_export_dir} onChange={v => patch({ default_export_dir: v })} />
              <TextRow label_en={t("settings:group.dirs.backup_dir.en")} label_zh={t("settings:group.dirs.backup_dir.zh")} value={settings.backup_dir} onChange={v => patch({ backup_dir: v })} />
            </Group>
          )}

          {tab === "engine" && (
            <Group title_en={t("settings:group.engine.en")} title_zh={t("settings:group.engine.zh")}>
              <SelectRow label_en={t("settings:group.engine.engine.en")} label_zh={t("settings:group.engine.engine.zh")} value={settings.dsp_engine} options={["ffmpeg", "native"]} onChange={v => patch({ dsp_engine: v as any })} hint={settings.dsp_engine === "native" ? t("settings:group.engine.engine_hint_native") : t("settings:group.engine.engine_hint_ffmpeg")} optionNamespace="settings:options.dsp_engine" />
              <SliderWithNumber label_en={t("settings:group.engine.concurrency.en")} label_zh={t("settings:group.engine.concurrency.zh")} value={settings.ffmpeg_concurrency} min={1} max={16} step={1} onCommit={v => patch({ ffmpeg_concurrency: v })} unit="条" />
              <SliderWithNumber label_en={t("settings:group.engine.loudnorm_windows.en")} label_zh={t("settings:group.engine.loudnorm_windows.zh")} value={settings.loudnorm_pass_2_windows} min={1} max={15} step={1} onCommit={v => patch({ loudnorm_pass_2_windows: v })} />
              <SliderWithNumber label_en={t("settings:group.engine.deesser_freq.en")} label_zh={t("settings:group.engine.deesser_freq.zh")} value={settings.deesser_freq_hz} min={2000} max={20000} step={100} onCommit={v => patch({ deesser_freq_hz: v })} unit="Hz" />
              <div className="mt-2 rounded-md border p-4" style={{ borderColor: "var(--border-primary)", backgroundColor: "var(--bg-secondary)" }}>
                <div className="flex items-center justify-between mb-1">
                  <div>
                    <div className="text-sm font-medium" style={{ color: "var(--fg-primary)" }}>{t("settings:group.engine.api_key_title")}</div>
                    <div className="font-mono text-[10px] uppercase tracking-widest" style={{ color: "var(--fg-muted)" }}>{t("settings:group.engine.api_key_desc")}</div>
                  </div>
                </div>
                <div className="mt-2 flex items-center gap-2">
                  <input value={apiKey} onChange={e => setApiKey(e.target.value)}
                    placeholder={t("settings:group.engine.api_key_placeholder")}
                    className="flex-1 rounded-md border px-3 py-2 bg-[var(--bg-primary)] outline-none text-sm"
                    style={{ borderColor: "var(--border-primary)", color: "var(--fg-primary)" }} />
                  <button className="btn-ghost" onClick={() => patch({ api_key_protect: apiKey }).then(() => toast.success({ title: t("common:toast.success.api_key_saved") }))}>{t("common:btn.save_api_key")}</button>
                </div>
              </div>
            </Group>
          )}

          {tab === "models" && (
            <Group title_en="LYRICS MODELS" title_zh="歌词识别模型（离线 Whisper INT8）">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 mb-4">
                <div className="rounded-md border px-3 py-2" style={{ borderColor: "rgba(34,197,94,0.4)", backgroundColor: "rgba(34,197,94,0.06)" }}>
                  <div className="font-mono text-[10px] uppercase tracking-[0.2em]" style={{ color: "#16a34a" }}>① {t("lyrics:section.model.tier1_title")}</div>
                  <div className="text-xs mt-0.5" style={{ color: "var(--fg-secondary)" }}>{t("lyrics:section.model.tier1_desc")}</div>
                </div>
                <div className="rounded-md border px-3 py-2" style={{ borderColor: "var(--border-accent)", backgroundColor: "var(--accent-weak)" }}>
                  <div className="font-mono text-[10px] uppercase tracking-[0.2em]" style={{ color: "var(--accent)" }}>② {t("lyrics:section.model.tier2_title")}</div>
                  <div className="text-xs mt-0.5" style={{ color: "var(--fg-secondary)" }}>{t("lyrics:section.model.tier2_desc")}</div>
                </div>
                <div className="rounded-md border px-3 py-2" style={{ borderColor: "var(--border-primary)", backgroundColor: "var(--bg-secondary)" }}>
                  <div className="font-mono text-[10px] uppercase tracking-[0.2em] mb-1" style={{ color: "var(--fg-muted)" }}>③ {t("lyrics:section.model.tier3_title")}</div>
                  <div className="text-xs" style={{ color: "var(--fg-secondary)" }}>{t("lyrics:section.model.tier3_desc")}</div>
                  <button className="mt-2 inline-flex items-center gap-1 rounded-md border px-2 py-1 text-xs hover:border-[var(--accent)] hover:text-[var(--accent)]"
                    style={{ borderColor: "var(--border-primary)", color: "var(--fg-secondary)" }}
                    onClick={() => void rescanManual()}>
                    <RefreshCw size={12} /> {t("lyrics:section.model.rescan")}
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
                {MODEL_ORDER.map(m => {
                  const meta = MODEL_META[m];
                  const st = models.find(x => x.model === m) ?? null;
                  const builtin = st?.is_builtin;
                  const status = st?.status ?? "not_downloaded";
                  const isDownloading = status === "downloading";
                  const ready = status === "builtin" || status === "downloaded";
                  return (
                    <div key={m} className="flex flex-col items-stretch gap-2 rounded-md border px-3 py-3"
                      style={{ borderColor: "var(--border-primary)", backgroundColor: "var(--bg-secondary)" }}>
                      <div className="flex items-center gap-2">
                        <meta.icon size={18} style={{ color: "var(--fg-muted)" }} />
                        <div className="min-w-0 flex-1">
                          <div className="text-sm font-medium truncate" style={{ color: "var(--fg-primary)" }}>{t(`lyrics:section.model.${m}.zh`)}</div>
                          <div className="font-mono text-[9px] uppercase tracking-widest truncate" style={{ color: "var(--fg-muted)" }}>{t(`lyrics:section.model.${m}.en`)}</div>
                        </div>
                      </div>
                      <div className="text-xs leading-relaxed" style={{ color: "var(--fg-secondary)" }}>{t(`lyrics:section.model.${m}.desc`)}</div>
                      <div className="flex items-center gap-3 text-[10px] font-mono uppercase tracking-wider" style={{ color: "var(--fg-muted)" }}>
                        <span>{t("lyrics:section.model.speed")} {"★".repeat(meta.speedStars)}</span>
                        <span>{t("lyrics:section.model.quality")} {"★".repeat(meta.qualityStars)}</span>
                      </div>
                      <div className="flex flex-wrap items-center gap-1">
                        {builtin ? <span className="chip" style={{ borderColor: "rgba(34,197,94,0.5)", color: "#16a34a" }}>{t("lyrics:section.model.built_in")}</span> : null}
                        {status === "downloaded" ? <span className="chip" style={{ borderColor: "var(--accent)", color: "var(--accent)" }}>{t("lyrics:section.model.downloaded")}</span> : null}
                        {isDownloading ? <span className="chip chip-accent">{t("lyrics:section.model.downloading")} {(st?.progress ?? 0).toFixed(2)}%</span> : null}
                        {!ready && !isDownloading ? <span className="chip" style={{ borderColor: "rgba(239,68,68,0.5)", color: "#ef4444" }}>{t("lyrics:section.model.not_ready")}</span> : null}
                        <span className="chip" style={{ color: "var(--fg-muted)" }}>
                          {isDownloading && st?.downloaded_bytes != null
                            ? `${fmtBytes(st.downloaded_bytes)} / ${fmtBytes(st.size_bytes)}`
                            : st?.size_bytes ? fmtBytes(st.size_bytes) : "-"}
                        </span>
                      </div>
                      {isDownloading ? (
                        <div className="space-y-1">
                          <div className="flex items-center justify-between text-[10px] font-mono" style={{ color: "var(--fg-muted)" }}>
                            <span>{t("lyrics:section.model.progress")} · {(st?.progress ?? 0).toFixed(2)}%</span>
                            <span>
                              {st?.speed_kbps ? fmtSpeed(st.speed_kbps) : "—"}
                              {st?.eta_sec ? ` · ${t("lyrics:section.model.eta", { duration: fmtDuration(st.eta_sec) })}` : ""}
                            </span>
                          </div>
                          <div className="relative h-1.5 w-full rounded-full overflow-hidden" style={{ backgroundColor: "var(--bg-tertiary)" }}>
                            <div className="absolute inset-y-0 left-0 transition-all duration-300" style={{ width: `${st?.progress ?? 0}%`, backgroundColor: "var(--accent)" }} />
                          </div>
                          <div className="flex items-center justify-between gap-2 pt-1">
                            <label className="inline-flex items-center gap-1 text-[11px]" style={{ color: "var(--fg-secondary)" }}>
                              <input type="checkbox" checked={downloadMirror[m]} onChange={e => setDownloadMirror(prev => ({ ...prev, [m]: e.target.checked }))} />
                              {t("lyrics:section.model.download_mirror")}
                            </label>
                            <button className="inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] hover:border-[rgba(239,68,68,0.6)] hover:text-[#ef4444]"
                              onClick={() => void cancelDownload(m)}
                              style={{ borderColor: "var(--border-primary)", color: "var(--fg-secondary)" }}>
                              <XCircle size={12} /> {t("lyrics:section.model.cancel_btn")}
                            </button>
                          </div>
                        </div>
                      ) : !ready ? (
                        <div className="space-y-2 pt-1">
                          <label className="inline-flex items-center gap-1 text-[11px]" style={{ color: "var(--fg-secondary)" }}>
                            <input type="checkbox" checked={downloadMirror[m]} onChange={e => setDownloadMirror(prev => ({ ...prev, [m]: e.target.checked }))} />
                            {t("lyrics:section.model.download_mirror")}
                          </label>
                          <button className="w-full inline-flex items-center justify-center gap-1 rounded-md border px-2 py-1.5 text-xs hover:border-[var(--accent)] hover:text-[var(--accent)]"
                            onClick={() => void triggerDownload(m)}
                            disabled={!!builtin}
                            style={{ borderColor: builtin ? "var(--border-primary)" : "var(--accent)", backgroundColor: "transparent", color: builtin ? "var(--fg-muted)" : "var(--accent)", opacity: builtin ? 0.5 : 1 }}>
                            <Download size={13} /> {t("lyrics:section.model.download_btn")}
                          </button>
                        </div>
                      ) : (
                        !builtin ? (
                          <button className="mt-1 w-full inline-flex items-center justify-center gap-1 rounded-md border px-2 py-1 text-[11px] hover:border-[rgba(239,68,68,0.5)] hover:text-[#ef4444]"
                            onClick={() => { if (window.confirm(`确认删除模型 ${m} ?`)) void deleteModel(m); }}
                            style={{ borderColor: "var(--border-primary)", color: "var(--fg-muted)" }}>
                            <Trash2 size={12} /> {t("lyrics:section.model.delete_btn")}
                          </button>
                        ) : (
                          <div className="text-[11px] text-center" style={{ color: "var(--fg-muted)" }}>{t("lyrics:section.model.built_in")} · {t("lyrics:section.model.delete_btn")}{t("lyrics:section.model.not_ready").replace("未就绪", "受保护")}</div>
                        )
                      )}
                    </div>
                  );
                })}
              </div>
              {anyStaleManual() ? (
                <div className="mt-4 rounded-md border px-4 py-3 text-xs" style={{ borderColor: "var(--border-primary)", backgroundColor: "var(--bg-secondary)", color: "var(--fg-secondary)" }}>
                  <div className="font-mono text-[10px] uppercase tracking-[0.2em] mb-1" style={{ color: "var(--fg-muted)" }}>{t("lyrics:section.model.rescan_desc")}</div>
                  <div>
                    <span className="font-semibold" style={{ color: "var(--fg-primary)" }}>{t("lyrics:section.model.manual_dir")}</span>{" "}
                    <code className="font-mono">{manualDirAbs() ?? "-"}</code>
                  </div>
                </div>
              ) : null}
            </Group>
          )}

          {tab === "ui" && (
            <Group title_en={t("settings:group.ui.en")} title_zh={t("settings:group.ui.zh")}>
              <SelectRow label_en={t("settings:group.ui.theme.en")} label_zh={t("settings:group.ui.theme.zh")} value={theme} options={["sony-industrial", "dark", "light"]} onChange={v => setTheme(v as any)} optionNamespace="settings:options.ui_theme" />
              <div>
                <div className="label-mono">{t("settings:group.ui.accent.en")}</div>
                <div className="text-sm mt-0.5 mb-2" style={{ color: "var(--fg-secondary)" }}>{t("settings:group.ui.accent.desc")}</div>
                <div className="flex items-center gap-2 flex-wrap">
                  {([["amber", "#f59e0b"], ["cobalt", "#3b82f6"], ["emerald", "#10b981"], ["rose", "#f43f5e"]] as const).map(([k, c]) => (
                    <button key={k} onClick={() => setAccent(k as any)}
                      className="flex items-center gap-2 rounded-md border px-3 py-2 text-xs"
                      style={{ borderColor: accent === k ? c : "var(--border-primary)", backgroundColor: accent === k ? `${c}22` : "var(--bg-secondary)" }}>
                      <span className="h-4 w-4 rounded-full" style={{ backgroundColor: c }} />
                      <span style={{ color: accent === k ? c : "var(--fg-primary)" }}>{k.toUpperCase()}</span>
                    </button>
                  ))}
                </div>
              </div>
              <SliderWithNumber label_en={t("settings:group.ui.scale.en")} label_zh={t("settings:group.ui.scale.zh")} value={scale} min={0.8} max={1.5} step={0.05} onCommit={v => setScale(v)} unit="x" />
              <SelectRow label_en={t("settings:group.ui.language.en")} label_zh={t("settings:group.ui.language.zh")} value={settings.language} options={["zh", "en", "ja"]} onChange={v => patch({ language: v as any })} optionNamespace="settings:options.language" />
              <SelectRow label_en={t("settings:group.ui.preset_mastering.en")} label_zh={t("settings:group.ui.preset_mastering.zh")} value={settings.default_mastering_preset} options={[...MASTERING_PRESET_LIST]} onChange={v => patch({ default_mastering_preset: v })} />
              <SelectRow label_en={t("settings:group.ui.preset_aerotone.en")} label_zh={t("settings:group.ui.preset_aerotone.zh")} value={settings.default_aerotone_preset} options={["default_clarity", "warm_retro", "modern_mid", "bass_focus", "vocal_lucidity", "broadcast_smart"]} onChange={v => patch({ default_aerotone_preset: v })} />
            </Group>
          )}

          {tab === "notify" && (
            <Group title_en={t("settings:group.notify.en")} title_zh={t("settings:group.notify.zh")}>
              <SwitchRow label_en={t("settings:group.notify.notify_task.en")} label_zh={t("settings:group.notify.notify_task.zh")} desc={t("settings:group.notify.notify_task.desc")} value={settings.notify_on_task} onToggle={v => patch({ notify_on_task: v })} />
              <SwitchRow label_en={t("settings:group.notify.notify_error.en")} label_zh={t("settings:group.notify.notify_error.zh")} desc={t("settings:group.notify.notify_error.desc")} value={settings.notify_on_error} onToggle={v => patch({ notify_on_error: v })} />
              <SwitchRow label_en={t("settings:group.notify.notify_sound.en")} label_zh={t("settings:group.notify.notify_sound.zh")} desc={t("settings:group.notify.notify_sound.desc")} value={settings.notify_sound} onToggle={v => patch({ notify_sound: v })} />
              <SwitchRow label_en={t("settings:group.notify.preview_sound.en")} label_zh={t("settings:group.notify.preview_sound.zh")} desc={t("settings:group.notify.preview_sound.desc")} value={settings.enable_preview_sound} onToggle={v => patch({ enable_preview_sound: v })} />
              <SwitchRow label_en={t("settings:group.notify.visual_glow.en")} label_zh={t("settings:group.notify.visual_glow.zh")} desc={t("settings:group.notify.visual_glow.desc")} value={settings.enable_visual_glow} onToggle={v => patch({ enable_visual_glow: v })} />
            </Group>
          )}

          {tab === "data" && (
            <Group title_en={t("settings:group.data.en")} title_zh={t("settings:group.data.zh")}>
              <SliderWithNumber label_en={t("settings:group.data.retention.en")} label_zh={t("settings:group.data.retention.zh")} value={settings.data_retention_days} min={-1} max={3650} step={1} onCommit={v => patch({ data_retention_days: v })} unit={t("settings:group.data.retention.unit")} />
              <div className="panel p-4" style={{ backgroundColor: "var(--bg-primary)" }}>
                <div className="label-mono">{t("common:label_en.readonly")}</div>
                <div className="mt-3 space-y-2 text-xs font-mono" style={{ color: "var(--fg-secondary)" }}>
                  <Row k="DB PATH" v={settings.db_path} />
                  <Row k="APP VERSION" v={settings.app_version || "—"} />
                  <Row k="FFMPEG PATH" v={settings.ffmpeg_path || "(依赖 ffmpeg-static)"} />
                  <Row k="FFPROBE PATH" v={settings.ffprobe_path || "(依赖 ffprobe-static)"} />
                  <Row k="BUILD TIME" v={settings.build_timestamp || "(构建时注入)"} />
                </div>
              </div>
              <div className="flex items-center justify-between panel p-4" style={{ backgroundColor: "var(--bg-primary)" }}>
                <div>
                  <div className="text-sm font-medium" style={{ color: "var(--fg-primary)" }}>{t("settings:group.data.reset_title")}</div>
                  <div className="font-mono text-[10px] uppercase tracking-widest" style={{ color: "var(--fg-muted)" }}>{t("settings:group.data.reset_desc")}</div>
                </div>
                <button className="btn-ghost" onClick={() => reset().then(() => toast.success({ title: t("common:toast.success.settings_reset") }))}>{t("common:btn.reset")}</button>
              </div>
            </Group>
          )}

          {tab === "about" && (
            <Group title_en={t("settings:group.about.en")} title_zh={t("settings:group.about.zh")}>
              <div className="panel p-5" style={{ backgroundColor: "var(--bg-primary)" }}>
                <div className="text-sm leading-relaxed space-y-3" style={{ color: "var(--fg-secondary)" }}>
                  <div className="flex flex-wrap items-center gap-2">
                    {appVersion ? (
                      <span>{versionPrefix}<b style={{color: "var(--fg-primary)"}}>v{appVersion}</b>（<span className="chip chip-accent">{t("settings:group.about.standalone_chip")}</span>）</span>
                    ) : null}
                    {appInfo?.build_date ? <span className="chip">BUILD {appInfo.build_date}</span> : null}
                    <button type="button" className="btn-ghost inline-flex items-center gap-1 !py-1 !px-2 text-[11px]" onClick={checkUpdate} disabled={updateBusy}>
                      <RefreshCw size={12} className={updateBusy ? "animate-spin" : ""} /> {t("settings:group.about.update.check")}
                    </button>
                  </div>
                  <p>{t("settings:group.about.desc_1")}</p>
                  <p>{desc2Prefix}<span className="chip chip-accent">{desc2Chip}</span></p>
                  <p>{t("settings:group.about.desc_3")}</p>
                  <div className="pt-3 border-t" style={{ borderColor: "var(--border-primary)" }}>
                    <div className="label-mono mb-2">{t("common:label_en.copyright")}</div>
                    <p dangerouslySetInnerHTML={{ __html: t("settings:group.about.copyright.line1").replace(/<b>/g, '<b style="color: var(--fg-primary)">') }} />
                    <p>{t("settings:group.about.copyright.line2")}</p>
                    <p dangerouslySetInnerHTML={{ __html: t("settings:group.about.copyright.line3").replace(/<b>/g, '<b style="color: var(--fg-primary)">') }} />
                  </div>
                  <div className="pt-3 border-t" style={{ borderColor: "var(--border-primary)" }}>
                    <div className="label-mono mb-2">{t("settings:group.about.website")}</div>
                    <a
                      href="https://airtone.melosian.com"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-sm hover:underline"
                      style={{ color: "var(--accent)" }}
                    >
                      https://airtone.melosian.com
                    </a>
                  </div>
                  <div className="pt-3 border-t space-y-4" style={{ borderColor: "var(--border-primary)" }}>
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <div className="label-mono">{t("settings:group.about.eula.title")}</div>
                        <div className="mt-1 text-sm" style={{ color: "var(--fg-primary)" }}>
                          {accepted ? (
                            <span>{t("settings:group.about.eula.accepted", { version: acceptance?.version ?? version, date: acceptance?.acceptedAt ? new Date(acceptance.acceptedAt).toLocaleString() : "-" })}</span>
                          ) : (
                            <span style={{ color: "var(--accent)" }}>{t("settings:group.about.eula.not_accepted")}</span>
                          )}
                        </div>
                      </div>
                      <div className="flex gap-2">
                        <button className="btn-ghost" onClick={() => setShowEula(true)}>
                          {t("common:btn.view_eula")}
                        </button>
                        <button
                          className="btn-ghost"
                          onClick={() => {
                            if (!confirm(t("settings:group.about.eula.confirm_revoke"))) return;
                            resetEula();
                            setTimeout(() => revoke(true), 150);
                          }}
                        >
                          {t("common:btn.revoke_eula")}
                        </button>
                      </div>
                    </div>

                    <div
                      className="rounded-md border p-4"
                      style={{
                        borderColor: (() => {
                          if (!license) return "var(--border-primary)";
                          if (license.status === "activated") return "rgba(34,197,94,0.55)";
                          if (license.status === "free") return "var(--border-accent)";
                          return "rgba(239,68,68,0.55)";
                        })(),
                        backgroundColor: (() => {
                          if (!license) return "var(--bg-secondary)";
                          if (license.status === "activated") return "rgba(34,197,94,0.08)";
                          if (license.status === "free") return "var(--accent-weak)";
                          return "rgba(239,68,68,0.08)";
                        })(),
                      }}
                    >
                      <div className="flex items-start gap-3">
                        <div
                          className={cn("mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-md border")}
                          style={{
                            borderColor: !license
                              ? "var(--border-primary)"
                              : license.status === "activated"
                                ? "rgba(34,197,94,0.6)"
                                : license.status === "free"
                                  ? "var(--border-accent)"
                                  : "rgba(239,68,68,0.6)",
                            color: !license
                              ? "var(--fg-muted)"
                              : license.status === "activated"
                                ? "#16a34a"
                                : license.status === "free"
                                  ? "var(--accent)"
                                  : "#ef4444",
                          }}
                        >
                          <KeyRound size={16} />
                        </div>
                        <div className="min-w-0 flex-1 space-y-3">
                          <div>
                            <div className="label-mono" style={{ color: "var(--fg-muted)" }}>{t("settings:group.about.license.title")}</div>
                            <div className="mt-1 flex flex-wrap items-center gap-2">
                              <span
                                className="chip"
                                style={{
                                  borderColor: !license
                                    ? "var(--border-primary)"
                                    : license.status === "activated"
                                      ? "rgba(34,197,94,0.55)"
                                      : license.status === "free"
                                        ? "var(--border-accent)"
                                        : "rgba(239,68,68,0.55)",
                                  color: !license
                                    ? "var(--fg-muted)"
                                    : license.status === "activated"
                                      ? "#16a34a"
                                      : license.status === "free"
                                        ? "var(--accent)"
                                        : "#ef4444",
                                }}
                              >
                                {!license ? "LOADING" : LICENSE_STATUS_LABEL_EN[license.status]}
                              </span>
                              <span className="text-sm font-medium" style={{ color: "var(--fg-primary)" }}>
                                {!license ? t("common:status.loading_license") : LICENSE_STATUS_LABEL_ZH[license.status]}
                              </span>
                              {license?.status === "free" ? (
                                <span className="chip chip-accent">{t("settings:group.about.license.free_hint")}</span>
                              ) : null}
                              {license?.status === "activated" && license.license_key_tail ? (
                                <span className="chip" style={{ borderColor: "rgba(34,197,94,0.55)", color: "#16a34a" }}>{t("settings:group.about.license.tail_hint", { tail: license.license_key_tail })}</span>
                              ) : null}
                              {license?.status === "activated" && benefits ? (
                                <button
                                  type="button"
                                  className="chip inline-flex items-center gap-1"
                                  style={!benefits.claimed ? { borderColor: "var(--border-accent)", color: "var(--accent)" } : undefined}
                                  onClick={() => nav(ACTIVATION_ROUTE)}
                                >
                                  <Gift size={12} />
                                  {benefits.claimed
                                    ? t("settings:group.about.license.credits_claimed", { amount: benefits.credits_amount })
                                    : t("settings:group.about.license.credits_available", { amount: benefits.credits_amount })}
                                </button>
                              ) : null}
                              {license?.activated_at ? (
                                <span className="chip">{t("settings:group.about.license.activated_hint", { date: new Date(license.activated_at * 1000).toLocaleString() })}</span>
                              ) : null}
                            </div>
                            {license?.status === "invalid" ? (
                              <div className="mt-2 text-sm" style={{ color: "#ef4444" }}>
                                {t("settings:group.about.license.invalid_hint", { error: license.error ?? "UNKNOWN" })}
                              </div>
                            ) : null}
                          </div>

                          <div>
                            <div className="flex items-center justify-between">
                              <div className="label-mono" style={{ color: "var(--fg-muted)" }}>{t("settings:group.about.license.machine_id_title")}</div>
                              <div className="flex items-center gap-2">
                                {isPlaceholderMachineId(license?.machine_id_display) ? (
                                  <button
                                    type="button"
                                    className="btn-ghost inline-flex items-center gap-1 !py-1 !px-2 text-[11px]"
                                    style={{ borderColor: "var(--border-accent)", color: "var(--accent)" }}
                                    onClick={() => { void refreshLicense().then(r => { toast.info({ title: r && !isPlaceholderMachineId(r.machine_id_display) ? t("common:toast.success.machine_id_refreshed") : t("common:toast.error.refresh_failed_retry") }); }); }}
                                  >
                                    <RefreshCw size={12} /> {t("common:btn.refresh_machine_id")}
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    className="btn-ghost inline-flex items-center gap-1 !py-1 !px-2 text-[11px]"
                                    onClick={async () => {
                                      if (!license) return;
                                      try {
                                        await navigator.clipboard.writeText(license.machine_id_display);
                                        toast.success({ title: t("common:toast.success.copied"), description: license.machine_id_display });
                                      } catch {
                                        toast.warn({ title: t("common:toast.error.copy_failed"), description: t("common:toast.warn.copy_fallback") });
                                      }
                                    }}
                                  >
                                    <Copy size={12} /> {t("common:btn.copy")}
                                  </button>
                                )}
                              </div>
                            </div>
                            {isPlaceholderMachineId(license?.machine_id_display) ? (
                              <div className="mt-1 rounded-md border px-3 py-3 text-sm" style={{ borderColor: "rgba(245,158,11,0.5)", backgroundColor: "var(--accent-weak)", color: "var(--accent)" }}>
                                <div className="font-mono text-[10px] uppercase tracking-[0.2em] mb-1">{t("settings:group.about.license.machine_id_not_loaded_title")}</div>
                                <div className="text-xs leading-relaxed">
                                  {t("settings:group.about.license.machine_id_not_loaded_desc")}
                                </div>
                              </div>
                            ) : (
                              <div className="mt-1 rounded-md border px-3 py-2 font-mono text-base tracking-[0.16em] select-all" style={{ borderColor: "var(--border-primary)", backgroundColor: "var(--bg-primary)", color: "var(--fg-primary)" }}>
                                {license?.machine_id_display ?? "—"}
                              </div>
                            )}
                          </div>

                          <div className="flex flex-wrap gap-2 pt-1">
                            <button type="button" className="btn btn-primary inline-flex items-center gap-2" onClick={() => nav(ACTIVATION_ROUTE)}>
                              <KeyRound size={14} /> {t("settings:group.about.license.btn_activate")}
                            </button>
                            <button
                              type="button"
                              className="btn btn-ghost inline-flex items-center gap-2"
                              onClick={() => {
                                if (!license?.license_key_tail) {
                                  toast.info({ title: t("common:toast.info.not_activated"), description: t("common:desc.not_activated_desc") });
                                  return;
                                }
                                if (!confirm(t("settings:group.about.license.confirm_revoke"))) return;
                                void revokeLicense().then(() => {
                                  toast.success({ title: t("common:toast.success.license_revoked"), description: t("common:desc.license_revoked_desc") });
                                });
                              }}
                            >
                              {t("common:btn.revoke_license")}
                            </button>
                            <button
                              type="button"
                              className="btn btn-ghost inline-flex items-center gap-2 ml-auto"
                              onClick={() => {
                                void refreshLicense().then(() => toast.info({ title: t("common:toast.success.license_refreshed") }));
                              }}
                            >
                              {t("common:btn.refresh_license")}
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className="rounded-md border p-4" style={{ borderColor: "var(--border-primary)", backgroundColor: "var(--bg-secondary)" }}>
                      <div className="label-mono mb-2">{t("common:label_en.license")}</div>
                      <p className="text-xs leading-relaxed">
                        {t("settings:group.about.license.usage_desc")}
                      </p>
                    </div>
                  </div>
                  <div className="pt-2 border-t" style={{ borderColor: "var(--border-primary)" }}>
                    <SwitchRow
                      label_en="FACTORY DEFAULTS"
                      label_zh={t("settings:group.about.license.factory_defaults").replace("：", "")}
                      value={showFactoryDefaults}
                      onToggle={setShowFactoryDefaults}
                    />
                    {showFactoryDefaults && (
                      <pre className="mt-3 font-mono text-[11px] rounded-md border p-3 overflow-x-auto" style={{ borderColor: "var(--border-primary)", backgroundColor: "var(--bg-secondary)" }}>
{JSON.stringify(FACTORY_SETTINGS, null, 2)}
                      </pre>
                    )}
                  </div>
                </div>
              </div>
              <EulaModal
                forceOpen={showEula}
                allowDismiss={true}
                onDismiss={() => setShowEula(false)}
                onCloseAfterAccept={() => setShowEula(false)}
              />
              {updateInfo ? <UpdateDialog info={updateInfo} onClose={() => setUpdateInfo(null)} /> : null}
            </Group>
          )}
        </section>
      </div>
    </div>
  );
}

function Group({ title_en, title_zh, children }: { title_en: string; title_zh: string; children: React.ReactNode }) {
  return (
    <div>
      <div className="mb-3">
        <div className="label-mono">{title_en}</div>
        <div className="text-lg font-medium" style={{ color: "var(--fg-primary)" }}>{title_zh}</div>
      </div>
      <div className="space-y-3">{children}</div>
    </div>
  );
}

function TextRow({ label_en, label_zh, value, onChange }: { label_en: string; label_zh: string; value: string; onChange: (v: string) => void }) {
  return (
    <div className="grid grid-cols-1 md:grid-cols-3 gap-3 items-center">
      <div>
        <div className="label-mono">{label_en}</div>
        <div className="text-sm" style={{ color: "var(--fg-secondary)" }}>{label_zh}</div>
      </div>
      <input value={value} onChange={e => onChange(e.target.value)}
        className="md:col-span-2 rounded-md border px-3 py-2 bg-[var(--bg-primary)] outline-none text-sm"
        style={{ borderColor: "var(--border-primary)", color: "var(--fg-primary)" }} />
    </div>
  );
}

function SelectRow({ label_en, label_zh, value, options, onChange, hint, optionNamespace }: { label_en: string; label_zh: string; value: string; options: string[]; onChange: (v: string) => void; hint?: string; optionNamespace?: string }) {
  const { t } = useTranslation(["settings", "common"]);
  return (
    <div className="grid grid-cols-1 md:grid-cols-3 gap-3 items-center">
      <div>
        <div className="label-mono">{label_en}</div>
        <div className="text-sm" style={{ color: "var(--fg-secondary)" }}>{label_zh}</div>
        {hint && <div className="font-mono text-[10px] uppercase tracking-widest mt-0.5" style={{ color: "var(--fg-muted)" }}>{hint}</div>}
      </div>
      <select value={value} onChange={e => onChange(e.target.value)}
        className="md:col-span-2 rounded-md border px-3 py-2 bg-[var(--bg-primary)] outline-none text-sm"
        style={{ borderColor: "var(--border-primary)", color: "var(--fg-primary)" }}>
        {options.map(o => {
          if (optionNamespace) {
            const translated = t(`${optionNamespace}.${o}` as any);
            if (translated !== `${optionNamespace}.${o}`) {
              return <option key={o} value={o}>{translated as any}</option>;
            }
          }
          return <option key={o} value={o}>{o.toUpperCase()}</option>;
        })}
      </select>
    </div>
  );
}

function SwitchRow({ label_en, label_zh, desc, value, onToggle }: { label_en: string; label_zh: string; desc?: string; value: boolean; onToggle: (v: boolean) => void }) {
  return (
    <div className="flex items-center justify-between rounded-md border px-4 py-3" style={{ borderColor: "var(--border-primary)", backgroundColor: "var(--bg-primary)" }}>
      <div>
        <div className="text-sm font-medium" style={{ color: "var(--fg-primary)" }}>{label_zh}</div>
        {desc && <div className="font-mono text-[10px] uppercase tracking-widest mt-0.5" style={{ color: "var(--fg-muted)" }}>{label_en} · {desc}</div>}
      </div>
      <button role="switch" aria-checked={value} onClick={() => onToggle(!value)}
        className={["relative inline-flex h-6 w-11 shrink-0 rounded-full border-2 border-transparent transition-colors", value ? "bg-[var(--accent)]" : "bg-[var(--bg-elevated)]"].join(" ")}>
        <span className={["pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform", value ? "translate-x-5" : "translate-x-0"].join(" ")} />
      </button>
    </div>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex items-center justify-between">
      <span>{k}</span>
      <span className="truncate max-w-[60%]" style={{ color: "var(--fg-primary)" }}>{v}</span>
    </div>
  );
}
