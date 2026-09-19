import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import { motion } from "framer-motion";
import { useTranslation } from "react-i18next";
import { Upload, FolderOpen, AudioLines, CheckCircle2, Sparkles, Drum, Music2, Mic2, Layers, AlertTriangle } from "lucide-react";
import { DropZone } from "@/components/common/DropZone";
import { CollapsibleSection } from "@/components/common/CollapsibleSection";
import { CtaBar } from "@/components/common/CtaBar";
import { useApiKey } from "@/contexts/ApiKeyContext";
import { useToast } from "@/components/ui/toast";
import { useLicense } from "@/contexts/LicenseContext";
import { ACTIVATION_ROUTE } from "@/constants/license";
import { CREATE_STEM_BODY_SCHEMA, STEM_NAMES, type StemName } from "@airtone/shared";

const STEM_OPTIONS: { key: StemName; label_en: string; label_zh: string; icon: typeof Drum }[] = [
  { key: "drums",  label_en: "DRUMS",  label_zh: "鼓组",   icon: Drum },
  { key: "bass",   label_en: "BASS",   label_zh: "贝斯",   icon: AudioLines },
  { key: "other",  label_en: "OTHER",  label_zh: "其他乐器", icon: Music2 },
  { key: "vocals", label_en: "VOCALS", label_zh: "人声",   icon: Mic2 },
];

