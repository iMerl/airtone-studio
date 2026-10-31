import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { motion } from "framer-motion";
import { Upload, FolderOpen, CheckCircle2, AudioLines, Plus, Trash2, ShieldAlert, Sparkles } from "lucide-react";
import { DropZone } from "@/components/common/DropZone";
import { CtaBar } from "@/components/common/CtaBar";
import { useApiKey } from "@/contexts/ApiKeyContext";
import { useToast } from "@/components/ui/toast";
import type { CleanupMethod, CleanupRegion } from "@airtone/shared";

interface RegionDraft {
  start: string;
  end: string;
  low: string;
  high: string;
}

const EMPTY: RegionDraft = { start: "", end: "", low: "", high: "" };

export function ForensicsCleanupPage(): React.ReactElement {
  const { t } = useTranslation(["forensics", "common"]);
  const nav = useNavigate();
  const { fetchWithAuth } = useApiKey();
  const toast = useToast();

  const [file, setFile] = useState<File | null>(null);
  const [uploadKey, setUploadKey] = useState<string | null>(null);
  const [method, setMethod] = useState<CleanupMethod>("auto_narrowband");
  const [regions, setRegions] = useState<RegionDraft[]>([{ ...EMPTY }]);
  const [aggressiveness, setAggressiveness] = useState(0.7);
  const [outputFormat, setOutputFormat] = useState<"wav_24" | "wav_16">("wav_24");
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const onAccepted = async (files: File[]) => {
    const f = files[0];
    if (!f) return;
    setFile(f);
    setUploadKey(null);
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append("file", f);
      const r = await fetchWithAuth("/api/forensics/upload", { method: "POST", body: fd });
      if (!r.ok) throw new Error(r.statusText);
      const d = await r.json();
      setUploadKey(d.input_object_key);
      toast.success({ title: t("common:toast.success.upload_done"), description: `${f.name} · ${(f.size / 1024 / 1024).toFixed(1)} MB` });
    } catch (e: any) {
      toast.error({ title: t("common:toast.error.upload_failed"), description: e?.message ?? String(e) });
    } finally {
      setUploading(false);
    }
  };

  const updateRegion = (idx: number, key: keyof RegionDraft, value: string) => {
    setRegions(prev => prev.map((r, i) => i === idx ? { ...r, [key]: value } : r));
  };

  const parsedRegions: CleanupRegion[] = regions
    .map(r => ({
      start_sec: Number(r.start),
      end_sec: Number(r.end),
      low_hz: r.low ? Number(r.low) : undefined,
      high_hz: r.high ? Number(r.high) : undefined,
    }))
    .filter(r => Number.isFinite(r.start_sec) && Number.isFinite(r.end_sec) && r.end_sec > r.start_sec);

  const canSubmit = !!uploadKey && !!file && !uploading && !submitting
    && (method === "auto_narrowband" || parsedRegions.length > 0);

  const submit = async () => {
    if (!canSubmit || !file || !uploadKey) return;
    setSubmitting(true);
    try {
      const r = await fetchWithAuth("/api/forensics/cleanup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: file.name.replace(/\.[^.]+$/, ""),
          input_object_key: uploadKey,
          payload: {
            method,
            regions: method === "manual_region" ? parsedRegions : [],
            aggressiveness,
            output_format: outputFormat,
          },
        }),
      });
      if (!r.ok) throw new Error(r.statusText);
      const { taskId } = await r.json();
      toast.success({ title: t("common:toast.success.enqueued") });
      setTimeout(() => nav(`/forensics/tasks/${taskId}`), 400);
    } catch (e: any) {
      toast.error({ title: t("common:toast.error.create_failed"), description: e?.message ?? String(e) });
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-6 px-6 py-8 pb-32">
      <header className="flex flex-col gap-1">
        <span className="font-mono text-[10px] uppercase tracking-[0.22em]" style={{ color: "var(--fg-muted)" }}>{t("forensics:cleanup.title_en")}</span>
        <h1 className="text-3xl font-light tracking-tight" style={{ color: "var(--fg-primary)" }}>{t("forensics:cleanup.title_zh")}</h1>
        <p className="text-sm" style={{ color: "var(--fg-secondary)" }}>{t("forensics:cleanup.desc")}</p>
      </header>

      <section className="grid gap-4 md:grid-cols-3">
        <div className="md:col-span-2">
          <DropZone multiple={false} maxSize={500 * 1024 * 1024} onAccepted={onAccepted} accept={["audio/*"]}>
            <div className="flex flex-col items-center gap-3 py-10 text-center">
              <motion.div whileHover={{ scale: 1.02 }} className="rounded-full border p-4" style={{ borderColor: "var(--accent)", backgroundColor: "var(--accent-weak)", color: "var(--accent)" }}>
                <Upload size={32} />
              </motion.div>
              <div>
                <p className="text-lg font-medium" style={{ color: "var(--fg-primary)" }}>{t("forensics:cleanup.upload_title")}</p>
                <p className="mt-1 text-sm" style={{ color: "var(--fg-secondary)" }}>{t("forensics:create.upload_desc")}</p>
              </div>
              <div className="inline-flex items-center gap-2 rounded-md border px-4 py-2 text-sm" style={{ borderColor: "var(--border-primary)", backgroundColor: "var(--bg-secondary)", color: "var(--fg-secondary)" }}>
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
                  {(file.size / 1024 / 1024).toFixed(1)} MB · {uploading ? t("forensics:create.submitting") : t("common:format.uploaded")}
                </div>
              </div>
              {uploadKey && <CheckCircle2 style={{ color: "var(--success)" }} size={18} />}
            </motion.div>
          )}
        </div>

        <div className="panel p-4">
          <div className="font-mono text-[10px] uppercase tracking-[0.2em] mb-3" style={{ color: "var(--fg-muted)" }}>{t("forensics:cleanup.method_label")}</div>
          <div className="space-y-2">
            {(["auto_narrowband", "manual_region"] as const).map(m => {
              const label = m === "auto_narrowband" ? t("forensics:cleanup.auto") : t("forensics:cleanup.manual");
              const desc = m === "auto_narrowband" ? t("forensics:cleanup.auto_desc") : t("forensics:cleanup.manual_desc");
              return (
                <button key={m} onClick={() => setMethod(m)} className="w-full rounded-md border px-3 py-2 text-left"
                  style={{ borderColor: method === m ? "var(--accent)" : "var(--border-primary)", backgroundColor: method === m ? "var(--accent-weak)" : "transparent" }}>
                  <div className="text-sm" style={{ color: method === m ? "var(--accent)" : "var(--fg-primary)" }}>{label}</div>
                  <div className="mt-0.5 text-xs" style={{ color: "var(--fg-muted)" }}>{desc}</div>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {method === "manual_region" && (
        <section className="panel p-5">
          <div className="flex items-center justify-between">
            <div className="label-mono">{t("forensics:cleanup.regions_label")}</div>
            <button className="btn-ghost" onClick={() => setRegions(p => [...p, { ...EMPTY }])}>
              <Plus size={14} /> {t("forensics:cleanup.add_region")}
            </button>
          </div>
          <div className="mt-4 space-y-3">
            {regions.map((r, idx) => (
              <div key={idx} className="grid grid-cols-2 gap-2 md:grid-cols-[1fr_1fr_1fr_1fr_auto]">
                {([
                  ["start", t("forensics:cleanup.start")],
                  ["end", t("forensics:cleanup.end")],
                  ["low", t("forensics:cleanup.low")],
                  ["high", t("forensics:cleanup.high")],
                ] as const).map(([key, label]) => (
                  <label key={key} className="flex flex-col gap-1">
                    <span className="font-mono text-[10px] uppercase tracking-widest" style={{ color: "var(--fg-muted)" }}>{label}</span>
                    <input
                      type="number"
                      min={0}
                      step={0.01}
                      value={r[key]}
                      onChange={e => updateRegion(idx, key, e.target.value)}
                      className="rounded-md border px-3 py-2 text-sm outline-none"
                      style={{ borderColor: "var(--border-primary)", backgroundColor: "var(--bg-secondary)", color: "var(--fg-primary)" }}
                    />
                  </label>
                ))}
                <div className="flex items-end">
                  <button className="btn-ghost" onClick={() => setRegions(p => p.filter((_, i) => i !== idx))} style={{ color: "var(--error)" }}>
                    <Trash2 size={14} /> {t("forensics:cleanup.remove")}
                  </button>
                </div>
              </div>
            ))}
            {regions.length === 0 && (
              <p className="text-sm" style={{ color: "var(--fg-muted)" }}>{t("forensics:cleanup.empty_regions")}</p>
            )}
          </div>
        </section>
      )}

      <section className="grid gap-4 md:grid-cols-2">
        <div className="panel p-5">
          <div className="flex items-baseline justify-between">
            <div>
              <div className="label-mono">{t("forensics:cleanup.aggr_label")}</div>
              <div className="mt-0.5 text-sm" style={{ color: "var(--fg-secondary)" }}>{t("forensics:cleanup.aggr_desc")}</div>
            </div>
            <span className="font-mono text-sm" style={{ color: "var(--accent)" }}>{aggressiveness.toFixed(2)}</span>
          </div>
          <input
            type="range"
            min={0.3}
            max={1}
            step={0.05}
            value={aggressiveness}
            onChange={e => setAggressiveness(Number(e.target.value))}
            className="mt-4 w-full"
            style={{ accentColor: "var(--accent)" }}
          />
        </div>

        <div className="panel p-5">
          <div className="label-mono">{t("forensics:cleanup.output_label")}</div>
          <div className="mt-3 flex gap-2">
            {(["wav_24", "wav_16"] as const).map(f => (
              <button key={f} onClick={() => setOutputFormat(f)} className="rounded-md border px-3 py-2 text-sm"
                style={{ borderColor: outputFormat === f ? "var(--accent)" : "var(--border-primary)", backgroundColor: outputFormat === f ? "var(--accent-weak)" : "transparent", color: outputFormat === f ? "var(--accent)" : "var(--fg-secondary)" }}>
                {f.replace("_", " ").toUpperCase()}
              </button>
            ))}
          </div>
        </div>
      </section>

      <section className="flex items-start gap-2 rounded-md border px-4 py-3" style={{ borderColor: "var(--border-primary)", backgroundColor: "var(--bg-secondary)" }}>
        <ShieldAlert size={16} className="mt-0.5 shrink-0" style={{ color: "var(--accent)" }} />
        <p className="text-xs leading-relaxed" style={{ color: "var(--fg-secondary)" }}>{t("forensics:cleanup.disclaimer")}</p>
      </section>

      <CtaBar
        primary={{
          label_en: "START CLEANUP",
          label_zh: t("forensics:cleanup.submit"),
          disabled: !canSubmit,
          onClick: submit,
          icon: Sparkles,
        }}
      />
    </div>
  );
}
