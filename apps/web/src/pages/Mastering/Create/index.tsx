import React, { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import { AudioLines, Upload, FolderOpen, Sparkles, PlayCircle, CheckCircle2, Waves, CircuitBoard, Droplets, ThermometerSun, Grid3x3, Loader2, Trash2, XCircle } from "lucide-react";
import { DropZone } from "@/components/common/DropZone";
import { PresetCard, type PresetKind } from "@/components/common/PresetCard";
import { CollapsibleSection } from "@/components/common/CollapsibleSection";
import { SliderWithNumber } from "@/components/common/SliderWithNumber";
import { UniversalDeliveryPanel } from "@/components/common/UniversalDeliveryPanel";
import { CtaBar } from "@/components/common/CtaBar";
import { useApiKey } from "@/contexts/ApiKeyContext";
import { useToast } from "@/components/ui/toast";
import {
  SMART_MASTERING_PAYLOAD_SCHEMA, AEROTONE_PAYLOAD_SCHEMA, UNIVERSAL_MASTER_SPEC,
  CREATE_MASTERING_BODY_SCHEMA, CREATE_AEROTONE_BODY_SCHEMA, buildAeroTonePayload,
  buildMasteringPayload, MASTERING_PRESET_LIST, MASTERING_PRESET_META, AEROTONE_PRESET_LIST,
  type SmartMasteringPayload, type AeroTonePayload, type AeroTonePreset, type MasteringPreset,
} from "@airtone/shared";

type UploadStatus = "uploading" | "ready" | "error";
type UploadItem = {
  id: string;
  file: File;
  key: string | null;
  status: UploadStatus;
  error?: string;
};

const newUploadId = () => `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

export function MasteringCreatePage({ aerotone = false }: { aerotone?: boolean }): React.ReactElement {
  const { t } = useTranslation(["mastering", "common", "presets"]);
  const nav = useNavigate();
  const { fetchWithAuth } = useApiKey();
  const toast = useToast();

  const [items, setItems] = useState<UploadItem[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [presetKey, setPresetKey] = useState<string>(aerotone ? "default_clarity" : "default");

  const MASTERING_PRESETS: PresetKind[] = useMemo(() => MASTERING_PRESET_META.map(m => ({
    key: m.key,
    label_en: t(`presets:mastering.${m.key}.label_en`),
    label_zh: t(`presets:mastering.${m.key}.label_zh`),
    description: t(`presets:mastering.${m.key}.description`),
    accent: m.accent,
  })), [t]);

  const AEROTONE_PRESETS: PresetKind[] = useMemo(() => [
    { key: "default_clarity", label_en: t("presets:aerotone.default_clarity.label_en"), label_zh: t("presets:aerotone.default_clarity.label_zh"), description: t("presets:aerotone.default_clarity.description"), accent: true },
    { key: "warm_retro",      label_en: t("presets:aerotone.warm_retro.label_en"),      label_zh: t("presets:aerotone.warm_retro.label_zh"),      description: t("presets:aerotone.warm_retro.description") },
    { key: "modern_mid",      label_en: t("presets:aerotone.modern_mid.label_en"),      label_zh: t("presets:aerotone.modern_mid.label_zh"),      description: t("presets:aerotone.modern_mid.description") },
    { key: "bass_focus",      label_en: t("presets:aerotone.bass_focus.label_en"),      label_zh: t("presets:aerotone.bass_focus.label_zh"),      description: t("presets:aerotone.bass_focus.description") },
    { key: "vocal_lucidity",  label_en: t("presets:aerotone.vocal_lucidity.label_en"),  label_zh: t("presets:aerotone.vocal_lucidity.label_zh"),  description: t("presets:aerotone.vocal_lucidity.description") },
    { key: "broadcast_smart", label_en: t("presets:aerotone.broadcast_smart.label_en"), label_zh: t("presets:aerotone.broadcast_smart.label_zh"), description: t("presets:aerotone.broadcast_smart.description") },
  ], [t]);

  const presets = aerotone ? AEROTONE_PRESETS : MASTERING_PRESETS;
  const title_en = aerotone ? t("mastering:title.aerotone_en") : t("mastering:title.mastering_en");
  const title_zh = aerotone ? t("mastering:title.aerotone_zh") : t("mastering:title.mastering_zh");
  const subtitle = aerotone ? t("mastering:subtitle.aerotone") : t("mastering:subtitle.mastering");

  const [mPayload, setMPayload] = useState<SmartMasteringPayload>(() => {
    const preset: MasteringPreset = (MASTERING_PRESET_LIST as readonly string[]).includes(presetKey)
      ? (presetKey as MasteringPreset)
      : "default";
    return buildMasteringPayload(preset, {
      target_lufs: UNIVERSAL_MASTER_SPEC.target_lufs,
      ceiling_db: UNIVERSAL_MASTER_SPEC.ceiling_db,
    });
  });
  const aeroDefaults = useMemo<AeroTonePayload>(() => {
    const presetKeySanitized: AeroTonePreset = (AEROTONE_PRESET_LIST as readonly string[]).includes(presetKey)
      ? (presetKey as AeroTonePreset)
      : "default_clarity";
    try {
      return buildAeroTonePayload(presetKeySanitized);
    } catch {
      return buildAeroTonePayload("default_clarity");
    }
  }, [presetKey]);
  const [aPayload, setAPayload] = useState<AeroTonePayload>(aeroDefaults);

  React.useEffect(() => {
    setPresetKey(aerotone ? "default_clarity" : "default");
    setItems([]);
    setSubmitting(false);
    if (aerotone) setAPayload(buildAeroTonePayload("default_clarity"));
    else setMPayload(buildMasteringPayload("default", {
      target_lufs: UNIVERSAL_MASTER_SPEC.target_lufs,
      ceiling_db: UNIVERSAL_MASTER_SPEC.ceiling_db,
    }));
  }, [aerotone]);

  React.useEffect(() => {
    if (aerotone) {
      setAPayload(aeroDefaults);
      return;
    }
    const preset: MasteringPreset = (MASTERING_PRESET_LIST as readonly string[]).includes(presetKey)
      ? (presetKey as MasteringPreset)
      : "default";
    setMPayload(prev => buildMasteringPayload(preset, {
      target_lufs: UNIVERSAL_MASTER_SPEC.target_lufs,
      ceiling_db: UNIVERSAL_MASTER_SPEC.ceiling_db,
      enable_sheet_music: prev.enable_sheet_music ?? false,
    }));
  }, [presetKey, aerotone, aeroDefaults]);

  const uploadOne = async (item: UploadItem): Promise<boolean> => {
    try {
      const fd = new FormData(); fd.append("file", item.file);
      const r = await fetchWithAuth(aerotone ? "/api/aerotone/upload" : "/api/smart-mastering/upload", { method: "POST", body: fd });
      if (!r.ok) throw new Error(r.statusText);
      const d = await r.json();
      setItems(prev => prev.map(it => it.id === item.id ? { ...it, key: d.input_object_key, status: "ready", error: undefined } : it));
      return true;
    } catch (e: any) {
      const msg = e?.message ?? String(e);
      setItems(prev => prev.map(it => it.id === item.id ? { ...it, status: "error", error: msg } : it));
      toast.error({ title: t("common:toast.error.upload_failed"), description: `${item.file.name} · ${msg}` });
      return false;
    }
  };

  const onAccepted = async (files: File[]) => {
    const added: UploadItem[] = files
      .filter(f => !items.some(it => it.file.name === f.name && it.file.size === f.size && it.file.lastModified === f.lastModified))
      .map(f => ({ id: newUploadId(), file: f, key: null, status: "uploading" as const }));
    if (!added.length) return;
    setItems(prev => [...prev, ...added]);
    let okCount = 0;
    for (const it of added) {
      if (await uploadOne(it)) okCount += 1;
    }
    if (okCount > 0) {
      toast.success({ title: t("common:toast.success.upload_done"), description: `${okCount} / ${added.length}` });
    }
  };

  const removeItem = (id: string) => setItems(prev => prev.filter(it => it.id !== id));

  const canSubmit = items.length > 0 && items.every(it => it.status === "ready") && !submitting;

  const submit = async () => {
    if (!canSubmit) return;
    const ready = items.filter((it): it is UploadItem & { key: string } => it.status === "ready" && !!it.key);
    if (!ready.length) return;
    setSubmitting(true);
    try {
      const created: { taskId: string; title: string }[] = [];
      for (const it of ready) {
        const title = it.file.name.replace(/\.[^.]+$/, "");
        if (aerotone) {
          const b = CREATE_AEROTONE_BODY_SCHEMA.safeParse({
            title, input_object_key: it.key,
            output_formats: ["wav_16_44k", "mp3_320"], payload: aPayload, stats_enable: true,
          });
          if (!b.success) throw new Error(`${it.file.name}: ${b.error.errors[0]?.message ?? "invalid payload"}`);
          const r = await fetchWithAuth("/api/aerotone/create", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(b.data) });
          if (!r.ok) throw new Error(`${it.file.name}: ${r.statusText}`);
          const { taskId } = await r.json();
          created.push({ taskId, title: b.data.title });
        } else {
          const b = CREATE_MASTERING_BODY_SCHEMA.safeParse({
            title, input_object_key: it.key,
            output_formats: ["wav_16_44k", "mp3_320"], payload: mPayload,
          });
          if (!b.success) throw new Error(`${it.file.name}: ${b.error.errors[0]?.message ?? "invalid payload"}`);
          const r = await fetchWithAuth("/api/smart-mastering/create", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(b.data) });
          if (!r.ok) throw new Error(`${it.file.name}: ${r.statusText}`);
          const { taskId } = await r.json();
          created.push({ taskId, title: b.data.title });
        }
      }
      toast.success({
        title: t("common:toast.success.enqueued"),
        description: created.length === 1 ? created[0]?.title : t("mastering:section.input.batch_enqueued", { n: created.length }),
      });
      const first = created[0];
      if (created.length === 1 && first) {
        setTimeout(() => nav(aerotone ? `/tasks/${first.taskId}` : `/mastering/tasks/${first.taskId}`, { state: { title: first.title } }), 500);
      } else {
        setTimeout(() => nav("/mastering/tasks"), 500);
      }
    } catch (e: any) {
      toast.error({ title: t("common:toast.error.create_failed"), description: e?.message ?? String(e) });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-6 px-6 py-8 pb-32">
      <header className="flex flex-col gap-1">
        <span className="font-mono text-[10px] uppercase tracking-[0.22em] text-muted" style={{ color: "var(--fg-muted)" }}>{title_en}</span>
        <h1 className="text-3xl font-light tracking-tight" style={{ color: "var(--fg-primary)" }}>{title_zh}</h1>
        <p className="text-sm" style={{ color: "var(--fg-secondary)" }}>{subtitle}</p>
      </header>

      <CollapsibleSection defaultOpen title_en={t("mastering:section.input.title_en")} title_zh={t("mastering:section.input.title_zh")} step={1} accent={items.length === 0} ok={items.length > 0 && items.every(it => it.status === "ready")}>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <div className="md:col-span-2">
            <DropZone multiple maxSize={500 * 1024 * 1024} onAccepted={onAccepted} accept={["audio/*"]}>
              <div className="flex flex-col items-center gap-3 py-10 text-center">
                <motion.div whileHover={{ scale: 1.02 }} className="rounded-full border p-4" style={{ borderColor: "var(--accent)", backgroundColor: "var(--accent-weak)", color: "var(--accent)" }}>
                  <Upload size={32} />
                </motion.div>
                <div>
                  <p className="text-lg font-medium" style={{ color: "var(--fg-primary)" }}>{t("mastering:section.input.drop_title")}</p>
                  <p className="mt-1 text-sm" style={{ color: "var(--fg-secondary)" }}>{t("mastering:section.input.drop_subtitle")}</p>
                </div>
                <div className="inline-flex items-center gap-2 rounded-md border px-4 py-2 text-sm hover:border-[var(--accent)] hover:text-[var(--accent)]"
                  style={{ borderColor: "var(--border-primary)", backgroundColor: "var(--bg-secondary)", color: "var(--fg-secondary)" }}>
                  <FolderOpen size={16} /> {t("common:btn.browse_files")}
                </div>
              </div>
            </DropZone>
            {items.length > 0 && (
              <div className="mt-3 flex items-center justify-between px-1">
                <span className="label-mono">{t("mastering:section.input.files_title")}</span>
                <span className="font-mono text-[10px] uppercase tracking-widest" style={{ color: "var(--fg-muted)" }}>
                  {t("mastering:section.input.files_count", {
                    n: items.length,
                    size: (items.reduce((s, it) => s + it.file.size, 0) / 1024 / 1024).toFixed(1),
                  })}
                </span>
              </div>
            )}
            <div className="mt-2 space-y-2">
              <AnimatePresence initial={false}>
                {items.map(it => (
                  <motion.div key={it.id} layout initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, height: 0, marginTop: 0 }}
                    className="flex items-center gap-3 overflow-hidden rounded-md border px-4 py-2.5"
                    style={{ borderColor: it.status === "error" ? "var(--error)" : "var(--border-primary)", backgroundColor: "var(--bg-secondary)" }}>
                    <AudioLines size={18} style={{ color: it.status === "error" ? "var(--error)" : "var(--accent)" }} />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-medium" style={{ color: "var(--fg-primary)" }}>{it.file.name}</div>
                      <div className="font-mono text-[10px] uppercase tracking-widest" style={{ color: it.status === "error" ? "var(--error)" : "var(--fg-muted)" }}>
                        {(it.file.size / 1024 / 1024).toFixed(1)} MB · {it.status === "uploading"
                          ? t("mastering:section.input.status_uploading")
                          : it.status === "ready"
                            ? t("common:format.uploaded")
                            : `${t("mastering:section.input.status_error")}${it.error ? ` · ${it.error}` : ""}`}
                      </div>
                    </div>
                    {it.status === "uploading"
                      ? <Loader2 size={16} className="shrink-0 animate-spin" style={{ color: "var(--fg-muted)" }} />
                      : it.status === "ready"
                        ? <CheckCircle2 size={16} className="shrink-0" style={{ color: "var(--success)" }} />
                        : <XCircle size={16} className="shrink-0" style={{ color: "var(--error)" }} />}
                    <button type="button" onClick={() => removeItem(it.id)} title={t("mastering:section.input.remove")}
                      className="shrink-0 rounded-md border p-1.5 transition-colors hover:border-[var(--error)] hover:text-[var(--error)]"
                      style={{ borderColor: "var(--border-primary)", color: "var(--fg-muted)" }}>
                      <Trash2 size={14} />
                    </button>
                  </motion.div>
                ))}
              </AnimatePresence>
            </div>
          </div>
          <div className="rounded-md border p-4" style={{ borderColor: "var(--border-primary)", backgroundColor: "var(--bg-secondary)" }}>
            <div className="font-mono text-[10px] uppercase tracking-[0.2em] mb-3" style={{ color: "var(--fg-muted)" }}>{t("mastering:section.input.tips_en")}</div>
            <ul className="space-y-2 text-sm" style={{ color: "var(--fg-secondary)" }}>
              <li className="flex gap-2"><PlayCircle size={14} className="mt-0.5 shrink-0" style={{ color: "var(--accent)" }} />{t("mastering:section.input.tip_source")}</li>
              <li className="flex gap-2"><Sparkles size={14} className="mt-0.5 shrink-0" style={{ color: "var(--accent)" }} />{t("mastering:section.input.tip_platform")}</li>
              {aerotone && <li className="flex gap-2"><CircuitBoard size={14} className="mt-0.5 shrink-0" style={{ color: "var(--accent)" }} />{t("mastering:section.input.tip_chain")}</li>}
            </ul>
          </div>
        </div>
      </CollapsibleSection>

      <CollapsibleSection defaultOpen title_en={t("mastering:section.preset.title_en")} title_zh={aerotone ? t("mastering:section.preset.title_zh_aerotone") : t("mastering:section.preset.title_zh_mastering")} step={2}>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {presets.map(p => (
            <PresetCard key={p.key} kind={p} active={presetKey === p.key}
              onClick={() => setPresetKey(p.key)} />
          ))}
        </div>
      </CollapsibleSection>

      {aerotone ? (
        <AeroToneParamsBlock payload={aPayload} setPayload={setAPayload} t={t} />
      ) : (
        <MasteringParamsBlock payload={mPayload} setPayload={setMPayload} t={t} />
      )}

      <CtaBar
        primary={{ label_en: aerotone ? t("mastering:btn.start_aerotone_en") : t("mastering:btn.start_mastering_en"), label_zh: aerotone ? t("common:btn.start_aerotone") : t("common:btn.start_mastering"), disabled: !canSubmit, onClick: submit, icon: Sparkles }}
        secondary={{ label_en: t("mastering:btn.save_template_en"), label_zh: t("common:btn.save_template"), onClick: () => toast.info({ title: t("common:toast.info.template_save_hint") }), icon: Grid3x3, disabled: false }}
      />
    </div>
  );
}

function MasteringParamsBlock({ payload, setPayload, t }: {
  payload: SmartMasteringPayload;
  setPayload: (p: SmartMasteringPayload) => void;
  t: any;
}) {
  const patch = (p: Partial<SmartMasteringPayload>) => {
    const r = SMART_MASTERING_PAYLOAD_SCHEMA.safeParse({ ...payload, ...p });
    if (r.success) setPayload(r.data);
  };
  return (
    <CollapsibleSection title_en={t("mastering:section.mastering_params.title_en")} title_zh={t("mastering:section.mastering_params.title_zh")} step={3} defaultOpen={false}>
      <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
        <UniversalDeliveryPanel className="md:col-span-2" />
        <SliderWithNumber label_en={t("mastering:label.air_db.en")} label_zh={t("mastering:label.air_db.zh")} value={payload.air_db} min={0} max={5} step={0.1} onCommit={v => patch({ air_db: v })} unit="dB" />
        <SliderWithNumber label_en={t("mastering:label.dynamic_amount.en")} label_zh={t("mastering:label.dynamic_amount.zh")} value={payload.dynamic_amount} min={0} max={100} step={1} onCommit={v => patch({ dynamic_amount: v })} unit="%" />
        <SliderWithNumber label_en={t("mastering:label.makeup_gain_db.en")} label_zh={t("mastering:label.makeup_gain_db.zh")} value={payload.makeup_gain_db} min={0} max={6} step={0.1} onCommit={v => patch({ makeup_gain_db: v })} unit="dB" />
        <SliderWithNumber label_en={t("mastering:label.eq_high_shelf_db.en")} label_zh={t("mastering:label.eq_high_shelf_db.zh")} value={payload.eq_high_shelf_db} min={-6} max={6} step={0.5} onCommit={v => patch({ eq_high_shelf_db: v })} unit="dB" />
        <SliderWithNumber label_en={t("mastering:label.eq_mid_peak_db.en")} label_zh={t("mastering:label.eq_mid_peak_db.zh")} value={payload.eq_mid_peak_db} min={-6} max={6} step={0.5} onCommit={v => patch({ eq_mid_peak_db: v })} unit="dB" />
        <SliderWithNumber label_en={t("mastering:label.eq_low_shelf_db.en")} label_zh={t("mastering:label.eq_low_shelf_db.zh")} value={payload.eq_low_shelf_db} min={-6} max={6} step={0.5} onCommit={v => patch({ eq_low_shelf_db: v })} unit="dB" />
        <SwitchRow label_en={t("mastering:label.enable_deesser.en")} label_zh={t("mastering:label.enable_deesser.zh")} desc={t("mastering:label.enable_deesser_desc")} value={payload.enable_deesser} onToggle={v => patch({ enable_deesser: v })} className="md:col-span-2" />
        <SwitchRow label_en={t("mastering:label.enable_sheet_music.en")} label_zh={t("mastering:label.enable_sheet_music.zh")} desc={t("mastering:label.enable_sheet_music_desc")} value={payload.enable_sheet_music} onToggle={v => patch({ enable_sheet_music: v })} className="md:col-span-2" />
      </div>
    </CollapsibleSection>
  );
}

function AeroToneParamsBlock({ payload, setPayload, t }: {
  payload: AeroTonePayload;
  setPayload: (p: AeroTonePayload) => void;
  t: any;
}) {
  const patch = (p: Partial<AeroTonePayload>) => {
    const r = AEROTONE_PAYLOAD_SCHEMA.safeParse({ ...payload, ...p });
    if (r.success) setPayload(r.data);
  };
  return (
    <CollapsibleSection title_en={t("mastering:section.aerotone_params.title_en")} title_zh={t("mastering:section.aerotone_params.title_zh")} step={3} defaultOpen={true}>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <DspChainStep k="01" stepLabel={t("common:label_en.step")} icon={Waves} title_en={t("mastering:chain.filter.en")} title_zh={t("mastering:chain.filter.zh")} description={t("mastering:chain.filter.desc")}>
          <div className="grid grid-cols-2 gap-4">
            <SliderWithNumber label_en={t("mastering:chain.filter.hp.en")} label_zh={t("mastering:chain.filter.hp.zh")} value={payload.hp_hz} min={0} max={8000} step={10} onCommit={v => patch({ hp_hz: v })} unit="Hz" />
            <SliderWithNumber label_en={t("mastering:chain.filter.lp.en")}  label_zh={t("mastering:chain.filter.lp.zh")} value={payload.lp_hz} min={4000} max={20000} step={10} onCommit={v => patch({ lp_hz: v })} unit="Hz" />
          </div>
        </DspChainStep>
        <DspChainStep k="02" stepLabel={t("common:label_en.step")} icon={ThermometerSun} title_en={t("mastering:chain.distortion.en")} title_zh={t("mastering:chain.distortion.zh")} description={t("mastering:chain.distortion.desc")}>
          <div className="grid grid-cols-1 gap-4">
            <RadioGroup value={payload.distortion_mode} options={[
              { key: "tape", label: t("mastering:chain.distortion.mode.tape") }, { key: "tube", label: t("mastering:chain.distortion.mode.tube") },
              { key: "diode", label: t("mastering:chain.distortion.mode.diode") }, { key: "none", label: t("mastering:chain.distortion.mode.none") },
            ]} onChange={v => patch({ distortion_mode: v as any })} />
            <SliderWithNumber label_en={t("mastering:chain.distortion.amount.en")} label_zh={t("mastering:chain.distortion.amount.zh")} value={payload.distortion_amount} min={0} max={100} step={1} onCommit={v => patch({ distortion_amount: v })} unit="%" />
          </div>
        </DspChainStep>
        <DspChainStep k="03" stepLabel={t("common:label_en.step")} icon={CircuitBoard} title_en={t("mastering:chain.chorus.en")} title_zh={t("mastering:chain.chorus.zh")} description={t("mastering:chain.chorus.desc")}>
          <div className="grid grid-cols-1 gap-4">
            <RadioGroup value={payload.chorus_mode} options={[
              { key: "chorus", label: t("mastering:chain.chorus.mode.chorus") }, { key: "flanger", label: t("mastering:chain.chorus.mode.flanger") }, { key: "none", label: t("mastering:chain.chorus.mode.none") },
            ]} onChange={v => patch({ chorus_mode: v as any })} />
            <div className="grid grid-cols-2 gap-4">
              <SliderWithNumber label_en={t("mastering:chain.chorus.rate.en")} label_zh={t("mastering:chain.chorus.rate.zh")} value={payload.chorus_rate_hz} min={0.05} max={5} step={0.01} onCommit={v => patch({ chorus_rate_hz: v })} unit="Hz" />
              <SliderWithNumber label_en={t("mastering:chain.chorus.depth.en")} label_zh={t("mastering:chain.chorus.depth.zh")} value={payload.chorus_depth_pct} min={0} max={100} step={1} onCommit={v => patch({ chorus_depth_pct: v })} unit="%" />
            </div>
          </div>
        </DspChainStep>
        <DspChainStep k="04" stepLabel={t("common:label_en.step")} icon={Droplets} title_en={t("mastering:chain.convolve.en")} title_zh={t("mastering:chain.convolve.zh")} description={t("mastering:chain.convolve.desc")}>
          <div className="grid grid-cols-1 gap-4">
            <RadioGroup value={String(payload.ir_asset_id ?? "")} options={[
              { key: "1", label: t("mastering:chain.convolve.ir1") }, { key: "2", label: t("mastering:chain.convolve.ir2") },
              { key: "3", label: t("mastering:chain.convolve.ir3") }, { key: "4", label: t("mastering:chain.convolve.ir4") }, { key: "", label: t("mastering:chain.convolve.none") },
            ]} onChange={v => patch({ ir_asset_id: v ? Number(v) : null })} />
            <SliderWithNumber label_en={t("mastering:chain.convolve.mix.en")} label_zh={t("mastering:chain.convolve.mix.zh")} value={payload.ir_mix} min={0} max={100} step={1} onCommit={v => patch({ ir_mix: v })} unit="%" />
          </div>
        </DspChainStep>
      </div>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 mt-4">
        <DspChainStep k="05" stepLabel={t("common:label_en.step")} icon={AudioLines} title_en={t("mastering:chain.noise.en")} title_zh={t("mastering:chain.noise.zh")} description={t("mastering:chain.noise.desc")}>
          <div className="grid grid-cols-1 gap-4">
            <RadioGroup value={payload.noise_type} options={[
              { key: "tape_hiss", label: t("mastering:chain.noise.type.tape_hiss") },
              { key: "vinyl_crackle", label: t("mastering:chain.noise.type.vinyl_crackle") },
              { key: "room_tone_300ms", label: t("mastering:chain.noise.type.room_tone") },
              { key: "none", label: t("mastering:chain.noise.type.none") },
            ]} onChange={v => patch({ noise_type: v as any })} />
            <SliderWithNumber label_en={t("mastering:chain.noise.gain.en")} label_zh={t("mastering:chain.noise.gain.zh")} value={payload.noise_gain_db} min={-60} max={0} step={1} onCommit={v => patch({ noise_gain_db: v })} unit="dB" />
          </div>
        </DspChainStep>
        <DspChainStep k="06" stepLabel={t("common:label_en.step")} icon={Sparkles} title_en={t("mastering:chain.limit.en")} title_zh={t("mastering:chain.limit.zh")} description={t("mastering:chain.limit.desc")}>
          <div className="grid grid-cols-2 gap-4">
            <SliderWithNumber label_en={t("mastering:chain.limit.ceiling.en")} label_zh={t("mastering:chain.limit.ceiling.zh")} value={payload.alimiter_ceiling_db} min={-2} max={0} step={0.1} onCommit={v => patch({ alimiter_ceiling_db: v })} unit="dB" />
            <SliderWithNumber label_en={t("mastering:chain.limit.release.en")} label_zh={t("mastering:chain.limit.release.zh")} value={payload.alimiter_release_ms} min={1} max={2000} step={1} onCommit={v => patch({ alimiter_release_ms: v })} unit="ms" />
          </div>
        </DspChainStep>
      </div>
    </CollapsibleSection>
  );
}

function DspChainStep({ k, stepLabel = "STEP", icon: Icon, title_en, title_zh, description, children }: any) {
  return (
    <div className="panel p-4">
      <div className="flex items-start gap-3 mb-3">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border" style={{ borderColor: "var(--accent)", backgroundColor: "var(--accent-weak)", color: "var(--accent)" }}>
          <Icon size={16} />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="chip chip-accent">{stepLabel} {k}</span>
            <span className="label-mono">{title_en}</span>
          </div>
          <div className="text-sm mt-0.5 font-medium" style={{ color: "var(--fg-primary)" }}>{title_zh}</div>
          <p className="text-xs mt-0.5" style={{ color: "var(--fg-secondary)" }}>{description}</p>
        </div>
      </div>
      {children}
    </div>
  );
}

function RadioGroup({ value, options, onChange }: { value: string; options: { key: string; label: string }[]; onChange: (v: string) => void }) {
  return (
    <div className="grid grid-cols-2 gap-2">
      {options.map(o => {
        const active = value === o.key;
        return (
          <button key={o.key} onClick={() => onChange(o.key)}
            className="text-left rounded-md border px-3 py-2 transition-all"
            style={{
              borderColor: active ? "var(--accent)" : "var(--border-primary)",
              backgroundColor: active ? "var(--accent-weak)" : "var(--bg-secondary)",
              boxShadow: active ? "var(--glow)" : "none",
            }}>
            <div className="text-xs" style={{ color: active ? "var(--accent)" : "var(--fg-secondary)" }}>{o.label}</div>
          </button>
        );
      })}
    </div>
  );
}

function SwitchRow({ label_en, label_zh, desc, value, onToggle, className }: {
  label_en: string; label_zh: string; desc?: string; value: boolean; onToggle: (v: boolean) => void; className?: string;
}) {
  return (
    <div className={["flex items-center justify-between rounded-md border px-4 py-3", className ?? ""].join(" ")}
      style={{ borderColor: "var(--border-primary)", backgroundColor: "var(--bg-primary)" }}>
      <div className="min-w-0 pr-4">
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