export function StemCreatePage(): React.ReactElement {
  const { t } = useTranslation(["stem", "common", "presets"]);
  const nav = useNavigate();
  const { fetchWithAuth } = useApiKey();
  const toast = useToast();
  const license = useLicense();

  const [file, setFile] = useState<File | null>(null);
  const [uploadKey, setUploadKey] = useState<string | null>(null);
  const [selectedStems, setSelectedStems] = useState<StemName[]>(["drums", "bass", "other", "vocals"]);

  const licenseStatus = license.info?.status ?? "trial";
  const licenseActive = licenseStatus === "activated" || licenseStatus === "trial";
  const licenseHintText = (() => {
    if (licenseStatus === "activated") return null;
    if (licenseStatus === "trial") return null;
    return "试用已到期，前往【激活】页面凭机器码申请永久免费激活码";
  })();

  const onAccepted = async (files: File[]) => {
    const f = files[0];
    if (!f) return;
    setFile(f);
    try {
      const fd = new FormData();
      fd.append("file", f);
      const r = await fetchWithAuth("/api/stem/upload", { method: "POST", body: fd });
      if (!r.ok) throw new Error(r.statusText);
      const d = await r.json();
      setUploadKey(d.input_object_key);
      toast.success({ title: t("common:toast.success.upload_done"), description: `${f.name} · ${(f.size / 1024 / 1024).toFixed(1)} MB` });
    } catch (e: any) {
      toast.error({ title: t("common:toast.error.upload_failed"), description: e?.message ?? String(e) });
    }
  };

  const toggleStem = (s: StemName) => {
    setSelectedStems(prev => prev.includes(s) ? prev.filter(x => x !== s) : [...prev, s]);
  };

  const canSubmit = !!uploadKey && !!file && selectedStems.length > 0 && licenseActive;

  const submit = async () => {
    try {
      if (!uploadKey || !file) return;
      const b = CREATE_STEM_BODY_SCHEMA.parse({
        title: file.name.replace(/\.[^.]+$/, ""),
        input_object_key: uploadKey,
        output_formats: ["wav_16_44k"],
        payload: { stems: selectedStems },
      });
      const r = await fetchWithAuth("/api/stem/create", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(b),
      });
      if (!r.ok) throw new Error(r.statusText);
      const { taskId } = await r.json();
      toast.success({ title: t("common:toast.success.enqueued") });
      setTimeout(() => nav(`/tasks/${taskId}`, { state: { title: b.title } }), 500);
    } catch (e: any) {
      toast.error({ title: t("common:toast.error.create_failed"), description: e?.message ?? String(e) });
    }
  };

  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-6 px-6 py-8 pb-32">
      <header className="flex flex-col gap-1">
        <span className="font-mono text-[10px] uppercase tracking-[0.22em]" style={{ color: "var(--fg-muted)" }}>{t("stem:page_title.en")}</span>
        <h1 className="text-3xl font-light tracking-tight" style={{ color: "var(--fg-primary)" }}>{t("stem:page_title.zh")}</h1>
        <p className="text-sm" style={{ color: "var(--fg-secondary)" }}>{t("stem:subtitle")}</p>
      </header>

      <CollapsibleSection defaultOpen title_en={t("stem:section.input.title_en")} title_zh={t("stem:section.input.title_zh")} step={1} accent={!file} ok={!!file}>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <div className="md:col-span-2">
            <DropZone multiple={false} maxSize={500 * 1024 * 1024} onAccepted={onAccepted} accept={["audio/*"]}>
              <div className="flex flex-col items-center gap-3 py-10 text-center">
                <motion.div whileHover={{ scale: 1.02 }} className="rounded-full border p-4" style={{ borderColor: "var(--accent)", backgroundColor: "var(--accent-weak)", color: "var(--accent)" }}>
                  <Upload size={32} />
                </motion.div>
                <div>
                  <p className="text-lg font-medium" style={{ color: "var(--fg-primary)" }}>{t("stem:section.input.drop_title", "拖拽文件到这里")}</p>
                  <p className="mt-1 text-sm" style={{ color: "var(--fg-secondary)" }}>{t("stem:section.input.drop_subtitle", "支持 MP3 / WAV / FLAC / AAC · 单文件 ≤ 500MB")}</p>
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
                  <div className="font-mono text-[10px] uppercase tracking-widest" style={{ color: "var(--fg-muted)" }}>{(file.size / 1024 / 1024).toFixed(1)} MB · {t("common:format.uploaded")}</div>
                </div>
                <CheckCircle2 style={{ color: "var(--success)" }} size={18} />
              </motion.div>
            )}
          </div>
          <div className="rounded-md border p-4" style={{ borderColor: "var(--border-primary)", backgroundColor: "var(--bg-secondary)" }}>
            <div className="font-mono text-[10px] uppercase tracking-[0.2em] mb-3" style={{ color: "var(--fg-muted)" }}>{t("stem:section.input.tips_en")}</div>
            <ul className="space-y-2 text-sm" style={{ color: "var(--fg-secondary)" }}>
              <li className="flex gap-2"><Sparkles size={14} className="mt-0.5 shrink-0" style={{ color: "var(--accent)" }} />{t("stem:section.input.tip_lossless")}</li>
              <li className="flex gap-2"><Layers size={14} className="mt-0.5 shrink-0" style={{ color: "var(--accent)" }} />{t("stem:section.input.tip_length")}</li>
              <li className="flex gap-2"><Music2 size={14} className="mt-0.5 shrink-0" style={{ color: "var(--accent)" }} />{t("stem:section.input.tip_formats")}</li>
            </ul>
          </div>
        </div>
      </CollapsibleSection>

      <CollapsibleSection defaultOpen title_en="SELECT STEMS" title_zh="选择分离音轨" step={2} ok={selectedStems.length > 0}>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {STEM_OPTIONS.map(o => {
            const active = selectedStems.includes(o.key);
            return (
              <button key={o.key} onClick={() => toggleStem(o.key)}
                className="flex flex-col items-center gap-2 rounded-md border px-3 py-5 transition-all"
                style={{
                  borderColor: active ? "var(--accent)" : "var(--border-primary)",
                  backgroundColor: active ? "var(--accent-weak)" : "var(--bg-secondary)",
                  boxShadow: active ? "var(--glow)" : "none",
                }}>
                <o.icon size={24} style={{ color: active ? "var(--accent)" : "var(--fg-muted)" }} />
                <div className="text-sm font-medium" style={{ color: active ? "var(--fg-primary)" : "var(--fg-secondary)" }}>{o.label_zh}</div>
                <div className="font-mono text-[9px] uppercase tracking-widest" style={{ color: "var(--fg-muted)" }}>{o.label_en}</div>
              </button>
            );
          })}
        </div>
      </CollapsibleSection>

      <CtaBar
        primary={{ label_en: t("stem:btn.start", { lng: "en" }), label_zh: t("stem:btn.start", { lng: "zh" }), disabled: !canSubmit, onClick: submit, icon: Sparkles }}
        secondary={{ label_en: "CLEAR", label_zh: "清空选择", onClick: () => setSelectedStems([]), icon: Layers, disabled: selectedStems.length === 0 }}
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
    </div>
  );
}
