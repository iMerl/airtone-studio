import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { motion } from "framer-motion";
import { Upload, FolderOpen, CheckCircle2, AudioLines, ScanSearch, ShieldAlert, Sparkles } from "lucide-react";
import { DropZone } from "@/components/common/DropZone";
import { CtaBar } from "@/components/common/CtaBar";
import { useApiKey } from "@/contexts/ApiKeyContext";
import { useToast } from "@/components/ui/toast";
import { FORENSICS_FEATURE_KEYS, type ForensicsMode } from "@airtone/shared";

const QUICK_SET = new Set(["hf_rolloff", "stereo_coherence", "loudness_dynamics", "edge_fade", "container_meta"]);

export function ForensicsCreatePage(): React.ReactElement {
  const { t } = useTranslation(["forensics", "common"]);
  const nav = useNavigate();
  const { fetchWithAuth } = useApiKey();
  const toast = useToast();

  const [file, setFile] = useState<File | null>(null);
  const [uploadKey, setUploadKey] = useState<string | null>(null);
  const [mode, setMode] = useState<ForensicsMode>("full");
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

  const canSubmit = !!uploadKey && !!file && !uploading && !submitting;

  const submit = async () => {
    if (!canSubmit || !file || !uploadKey) return;
    setSubmitting(true);
    try {
      const r = await fetchWithAuth("/api/forensics/detections", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: file.name.replace(/\.[^.]+$/, ""),
          input_object_key: uploadKey,
          payload: { mode },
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

  const visibleFeatures = FORENSICS_FEATURE_KEYS.filter(k => mode === "full" || QUICK_SET.has(k));

  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-6 px-6 py-8 pb-32">
      <header className="flex flex-col gap-1">
        <span className="font-mono text-[10px] uppercase tracking-[0.22em]" style={{ color: "var(--fg-muted)" }}>{t("forensics:create.title_en")}</span>
        <h1 className="text-3xl font-light tracking-tight" style={{ color: "var(--fg-primary)" }}>{t("forensics:create.title_zh")}</h1>
        <p className="text-sm" style={{ color: "var(--fg-secondary)" }}>{t("forensics:create.desc")}</p>
      </header>

      <section className="grid gap-4 md:grid-cols-3">
        <div className="md:col-span-2">
          <DropZone multiple={false} maxSize={500 * 1024 * 1024} onAccepted={onAccepted} accept={["audio/*"]}>
            <div className="flex flex-col items-center gap-3 py-10 text-center">
              <motion.div whileHover={{ scale: 1.02 }} className="rounded-full border p-4" style={{ borderColor: "var(--accent)", backgroundColor: "var(--accent-weak)", color: "var(--accent)" }}>
                <Upload size={32} />
              </motion.div>
              <div>
                <p className="text-lg font-medium" style={{ color: "var(--fg-primary)" }}>{t("forensics:create.upload_title")}</p>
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
          <div className="font-mono text-[10px] uppercase tracking-[0.2em] mb-3" style={{ color: "var(--fg-muted)" }}>MODE</div>
          <div className="space-y-2">
            {(["quick", "full"] as const).map(m => (
              <button key={m} onClick={() => setMode(m)} className="w-full rounded-md border px-3 py-2 text-left"
                style={{
                  borderColor: mode === m ? "var(--accent)" : "var(--border-primary)",
                  backgroundColor: mode === m ? "var(--accent-weak)" : "transparent",
                }}>
                <div className="flex items-center justify-between">
                  <span className="text-sm" style={{ color: mode === m ? "var(--accent)" : "var(--fg-primary)" }}>{t(`forensics:create.mode_${m}`)}</span>
                  {mode === m && <ScanSearch size={14} style={{ color: "var(--accent)" }} />}
                </div>
                <div className="mt-0.5 text-xs" style={{ color: "var(--fg-muted)" }}>{t(`forensics:create.mode_${m}_desc`)}</div>
              </button>
            ))}
          </div>
        </div>
      </section>

      <section className="panel p-5">
        <div className="flex items-center justify-between">
          <div className="label-mono">{t("forensics:create.features_label")}</div>
          <div className="font-mono text-[10px] uppercase tracking-widest" style={{ color: "var(--fg-muted)" }}>{visibleFeatures.length} / {FORENSICS_FEATURE_KEYS.length}</div>
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          {FORENSICS_FEATURE_KEYS.map(k => {
            const on = visibleFeatures.includes(k);
            return (
              <span key={k} className="chip" style={{ opacity: on ? 1 : 0.35, borderColor: on ? "var(--border-accent)" : "var(--border-primary)", color: on ? "var(--fg-primary)" : "var(--fg-muted)" }}>
                {t(`forensics:feature.${k}`)}
              </span>
            );
          })}
        </div>
      </section>

      <section className="flex items-start gap-2 rounded-md border px-4 py-3" style={{ borderColor: "var(--border-primary)", backgroundColor: "var(--bg-secondary)" }}>
        <ShieldAlert size={16} className="mt-0.5 shrink-0" style={{ color: "var(--accent)" }} />
        <p className="text-xs leading-relaxed" style={{ color: "var(--fg-secondary)" }}>{t("forensics:subtitle")}</p>
      </section>

      <CtaBar
        primary={{
          label_en: "RUN DETECTION",
          label_zh: t("forensics:create.submit"),
          disabled: !canSubmit,
          onClick: submit,
          icon: ScanSearch,
        }}
        secondary={{
          label_en: "WATERMARK CLEANUP",
          label_zh: t("forensics:cleanup.title_zh"),
          onClick: () => nav("/forensics/cleanup"),
          icon: Sparkles,
        }}
      />
    </div>
  );
}
