import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import { useTranslation } from "react-i18next";
import {
  Upload, FolderOpen, AudioLines, CheckCircle2, Sparkles, AlertTriangle,
  Languages, Clock, Gauge, Mic2, Trash2, Download, XCircle, RefreshCw,
  X, FileText,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { DropZone } from "@/components/common/DropZone";
import { CollapsibleSection } from "@/components/common/CollapsibleSection";
import { CtaBar } from "@/components/common/CtaBar";
import { SliderWithNumber } from "@/components/common/SliderWithNumber";
import { useApiKey } from "@/contexts/ApiKeyContext";
import { useToast } from "@/components/ui/toast";
import { useLicense } from "@/contexts/LicenseContext";
import { ACTIVATION_ROUTE } from "@/constants/license";
import { cn, fmtBytes, fmtSpeed, fmtDuration } from "@/lib/utils";
import {
  CREATE_LYRICS_BODY_SCHEMA,
  LYRICS_MODEL,
  LYRICS_GRANULARITY,
  LYRICS_VAD_MODE,
  type LyricsModel,
  type LyricsGranularity,
  type LyricsVadMode,
  type LyricsModelStatusRO,
  type LyricsPayload,
} from "@airtone/shared";

interface RecentInput {
  taskId: string;
  module: string;
  title: string;
  duration_sec: number | null;
  duration_fmt: string | null;
  output_object_key: string;
  output_label: string;
}

const MODEL_ORDER: readonly LyricsModel[] = ["tiny", "base", "small", "medium", "large-v3"] as const;
const MODEL_META: Record<LyricsModel, { speedStars: 1 | 2 | 3 | 4 | 5; qualityStars: 1 | 2 | 3 | 4 | 5; icon: LucideIcon }> = {
  "tiny":     { speedStars: 5, qualityStars: 1, icon: Clock },
  "base":     { speedStars: 4, qualityStars: 2, icon: Gauge },
  "small":    { speedStars: 3, qualityStars: 3, icon: Mic2 },
  "medium":   { speedStars: 2, qualityStars: 4, icon: FileText },
  "large-v3": { speedStars: 1, qualityStars: 5, icon: Sparkles },
};

const LANG_OPTIONS: readonly { key: "zh" | "en" | "ja" | "ko"; label_i18n_key: string }[] = [
  { key: "zh", label_i18n_key: "zh" },
  { key: "en", label_i18n_key: "en" },
  { key: "ja", label_i18n_key: "ja" },
  { key: "ko", label_i18n_key: "ko" },
];

export function LyricsCreatePage(): React.ReactElement {
  const { t } = useTranslation(["lyrics", "common", "nav"]);
  const nav = useNavigate();
  const { fetchWithAuth } = useApiKey();
  const toast = useToast();
  const license = useLicense();

  const [tab, setTab] = useState<"upload" | "recent">("upload");
  const [file, setFile] = useState<File | null>(null);
  const [uploadKey, setUploadKey] = useState<string | null>(null);
  const [recent, setRecent] = useState<RecentInput[]>([]);
  const [recentLoading, setRecentLoading] = useState(false);
  const [selectedRecentKey, setSelectedRecentKey] = useState<string | null>(null);
  const [selectedRecentTitle, setSelectedRecentTitle] = useState<string | null>(null);

  const [granularity, setGranularity] = useState<LyricsGranularity>("word");
  const [language, setLanguage] = useState<LyricsPayload["language"]>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [punctuation, setPunctuation] = useState(true);
  const [vadMode, setVadMode] = useState<LyricsVadMode>("energy");
  const [vadThreshold, setVadThreshold] = useState(-35);
  const [initialPrompt, setInitialPrompt] = useState("");

  const [models, setModels] = useState<LyricsModelStatusRO[]>([]);
  const [selectedModel, setSelectedModel] = useState<LyricsModel>("base");
  const [downloadMirror, setDownloadMirror] = useState<Record<LyricsModel, boolean>>({
    tiny: false, base: false, small: true, medium: true, "large-v3": true,
  });
  const modelsRefreshRef = useRef<number>(0);

  const licenseStatus = license.info?.status ?? "trial";
  const licenseActive = licenseStatus === "activated" || licenseStatus === "trial";
  const licenseHintText = licenseStatus === "activated" || licenseStatus === "trial"
    ? null
    : "试用已到期，前往【激活】页面凭机器码申请永久免费激活码";

  const inputOk = !!uploadKey || !!selectedRecentKey;
  const selectedStatus = models.find(m => m.model === selectedModel) ?? null;
  const modelReady = selectedStatus?.status === "builtin" || selectedStatus?.status === "downloaded";
  const canSubmit = inputOk && modelReady && licenseActive && !!language;

  const refreshModels = useCallback(async () => {
    try {
      const r = await fetchWithAuth("/api/lyrics/models/status", { method: "GET" });
      if (r.ok) setModels(await r.json() as LyricsModelStatusRO[]);
    } catch { /* ignore */ }
  }, [fetchWithAuth]);

  useEffect(() => {
    void refreshModels();
    const tick = window.setInterval(() => {
      modelsRefreshRef.current++;
      void refreshModels();
    }, 1500);
    return () => window.clearInterval(tick);
  }, [refreshModels]);

  useEffect(() => {
    if (tab !== "recent") return;
    void (async () => {
      setRecentLoading(true);
      try {
        const r = await fetchWithAuth("/api/lyrics/recent-inputs?limit=20", { method: "GET" });
        if (r.ok) setRecent(await r.json() as RecentInput[]);
      } catch { /* ignore */ }
      finally { setRecentLoading(false); }
    })();
  }, [tab, fetchWithAuth]);

  const onAccepted = async (files: File[]) => {
    const f = files[0];
    if (!f) return;
    setFile(f);
    try {
      const fd = new FormData();
      fd.append("file", f);
      const r = await fetchWithAuth("/api/lyrics/upload", { method: "POST", body: fd });
      if (!r.ok) throw new Error(r.statusText);
      const d = await r.json() as { input_object_key: string; size: number };
      setUploadKey(d.input_object_key);
      setSelectedRecentKey(null);
      setSelectedRecentTitle(null);
      toast.success({ title: t("common:toast.success.upload_done"), description: `${f.name} · ${(f.size / 1024 / 1024).toFixed(1)} MB` });
    } catch (e: any) {
      toast.error({ title: t("common:toast.error.upload_failed"), description: e?.message ?? String(e) });
    }
  };

  const submit = async () => {
    setConfirmOpen(false);
    try {
      const input_object_key = uploadKey ?? selectedRecentKey ?? undefined;
      const title = file?.name?.replace(/\.[^.]+$/, "") || selectedRecentTitle || "lyrics-task";
      if (!input_object_key) return;
      const payload: LyricsPayload = {
        model: selectedModel,
        language: language ?? null,
        timestamp_granularity: granularity,
        punctuation,
        vad_mode: vadMode,
        vad_threshold: vadThreshold,
        initial_prompt: initialPrompt || undefined,
      };
      const body = CREATE_LYRICS_BODY_SCHEMA.parse({
        title,
        input_object_key,
        payload,
      });
      const r = await fetchWithAuth("/api/lyrics/create", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!r.ok) throw new Error(r.statusText);
      const { taskId } = await r.json() as { taskId: string };
      toast.success({ title: t("common:toast.success.enqueued") });
      setTimeout(() => nav(`/tasks/${taskId}`, { state: { title } }), 500);
    } catch (e: any) {
      toast.error({ title: t("common:toast.error.create_failed"), description: e?.message ?? String(e) });
    }
  };

  const selectedLanguageLabel = (() => {
    const m = LANG_OPTIONS.find(o => o.key === language);
    return m ? (t((`lyrics:section.params.language.options.${m.label_i18n_key}`) as any) as string) : "";
  })();

  const triggerDownload = async (model: LyricsModel) => {
    try {
      const r = await fetchWithAuth(`/api/lyrics/models/${model}/download`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mirror: downloadMirror[model] ?? false }),
      });
      if (!r.ok) throw new Error(r.statusText);
      toast.success({ title: t("lyrics:toast.download_started") });
    } catch (e: any) {
      toast.error({ title: t("common:toast.error.create_failed"), description: e?.message ?? String(e) });
    }
  };

  const cancelDownload = async (model: LyricsModel) => {
    try {
      const r = await fetchWithAuth(`/api/lyrics/models/${model}/download/cancel`, { method: "POST" });
      if (!r.ok) throw new Error(r.statusText);
      toast.success({ title: t("lyrics:toast.download_cancelled") });
    } catch (e: any) {
      toast.error({ title: t("common:toast.error.create_failed"), description: e?.message ?? String(e) });
    }
  };

  const deleteModel = async (model: LyricsModel) => {
    try {
      const r = await fetchWithAuth(`/api/lyrics/models/${model}/delete`, { method: "POST" });
      if (!r.ok) throw new Error(r.statusText);
      await refreshModels();
      toast.success({ title: t("lyrics:toast.model_deleted") });
    } catch (e: any) {
      toast.error({ title: t("common:toast.error.create_failed"), description: e?.message ?? String(e) });
    }
  };

  const rescanManual = async () => {
    try {
      const r = await fetchWithAuth("/api/lyrics/models/rescan-manual", { method: "POST" });
      if (!r.ok) throw new Error(r.statusText);
      await refreshModels();
      toast.success({ title: t("lyrics:toast.rescan_done") });
    } catch (e: any) {
      toast.error({ title: t("common:toast.error.create_failed"), description: e?.message ?? String(e) });
    }
  };

  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-6 px-6 py-8 pb-32">
      <header className="flex flex-col gap-1">
        <span className="font-mono text-[10px] uppercase tracking-[0.22em]" style={{ color: "var(--fg-muted)" }}>{t("lyrics:page_title.en")}</span>
        <h1 className="text-3xl font-light tracking-tight" style={{ color: "var(--fg-primary)" }}>{t("lyrics:page_title.zh")}</h1>
        <p className="text-sm" style={{ color: "var(--fg-secondary)" }}>{t("lyrics:subtitle")}</p>
      </header>

      <CollapsibleSection defaultOpen title_en={t("lyrics:section.input.title_en")} title_zh={t("lyrics:section.input.title_zh")} step={1} accent={!inputOk} ok={inputOk}>
        <div className="mb-3 inline-flex rounded-md border p-1" style={{ borderColor: "var(--border-primary)", backgroundColor: "var(--bg-secondary)" }}>
          {(["upload", "recent"] as const).map(k => {
            const active = tab === k;
            return (
              <button key={k} onClick={() => setTab(k)}
                className={cn("rounded px-4 py-1.5 text-sm transition-colors", active ? "btn-primary !bg-transparent" : "")}
                style={active
                  ? { backgroundColor: "var(--accent)", color: "#fff", boxShadow: "var(--glow)" }
                  : { color: "var(--fg-secondary)" }}
              >
                <span className="font-mono text-[10px] uppercase tracking-widest mr-2 opacity-80">{t(`lyrics:tab.${k}.en`)}</span>
                <span>{t(`lyrics:tab.${k}.zh`)}</span>
              </button>
            );
          })}
        </div>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <div className="md:col-span-2 min-h-[260px]">
            <AnimatePresence mode="wait">
              {tab === "upload" ? (
                <motion.div key="upload" initial={{ y: 10, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: -10, opacity: 0 }}>
                  <DropZone multiple={false} maxSize={1024 * 1024 * 1024} onAccepted={onAccepted} accept={["audio/*"]}>
                    <div className="flex flex-col items-center gap-3 py-10 text-center">
                      <motion.div whileHover={{ scale: 1.02 }} className="rounded-full border p-4" style={{ borderColor: "var(--accent)", backgroundColor: "var(--accent-weak)", color: "var(--accent)" }}>
                        <Upload size={32} />
                      </motion.div>
                      <div>
                        <p className="text-lg font-medium" style={{ color: "var(--fg-primary)" }}>{t("stem:section.input.drop_title", "拖拽文件到这里")}</p>
                        <p className="mt-1 text-sm" style={{ color: "var(--fg-secondary)" }}>{t("lyrics:section.input.tip_formats") + " · 单文件 ≤ 1 GB"}</p>
                      </div>
                      <div className="inline-flex items-center gap-2 rounded-md border px-4 py-2 text-sm hover:border-[var(--accent)] hover:text-[var(--accent)]"
                        style={{ borderColor: "var(--border-primary)", backgroundColor: "var(--bg-secondary)", color: "var(--fg-secondary)" }}>
                        <FolderOpen size={16} /> {t("common:btn.browse_files")}
                      </div>
                    </div>
                  </DropZone>
                  {file && (
                    <motion.div initial={{ y: 10, opacity: 0 }} animate={{ y: 0, opacity: 1 }} className="mt-3 flex items-center gap-3 rounded-md border px-4 py-3" style={{ borderColor: "var(--border-primary)", backgroundColor: "var(--bg-secondary)" }}>
                      <AudioLines style={{ color: "var(--accent)" }} size={20} />
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-sm font-medium" style={{ color: "var(--fg-primary)" }}>{file.name}</div>
                        <div className="font-mono text-[10px] uppercase tracking-widest" style={{ color: "var(--fg-muted)" }}>
                          {(file.size / 1024 / 1024).toFixed(1)} MB · {uploadKey ? t("common:format.uploaded") : "…"}
                        </div>
                      </div>
                      {uploadKey ? <CheckCircle2 style={{ color: "var(--success)" }} size={18} /> : null}
                    </motion.div>
                  )}
                </motion.div>
              ) : (
                <motion.div key="recent" initial={{ y: 10, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: -10, opacity: 0 }} className="rounded-md border" style={{ borderColor: "var(--border-primary)", backgroundColor: "var(--bg-secondary)" }}>
                  {recentLoading ? (
                    <div className="p-8 text-center text-sm" style={{ color: "var(--fg-muted)" }}>…loading…</div>
                  ) : recent.length === 0 ? (
                    <div className="p-8 text-center">
                      <div className="font-mono text-[10px] uppercase tracking-[0.2em] mb-2" style={{ color: "var(--fg-muted)" }}>EMPTY</div>
                      <div className="text-base font-medium mb-1" style={{ color: "var(--fg-primary)" }}>{t("lyrics:recent.empty_title")}</div>
                      <div className="text-sm mb-4" style={{ color: "var(--fg-secondary)" }}>{t("lyrics:recent.empty_subtitle")}</div>
                      <button className="btn-primary" onClick={() => nav("/stem/create")}>
                        <AudioLines size={14} /> {t("lyrics:recent.go_stem")}
                      </button>
                    </div>
                  ) : (
                    <div className="divide-y max-h-[340px] overflow-y-auto" style={{ borderColor: "var(--border-primary)" }}>
                      <div className="sticky top-0 z-10 grid grid-cols-[minmax(0,1fr)_120px_140px] gap-3 border-b px-4 py-2 text-xs font-mono uppercase tracking-wider"
                        style={{ borderColor: "var(--border-primary)", backgroundColor: "var(--bg-tertiary)", color: "var(--fg-muted)" }}>
                        <div>{t("lyrics:recent.col_output")}</div>
                        <div className="text-right">{t("lyrics:recent.col_module")}</div>
                        <div className="text-right">{t("lyrics:recent.col_time")}</div>
                      </div>
                      {recent.map(r => {
                        const active = selectedRecentKey === r.output_object_key;
                        return (
                          <button key={`${r.taskId}-${r.output_object_key}`} onClick={() => {
                            setSelectedRecentKey(r.output_object_key);
                            setSelectedRecentTitle(`${r.title} · ${r.output_label}`);
                            setUploadKey(null); setFile(null);
                          }}
                            className="grid w-full grid-cols-[minmax(0,1fr)_120px_140px] gap-3 items-start px-4 py-3 text-left transition-colors"
                            style={active ? { backgroundColor: "var(--accent-weak)", color: "var(--accent)" } : { color: "var(--fg-primary)" }}
                          >
                            <div className="min-w-0">
                              <div className="truncate text-sm font-medium">{r.title}</div>
                              <div className="mt-0.5 truncate text-xs" style={{ color: active ? "var(--accent)" : "var(--fg-muted)" }}>
                                {r.output_label} · {r.duration_fmt ?? `${r.duration_sec ?? "?"}s`}
                              </div>
                            </div>
                            <div className="text-right">
                              <span className="chip">{r.module === "stem_separation" ? "STEM" : "MASTER"}</span>
                            </div>
                            <div className="flex items-center justify-end gap-2">
                              {active ? <CheckCircle2 size={14} /> : null}
                              <span className="font-mono text-[11px]">{t("lyrics:recent.select")}</span>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </motion.div>
              )}
            </AnimatePresence>
          </div>
          <div className="rounded-md border p-4 h-full" style={{ borderColor: "var(--border-primary)", backgroundColor: "var(--bg-secondary)" }}>
            <div className="font-mono text-[10px] uppercase tracking-[0.2em] mb-3" style={{ color: "var(--fg-muted)" }}>{t("lyrics:section.input.tips_en")}</div>
            <ul className="space-y-2 text-sm" style={{ color: "var(--fg-secondary)" }}>
              <li className="flex gap-2"><Sparkles size={14} className="mt-0.5 shrink-0" style={{ color: "var(--accent)" }} />{t("lyrics:section.input.tip_vocals")}</li>
              <li className="flex gap-2"><Clock size={14} className="mt-0.5 shrink-0" style={{ color: "var(--accent)" }} />{t("lyrics:section.input.tip_duration")}</li>
              <li className="flex gap-2"><FileText size={14} className="mt-0.5 shrink-0" style={{ color: "var(--accent)" }} />{t("lyrics:section.input.tip_formats")}</li>
            </ul>
            {selectedRecentTitle && (
              <div className="mt-4 rounded-md border px-3 py-2 text-xs" style={{ borderColor: "var(--accent)", backgroundColor: "var(--accent-weak)", color: "var(--accent)" }}>
                ✓ {selectedRecentTitle}
              </div>
            )}
          </div>
        </div>
      </CollapsibleSection>

      <CollapsibleSection defaultOpen title_en={t("lyrics:section.model.title_en")} title_zh={t("lyrics:section.model.title_zh")} step={2} ok={modelReady} accent={!modelReady}>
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
            const active = selectedModel === m;
            const builtin = st?.is_builtin;
            const status = st?.status ?? "not_downloaded";
            const isDownloading = status === "downloading";
            const ready = status === "builtin" || status === "downloaded";
            const manual = st?.manual_import_available ?? false;
            return (
              <button key={m} onClick={() => setSelectedModel(m)}
                className="flex flex-col items-stretch gap-2 rounded-md border px-3 py-3 text-left transition-all"
                style={{
                  borderColor: active ? "var(--accent)" : "var(--border-primary)",
                  backgroundColor: active ? "var(--accent-weak)" : "var(--bg-secondary)",
                  boxShadow: active ? "var(--glow)" : "none",
                }}
              >
                <div className="flex items-center gap-2">
                  <meta.icon size={18} style={{ color: active ? "var(--accent)" : "var(--fg-muted)" }} />
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-medium truncate" style={{ color: "var(--fg-primary)" }}>{t(`lyrics:section.model.${m}.zh`)}</div>
                    <div className="font-mono text-[9px] uppercase tracking-widest truncate" style={{ color: "var(--fg-muted)" }}>{t(`lyrics:section.model.${m}.en`)}</div>
                  </div>
                  {active ? <CheckCircle2 size={16} style={{ color: "var(--accent)" }} /> : null}
                </div>
                <div className="text-xs leading-relaxed" style={{ color: "var(--fg-secondary)" }}>{t(`lyrics:section.model.${m}.desc`)}</div>
                <div className="flex items-center gap-3 text-[10px] font-mono uppercase tracking-wider" style={{ color: "var(--fg-muted)" }}>
                  <span>{t("lyrics:section.model.speed")} {"★".repeat(meta.speedStars)}</span>
                  <span>{t("lyrics:section.model.quality")} {"★".repeat(meta.qualityStars)}</span>
                </div>
                <div className="flex flex-wrap items-center gap-1">
                  {builtin ? <span className="chip" style={{ borderColor: "rgba(34,197,94,0.5)", color: "#16a34a" }}>{t("lyrics:section.model.built_in")}</span> : null}
                  {status === "downloaded" ? <span className="chip" style={{ borderColor: "var(--accent)", color: "var(--accent)" }}>{t("lyrics:section.model.downloaded")}</span> : null}
                  {manual && !ready ? <span className="chip" style={{ borderColor: "var(--border-primary)", color: "var(--fg-secondary)" }}>{t("lyrics:section.model.manual")}</span> : null}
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
                      <motion.div className="absolute inset-y-0 left-0" style={{ backgroundColor: "var(--accent)" }}
                        animate={{ width: `${st?.progress ?? 0}%` }} transition={{ duration: 0.4 }} />
                    </div>
                    <div className="flex items-center justify-between gap-2 pt-1">
                      <label className="inline-flex items-center gap-1 text-[11px]" style={{ color: "var(--fg-secondary)" }}>
                        <input type="checkbox" checked={downloadMirror[m]} onChange={e => setDownloadMirror(prev => ({ ...prev, [m]: e.target.checked }))} />
                        {t("lyrics:section.model.download_mirror")}
                      </label>
                      <button className="inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] hover:border-[rgba(239,68,68,0.6)] hover:text-[#ef4444]"
                        onClick={(e) => { e.stopPropagation(); void cancelDownload(m); }}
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
                      onClick={(e) => { e.stopPropagation(); void triggerDownload(m); }}
                      style={{ borderColor: "var(--accent)", backgroundColor: "transparent", color: "var(--accent)" }}>
                      <Download size={13} /> {t("lyrics:section.model.download_btn")}
                    </button>
                  </div>
                ) : (
                  <button className="mt-1 w-full inline-flex items-center justify-center gap-1 rounded-md border px-2 py-1 text-[11px] hover:border-[rgba(239,68,68,0.5)] hover:text-[#ef4444]"
                    onClick={(e) => { e.stopPropagation(); if (window.confirm(`确认删除模型 ${m} ?`)) void deleteModel(m); }}
                    style={{ borderColor: "var(--border-primary)", color: "var(--fg-muted)" }}>
                    <Trash2 size={12} /> {t("lyrics:section.model.delete_btn")}
                  </button>
                )}
              </button>
            );
          })}
        </div>
        {stale_manual(models) ? (
          <div className="mt-4 rounded-md border px-4 py-3 text-xs" style={{ borderColor: "var(--border-primary)", backgroundColor: "var(--bg-secondary)", color: "var(--fg-secondary)" }}>
            <div className="font-mono text-[10px] uppercase tracking-[0.2em] mb-1" style={{ color: "var(--fg-muted)" }}>{t("lyrics:section.model.rescan_desc")}</div>
            <div>
              <span className="font-semibold" style={{ color: "var(--fg-primary)" }}>{t("lyrics:section.model.manual_dir")}</span>{" "}
              <code className="font-mono">{manual(models) ?? "-"}</code>
            </div>
          </div>
        ) : null}
      </CollapsibleSection>

      <CollapsibleSection defaultOpen title_en={t("lyrics:section.params.title_en")} title_zh={t("lyrics:section.params.title_zh")} step={3}>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div>
            <div className="label-mono mb-2">{t("lyrics:section.params.granularity.en")}</div>
            <div className="mb-1 text-sm" style={{ color: "var(--fg-secondary)" }}>{t("lyrics:section.params.granularity.zh")}</div>
            <div className="inline-flex rounded-md border p-1" style={{ borderColor: "var(--border-primary)", backgroundColor: "var(--bg-secondary)" }}>
              {LYRICS_GRANULARITY.map(g => {
                const active = granularity === g;
                return (
                  <button key={g} onClick={() => setGranularity(g)}
                    className="rounded px-3 py-1.5 text-sm"
                    style={active ? { backgroundColor: "var(--accent)", color: "#fff", boxShadow: "var(--glow)" } : { color: "var(--fg-secondary)" }}
                  >
                    <span className="font-mono text-[10px] uppercase tracking-widest mr-2 opacity-80">{t(`lyrics:section.params.granularity.${g}.en`)}</span>
                    <span>{t(`lyrics:section.params.granularity.${g}.zh`)}</span>
                  </button>
                );
              })}
            </div>
          </div>
          <div>
            <div className="label-mono mb-2">{t("lyrics:section.params.language.title_en")}</div>
            <div className="mb-1 text-sm" style={{ color: "var(--fg-secondary)" }}>{t("lyrics:section.params.language.title_zh")}</div>
            <select value={language ?? ""} onChange={e => setLanguage((e.target.value || null) as LyricsPayload["language"])}
              className="w-full rounded-md border px-3 py-2 outline-none"
              style={{ borderColor: "var(--border-primary)", backgroundColor: "var(--bg-secondary)", color: "var(--fg-primary)" }}
            >
              <option value="" disabled>{t("lyrics:section.params.language.placeholder")}</option>
              {LANG_OPTIONS.map(o => (
                <option key={o.key} value={o.key}>{t((`lyrics:section.params.language.options.${o.label_i18n_key}`) as any)}</option>
              ))}
            </select>
          </div>
          <label className="flex items-start gap-3 rounded-md border px-4 py-3 cursor-pointer"
            style={{ borderColor: "var(--border-primary)", backgroundColor: "var(--bg-secondary)" }}
          >
            <input type="checkbox" checked={punctuation} onChange={e => setPunctuation(e.target.checked)} className="mt-1" />
            <div className="min-w-0 flex-1">
              <div className="label-mono">{t("lyrics:section.params.punctuation.en")}</div>
              <div className="text-sm" style={{ color: "var(--fg-secondary)" }}>{t("lyrics:section.params.punctuation.zh")}</div>
              <div className="text-xs mt-0.5" style={{ color: "var(--fg-muted)" }}>{t("lyrics:section.params.punctuation.desc")}</div>
            </div>
          </label>
          <div>
            <div className="label-mono mb-2">{t("lyrics:section.params.vad.en")}</div>
            <div className="mb-1 text-sm" style={{ color: "var(--fg-secondary)" }}>{t("lyrics:section.params.vad.zh")}</div>
            <div className="grid grid-cols-3 gap-2">
              {LYRICS_VAD_MODE.map(v => {
                const active = vadMode === v;
                return (
                  <button key={v} onClick={() => setVadMode(v)}
                    className="rounded-md border px-2 py-2 text-xs transition-colors"
                    style={active
                      ? { borderColor: "var(--accent)", backgroundColor: "var(--accent-weak)", color: "var(--accent)" }
                      : { borderColor: "var(--border-primary)", backgroundColor: "var(--bg-secondary)", color: "var(--fg-secondary)" }}
                  >
                    <span className="font-mono text-[10px] uppercase block tracking-widest">{v}</span>
                    <span className="block mt-1">{t(`lyrics:section.params.vad.${v}`)}</span>
                  </button>
                );
              })}
            </div>
          </div>
          <div className="md:col-span-2">
            <SliderWithNumber
              label_en={t("lyrics:section.params.vad.threshold")}
              label_zh={t("lyrics:section.params.vad.threshold")}
              value={vadThreshold}
              min={-50}
              max={-10}
              step={1}
              unit="dBFS"
              onCommit={v => setVadThreshold(Number(v))}
              className={vadMode === "none" ? "opacity-40 pointer-events-none" : ""}
            />
            <div className="mt-1 text-xs pl-1" style={{ color: "var(--fg-muted)" }}>{t("lyrics:section.params.vad.threshold_desc")}</div>
          </div>
          <div className="md:col-span-2">
            <div className="label-mono mb-2 flex items-center gap-2">
              <Languages size={12} />{t("lyrics:section.params.prompt.en")}
            </div>
            <div className="mb-1 text-sm" style={{ color: "var(--fg-secondary)" }}>{t("lyrics:section.params.prompt.zh")}</div>
            <textarea
              value={initialPrompt}
              onChange={e => setInitialPrompt(e.target.value.slice(0, 512))}
              rows={2}
              placeholder={t("lyrics:section.params.prompt.placeholder")}
              className="w-full rounded-md border px-3 py-2 outline-none resize-y"
              style={{ borderColor: "var(--border-primary)", backgroundColor: "var(--bg-secondary)", color: "var(--fg-primary)" }}
            />
            <div className="mt-1 text-right text-xs" style={{ color: "var(--fg-muted)" }}>{initialPrompt.length}/512</div>
          </div>
        </div>
      </CollapsibleSection>

      <CtaBar
        primary={{ label_en: t("lyrics:btn.start", { lng: "en" }), label_zh: t("lyrics:btn.start", { lng: "zh" }), disabled: !canSubmit, onClick: () => setConfirmOpen(true), icon: Sparkles }}
      />
      {licenseHintText ? (
        <div className="flex items-start gap-2 rounded-md border px-4 py-3 -mt-2" style={{ borderColor: "rgba(239,68,68,0.35)", backgroundColor: "rgba(239,68,68,0.06)" }}>
          <AlertTriangle size={16} style={{ color: "#ef4444", marginTop: 2 }} />
          <div className="flex flex-wrap items-center gap-2 text-sm" style={{ color: "#ef4444" }}>
            <span>{licenseHintText}</span>
            <button type="button" className="btn-primary !py-1 !px-2 text-xs inline-flex items-center gap-1" onClick={() => nav(ACTIVATION_ROUTE)}>
              <Sparkles size={12} /> 前往激活
            </button>
          </div>
        </div>
      ) : null}

      {confirmOpen && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center p-4"
          style={{ backgroundColor: "rgba(0,0,0,0.6)", backdropFilter: "blur(4px)" }}
          onMouseDown={(e) => e.stopPropagation()}
        >
          <div
            role="dialog"
            aria-modal="true"
            className="w-full max-w-md rounded-lg border shadow-2xl"
            style={{ borderColor: "var(--border-accent)", backgroundColor: "var(--bg-primary)" }}
          >
            <div className="border-b px-6 py-4" style={{ borderColor: "var(--border-primary)" }}>
              <div className="label-mono" style={{ color: "var(--fg-muted)" }}>CONFIRM LANGUAGE</div>
              <h3 className="mt-1 text-lg font-medium" style={{ color: "var(--fg-primary)" }}>{t("lyrics:confirm_title")}</h3>
            </div>
            <div className="px-6 py-5">
              <p className="text-sm leading-relaxed" style={{ color: "var(--fg-secondary)" }}>
                {t("lyrics:confirm_language_desc")}
                <span className="ml-1 font-medium" style={{ color: "var(--accent)" }}>{selectedLanguageLabel}</span>
              </p>
            </div>
            <div className="flex justify-end gap-3 border-t px-6 py-4" style={{ borderColor: "var(--border-primary)" }}>
              <button type="button" className="btn-ghost" onClick={() => setConfirmOpen(false)}>{t("lyrics:confirm_cancel")}</button>
              <button type="button" className="btn-primary" onClick={submit}>{t("lyrics:confirm_ok")}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function stale_manual(models: LyricsModelStatusRO[]): boolean {
  return models.some(m => m.manual_import_available && m.status !== "downloaded" && m.status !== "builtin");
}
function manual(models: LyricsModelStatusRO[]): string {
  const s = models.find(m => m.manual_import_available);
  return s?.target_dir ?? "";
}
