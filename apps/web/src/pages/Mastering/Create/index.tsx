import React, { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import { AudioLines, Upload, FolderOpen, Sparkles, PlayCircle, CheckCircle2, Waves, CircuitBoard, Droplets, ThermometerSun, Grid3x3, AlertTriangle } from "lucide-react";
import { DropZone } from "@/components/common/DropZone";
import { PresetCard, type PresetKind } from "@/components/common/PresetCard";
import { CollapsibleSection } from "@/components/common/CollapsibleSection";
import { SliderWithNumber } from "@/components/common/SliderWithNumber";
import { PlatformTargetSwitcher } from "@/components/common/PlatformTargetSwitcher";
import { CtaBar } from "@/components/common/CtaBar";
import { useApiKey } from "@/contexts/ApiKeyContext";
import { useToast } from "@/components/ui/toast";
import { useLicense } from "@/contexts/LicenseContext";
import { ACTIVATION_ROUTE } from "@/constants/license";
import {
  SMART_MASTERING_PAYLOAD_SCHEMA, AEROTONE_PAYLOAD_SCHEMA, MASTERING_PLATFORM_TARGETS,
  CREATE_MASTERING_BODY_SCHEMA, CREATE_AEROTONE_BODY_SCHEMA, buildAeroTonePayload,
  MASTERING_PRESET_LIST, AEROTONE_PRESET_LIST,
  type SmartMasteringPayload, type AeroTonePayload, type AeroTonePreset, type MasteringPlatformKey,
} from "@airtone/shared";

const MASTERING_PRESETS: PresetKind[] = [
  { key: "default",       label_en: "DEFAULT",      label_zh: "默认均衡", description: "全能平衡；流媒体发行首选", accent: true },
  { key: "pop_bright",    label_en: "POP BRIGHT",   label_zh: "流行亮眼", description: "高频提亮、人声靠前" },
  { key: "hiphop_punch",  label_en: "HIPHOP PUNCH", label_zh: "嘻哈重击", description: "低频扎实、动态收束" },
  { key: "warm_vintage",  label_en: "WARM VINTAGE", label_zh: "温暖复古", description: "磁带模拟、中频饱满" },
  { key: "vocal_focus",   label_en: "VOCAL FOCUS",  label_zh: "人声优先", description: "播客/有声书场景" },
  { key: "punch_drums",   label_en: "PUNCH DRUMS",  label_zh: "鼓点冲击", description: "EDM / 电子舞曲" },
];

const AEROTONE_PRESETS: PresetKind[] = [
  { key: "default_clarity", label_en: "DEFAULT CLARITY", label_zh: "清晰通透", description: "人声/对白清晰度提升首选", accent: true },
  { key: "warm_retro",      label_en: "WARM RETRO",      label_zh: "温暖复古", description: "磁带嘶声 + 胆管失真" },
  { key: "modern_mid",      label_en: "MODERN MID",      label_zh: "现代中频", description: "R&B / 流行主音色" },
  { key: "bass_focus",      label_en: "BASS FOCUS",      label_zh: "低频饱满", description: "Hip-Hop / Trap 重击底鼓" },
  { key: "vocal_lucidity",  label_en: "VOCAL LUCIDITY",  label_zh: "人声透澈", description: "播客 / 旁白专业级" },
  { key: "broadcast_smart", label_en: "BROADCAST",       label_zh: "广电标准", description: "EBU R128 响度 + 去痕" },
];

export function MasteringCreatePage({ aerotone = false }: { aerotone?: boolean }): React.ReactElement {
  const nav = useNavigate();
  const { fetchWithAuth } = useApiKey();
  const toast = useToast();
  const license = useLicense();

  const [file, setFile] = useState<File | null>(null);
  const [uploadKey, setUploadKey] = useState<string | null>(null);
  const [presetKey, setPresetKey] = useState<string>(aerotone ? "default_clarity" : "default");
  const [platform, setPlatform] = useState<MasteringPlatformKey>("spotify");

  const licenseStatus = license.info?.status ?? "trial";
  const licenseActive = licenseStatus === "activated" || licenseStatus === "trial";
  const licenseHintText = (() => {
    if (licenseStatus === "activated") return null;
    if (licenseStatus === "trial") return null;
    return "试用已到期，前往【激活】页面凭机器码申请永久免费激活码";
  })();

  const presets = aerotone ? AEROTONE_PRESETS : MASTERING_PRESETS;
  const title_en = aerotone ? "AEROTONE · 6 DSP CHAIN" : "SMART MASTERING · 智能母带";
  const title_zh = aerotone ? "物理音色增强 · CREATE" : "智能母带 · CREATE";
  const subtitle = aerotone
    ? "上传干声/乐器 → 选择风格 + IR 脉冲响应 → 6 级 DSP 链处理，结果保留物理模拟去痕元数据擦除"
    : "上传音频 → 选择风格 + 目标平台 → 一键母带，达标流媒体发行响度";

  const platformTarget = useMemo(() =>
    MASTERING_PLATFORM_TARGETS.find(t => t.key === platform) ?? MASTERING_PLATFORM_TARGETS[0], [platform]);

  const masteringPayload: SmartMasteringPayload = useMemo(() => {
    const raw = {
      preset: (MASTERING_PRESET_LIST as readonly string[]).includes(presetKey)
        ? (presetKey as SmartMasteringPayload["preset"])
        : "default",
      target_lufs: platformTarget.target_lufs,
      ceiling_db: platformTarget.ceiling,
    };
    const r = SMART_MASTERING_PAYLOAD_SCHEMA.safeParse(raw);
    return r.success ? r.data : SMART_MASTERING_PAYLOAD_SCHEMA.parse({});
  }, [presetKey, platformTarget]);

  const [mPayload, setMPayload] = useState<SmartMasteringPayload>(masteringPayload);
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
    setPlatform("spotify");
    setFile(null);
    setUploadKey(null);
    if (aerotone) setAPayload(buildAeroTonePayload("default_clarity"));
    else setMPayload(SMART_MASTERING_PAYLOAD_SCHEMA.parse({}));
  }, [aerotone]);

  React.useEffect(() => {
    if (aerotone) {
      setAPayload(aeroDefaults);
      return;
    }
    const raw = {
      preset: (MASTERING_PRESET_LIST as readonly string[]).includes(presetKey)
        ? (presetKey as SmartMasteringPayload["preset"])
        : "default",
      target_lufs: platformTarget.target_lufs,
      ceiling_db: platformTarget.ceiling,
    };
    const r = SMART_MASTERING_PAYLOAD_SCHEMA.safeParse(raw);
    setMPayload(prev => r.success ? SMART_MASTERING_PAYLOAD_SCHEMA.parse({ ...prev, ...r.data }) : SMART_MASTERING_PAYLOAD_SCHEMA.parse({}));
  }, [presetKey, platformTarget, aerotone, aeroDefaults]);

  const onAccepted = async (files: File[]) => {
    const f = files[0]; if (!f) return;
    setFile(f);
    try {
      const fd = new FormData(); fd.append("file", f);
      const r = await fetchWithAuth(aerotone ? "/api/aerotone/upload" : "/api/smart-mastering/upload", { method: "POST", body: fd });
      if (!r.ok) throw new Error(r.statusText);
      const d = await r.json();
      setUploadKey(d.input_object_key);
      toast.success({ title: "上传完成", description: `${f.name} · ${(f.size / 1024 / 1024).toFixed(1)} MB` });
    } catch (e: any) {
      toast.error({ title: "上传失败", description: e?.message ?? String(e) });
    }
  };

  const canSubmit = !!uploadKey && !!file && licenseActive;

  const submit = async () => {
    try {
      if (!uploadKey || !file) return;
      if (aerotone) {
        const b = CREATE_AEROTONE_BODY_SCHEMA.safeParse({
          title: file.name.replace(/\.[^.]+$/, ""), input_object_key: uploadKey,
          output_formats: ["wav_16_44k", "mp3_320"], payload: aPayload, stats_enable: true,
        });
        if (!b.success) throw new Error(b.error.errors[0]?.message ?? "invalid payload");
        const r = await fetchWithAuth("/api/aerotone/create", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(b.data) });
        if (!r.ok) throw new Error(r.statusText);
        const { taskId } = await r.json();
        toast.success({ title: "已入队处理" });
        setTimeout(() => nav(`/tasks/${taskId}`), 500);
      } else {
        const b = CREATE_MASTERING_BODY_SCHEMA.safeParse({
          title: file.name.replace(/\.[^.]+$/, ""), input_object_key: uploadKey,
          output_formats: ["mp3_320", "wav_16_44k"], payload: mPayload,
        });
        if (!b.success) throw new Error(b.error.errors[0]?.message ?? "invalid payload");
        const r = await fetchWithAuth("/api/smart-mastering/create", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(b.data) });
        if (!r.ok) throw new Error(r.statusText);
        const { taskId } = await r.json();
        toast.success({ title: "已入队处理" });
        setTimeout(() => nav(`/mastering/tasks/${taskId}`), 500);
      }
    } catch (e: any) {
      toast.error({ title: "创建失败", description: e?.message ?? String(e) });
    }
  };

  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-6 px-6 py-8 pb-32">
      <header className="flex flex-col gap-1">
        <span className="font-mono text-[10px] uppercase tracking-[0.22em] text-muted" style={{ color: "var(--fg-muted)" }}>{title_en}</span>
        <h1 className="text-3xl font-light tracking-tight" style={{ color: "var(--fg-primary)" }}>{title_zh}</h1>
        <p className="text-sm" style={{ color: "var(--fg-secondary)" }}>{subtitle}</p>
      </header>

      <CollapsibleSection defaultOpen title_en="INPUT SOURCE" title_zh="音频输入源" step={1} accent={!file} ok={!!file}>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <div className="md:col-span-2">
            <DropZone multiple={false} maxSize={500 * 1024 * 1024} onAccepted={onAccepted} accept={["audio/*"]}>
              <div className="flex flex-col items-center gap-3 py-10 text-center">
                <motion.div whileHover={{ scale: 1.02 }} className="rounded-full border p-4" style={{ borderColor: "var(--accent)", backgroundColor: "var(--accent-weak)", color: "var(--accent)" }}>
                  <Upload size={32} />
                </motion.div>
                <div>
                  <p className="text-lg font-medium" style={{ color: "var(--fg-primary)" }}>拖拽文件到这里</p>
                  <p className="mt-1 text-sm" style={{ color: "var(--fg-secondary)" }}>支持 MP3 / WAV / FLAC / AAC / OGG · 单文件 ≤ 500MB</p>
                </div>
                <div className="inline-flex items-center gap-2 rounded-md border px-4 py-2 text-sm hover:border-[var(--accent)] hover:text-[var(--accent)]"
                  style={{ borderColor: "var(--border-primary)", backgroundColor: "var(--bg-secondary)", color: "var(--fg-secondary)" }}>
                  <FolderOpen size={16} /> 浏览文件
                </div>
              </div>
            </DropZone>
            <AnimatePresence>
              {file && (
                <motion.div initial={{ y: 10, opacity: 0 }} animate={{ y: 0, opacity: 1 }} className="mt-3 flex items-center gap-3 rounded-md border px-4 py-3" style={{ borderColor: "var(--border-primary)", backgroundColor: "var(--bg-secondary)" }}>
                  <AudioLines style={{ color: "var(--accent)" }} size={20} />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-medium" style={{ color: "var(--fg-primary)" }}>{file.name}</div>
                    <div className="font-mono text-[10px] uppercase tracking-widest" style={{ color: "var(--fg-muted)" }}>{(file.size / 1024 / 1024).toFixed(1)} MB · UPLOADED ✓</div>
                  </div>
                  <CheckCircle2 style={{ color: "var(--success)" }} size={18} />
                </motion.div>
              )}
            </AnimatePresence>
          </div>
          <div className="rounded-md border p-4" style={{ borderColor: "var(--border-primary)", backgroundColor: "var(--bg-secondary)" }}>
            <div className="font-mono text-[10px] uppercase tracking-[0.2em] mb-3" style={{ color: "var(--fg-muted)" }}>TIPS · 小贴士</div>
            <ul className="space-y-2 text-sm" style={{ color: "var(--fg-secondary)" }}>
              <li className="flex gap-2"><PlayCircle size={14} className="mt-0.5 shrink-0" style={{ color: "var(--accent)" }} />建议上传 44.1kHz 16bit WAV 源，输出品质最佳</li>
              <li className="flex gap-2"><Sparkles size={14} className="mt-0.5 shrink-0" style={{ color: "var(--accent)" }} />目标平台决定最终 LUFS，发行时请对号入座</li>
              {aerotone && <li className="flex gap-2"><CircuitBoard size={14} className="mt-0.5 shrink-0" style={{ color: "var(--accent)" }} />6 级 DSP 链处理：滤波 → 失真 → 合唱/镶边 → IR 卷积 → 噪声 → 峰值限制</li>}
            </ul>
          </div>
        </div>
      </CollapsibleSection>

      <CollapsibleSection defaultOpen title_en="STYLE PRESETS" title_zh={aerotone ? "AeroTone 风格预设" : "母带风格预设"} step={2}>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {presets.map(p => (
            <PresetCard key={p.key} kind={p} active={presetKey === p.key}
              onClick={() => setPresetKey(p.key)} />
          ))}
        </div>
      </CollapsibleSection>

      {aerotone ? (
        <AeroToneParamsBlock payload={aPayload} setPayload={setAPayload} />
      ) : (
        <MasteringParamsBlock platform={platform} setPlatform={setPlatform} payload={mPayload} setPayload={setMPayload} />
      )}

      <CtaBar
        primary={{ label_en: aerotone ? "START AEROTONE" : "START MASTERING", label_zh: aerotone ? "开始 AeroTone 处理" : "开始母带处理", disabled: !canSubmit, onClick: submit, icon: Sparkles }}
        secondary={{ label_en: "SAVE AS TEMPLATE", label_zh: "存为我的模板", onClick: () => toast.info({ title: "模板保存" }), icon: Grid3x3, disabled: false }}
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

function MasteringParamsBlock({ platform, setPlatform, payload, setPayload }: {
  platform: MasteringPlatformKey;
  setPlatform: (p: MasteringPlatformKey) => void;
  payload: SmartMasteringPayload;
  setPayload: (p: SmartMasteringPayload) => void;
}) {
  const patch = (p: Partial<SmartMasteringPayload>) => {
    const r = SMART_MASTERING_PAYLOAD_SCHEMA.safeParse({ ...payload, ...p });
    if (r.success) setPayload(r.data);
  };
  return (
    <CollapsibleSection title_en="ADVANCED PARAMETERS" title_zh="高级参数细调" step={3} defaultOpen={false}>
      <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
        <PlatformTargetSwitcher platform={platform} onChange={setPlatform} className="md:col-span-2" />
        <SliderWithNumber label_en="AIR (HIGH SHELF)" label_zh="高频空气感 (dB)" value={payload.air_db} min={0} max={5} step={0.1} onCommit={v => patch({ air_db: v })} unit="dB" />
        <SliderWithNumber label_en="DYNAMICS" label_zh="动态压缩强度 (%)" value={payload.dynamic_amount} min={0} max={100} step={1} onCommit={v => patch({ dynamic_amount: v })} unit="%" />
        <SliderWithNumber label_en="MAKEUP GAIN" label_zh="补偿增益 (dB)" value={payload.makeup_gain_db} min={0} max={6} step={0.1} onCommit={v => patch({ makeup_gain_db: v })} unit="dB" />
        <SliderWithNumber label_en="TARGET LUFS" label_zh="目标集成响度 (LUFS)" value={payload.target_lufs} min={-24} max={-5} step={0.1} onCommit={v => patch({ target_lufs: v })} unit="LUFS" />
        <SliderWithNumber label_en="TRUE PEAK CEILING" label_zh="峰值上限 (dBTP)" value={payload.ceiling_db} min={-2} max={-0.1} step={0.1} onCommit={v => patch({ ceiling_db: v })} unit="dB" />
        <SliderWithNumber label_en="HIGH EQ 10k SHELF" label_zh="高频均衡 (dB)" value={payload.eq_high_shelf_db} min={-6} max={6} step={0.5} onCommit={v => patch({ eq_high_shelf_db: v })} unit="dB" />
        <SliderWithNumber label_en="MID EQ 1k PEAK" label_zh="中频均衡 (dB)" value={payload.eq_mid_peak_db} min={-6} max={6} step={0.5} onCommit={v => patch({ eq_mid_peak_db: v })} unit="dB" />
        <SliderWithNumber label_en="LOW EQ 150 SHELF" label_zh="低频均衡 (dB)" value={payload.eq_low_shelf_db} min={-6} max={6} step={0.5} onCommit={v => patch({ eq_low_shelf_db: v })} unit="dB" />
        <SwitchRow label_en="DE-ESSER" label_zh="齿音消除" desc="人声 / 对白强烈推荐开启" value={payload.enable_deesser} onToggle={v => patch({ enable_deesser: v })} className="md:col-span-2" />
        <SwitchRow label_en="SHEET MUSIC" label_zh="曲谱转谱" desc="开启后额外 15~60s：MIDI + 五线谱 PDF" value={payload.enable_sheet_music} onToggle={v => patch({ enable_sheet_music: v })} className="md:col-span-2" />
      </div>
    </CollapsibleSection>
  );
}

function AeroToneParamsBlock({ payload, setPayload }: {
  payload: AeroTonePayload;
  setPayload: (p: AeroTonePayload) => void;
}) {
  const patch = (p: Partial<AeroTonePayload>) => {
    const r = AEROTONE_PAYLOAD_SCHEMA.safeParse({ ...payload, ...p });
    if (r.success) setPayload(r.data);
  };
  return (
    <CollapsibleSection title_en="6 DSP CHAIN PARAMETERS" title_zh="6 级 DSP 链参数细调" step={3} defaultOpen={true}>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <DspChainStep k="01" icon={Waves} title_en="FILTER" title_zh="高通/低通滤波" description="去除音频上下方无用频段，预留响度空间">
          <div className="grid grid-cols-2 gap-4">
            <SliderWithNumber label_en="HIGH-PASS" label_zh="高通截止 (Hz)" value={payload.hp_hz} min={0} max={8000} step={10} onCommit={v => patch({ hp_hz: v })} unit="Hz" />
            <SliderWithNumber label_en="LOW-PASS"  label_zh="低通截止 (Hz)" value={payload.lp_hz} min={4000} max={20000} step={10} onCommit={v => patch({ lp_hz: v })} unit="Hz" />
          </div>
        </DspChainStep>
        <DspChainStep k="02" icon={ThermometerSun} title_en="HARMONIC DISTORTION" title_zh="谐波失真" description="4 种模式：磁带 / 胆管 / 二极管 / 无">
          <div className="grid grid-cols-1 gap-4">
            <RadioGroup value={payload.distortion_mode} options={[
              { key: "tape", label: "TAPE · 磁带饱和" }, { key: "tube", label: "TUBE · 胆管偶次谐波" },
              { key: "diode", label: "DIODE · 二极管削波" }, { key: "none", label: "NONE · 禁用" },
            ]} onChange={v => patch({ distortion_mode: v as any })} />
            <SliderWithNumber label_en="AMOUNT" label_zh="失真量 (%)" value={payload.distortion_amount} min={0} max={100} step={1} onCommit={v => patch({ distortion_amount: v })} unit="%" />
          </div>
        </DspChainStep>
        <DspChainStep k="03" icon={CircuitBoard} title_en="CHORUS / FLANGER" title_zh="合唱/镶边 LFO 调制" description="模拟 BBD 延迟线的 3D 空间感">
          <div className="grid grid-cols-1 gap-4">
            <RadioGroup value={payload.chorus_mode} options={[
              { key: "chorus", label: "CHORUS · 合唱" }, { key: "flanger", label: "FLANGER · 镶边" }, { key: "none", label: "NONE · 禁用" },
            ]} onChange={v => patch({ chorus_mode: v as any })} />
            <div className="grid grid-cols-2 gap-4">
              <SliderWithNumber label_en="RATE" label_zh="LFO 速率 (Hz)" value={payload.chorus_rate_hz} min={0.05} max={5} step={0.01} onCommit={v => patch({ chorus_rate_hz: v })} unit="Hz" />
              <SliderWithNumber label_en="DEPTH" label_zh="调制深度 (%)" value={payload.chorus_depth_pct} min={0} max={100} step={1} onCommit={v => patch({ chorus_depth_pct: v })} unit="%" />
            </div>
          </div>
        </DspChainStep>
        <DspChainStep k="04" icon={Droplets} title_en="CONVOLVE IR" title_zh="脉冲响应卷积（可选）" description="CC0 公共领域真实吉他箱体 IR，默认关闭，需手动选择">
          <div className="grid grid-cols-1 gap-4">
            <RadioGroup value={String(payload.ir_asset_id ?? "")} options={[
              { key: "1", label: "#1 Cambridge 1x12 开放式箱体" }, { key: "2", label: "#2 Allston 2x12 封闭式箱体" },
              { key: "3", label: "#3 Northbridge 4x12 直线式箱体" }, { key: "4", label: "#4 Worcester 4x12 斜面堆叠箱体" }, { key: "", label: "NONE · 不使用 IR" },
            ]} onChange={v => patch({ ir_asset_id: v ? Number(v) : null })} />
            <SliderWithNumber label_en="IR MIX (DRY/WET)" label_zh="干湿比 (%)" value={payload.ir_mix} min={0} max={100} step={1} onCommit={v => patch({ ir_mix: v })} unit="%" />
          </div>
        </DspChainStep>
      </div>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 mt-4">
        <DspChainStep k="05" icon={AudioLines} title_en="AMBIENT NOISE" title_zh="环境噪声注入" description="模拟真实媒介的空气声/磁带嘶声/乙烯基噼啪">
          <div className="grid grid-cols-1 gap-4">
            <RadioGroup value={payload.noise_type} options={[
              { key: "tape_hiss", label: "TAPE HISS · 磁带嘶声" },
              { key: "vinyl_crackle", label: "VINYL · 乙烯基噼啪" },
              { key: "room_tone_300ms", label: "ROOM TONE · 室内底噪" },
              { key: "none", label: "NONE · 禁用" },
            ]} onChange={v => patch({ noise_type: v as any })} />
            <SliderWithNumber label_en="NOISE GAIN" label_zh="噪声电平 (dB)" value={payload.noise_gain_db} min={-60} max={0} step={1} onCommit={v => patch({ noise_gain_db: v })} unit="dB" />
          </div>
        </DspChainStep>
        <DspChainStep k="06" icon={Sparkles} title_en="LIMIT" title_zh="峰值限制" description="纯 TS 架构输出 WAV 天然无元数据，指纹去痕默认生效">
          <div className="grid grid-cols-2 gap-4">
            <SliderWithNumber label_en="LIMIT CEILING" label_zh="峰值上限 (dBTP)" value={payload.alimiter_ceiling_db} min={-2} max={0} step={0.1} onCommit={v => patch({ alimiter_ceiling_db: v })} unit="dB" />
            <SliderWithNumber label_en="RELEASE" label_zh="释放时间 (ms)" value={payload.alimiter_release_ms} min={1} max={2000} step={1} onCommit={v => patch({ alimiter_release_ms: v })} unit="ms" />
          </div>
        </DspChainStep>
      </div>
    </CollapsibleSection>
  );
}

function DspChainStep({ k, icon: Icon, title_en, title_zh, description, children }: any) {
  return (
    <div className="panel p-4">
      <div className="flex items-start gap-3 mb-3">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border" style={{ borderColor: "var(--accent)", backgroundColor: "var(--accent-weak)", color: "var(--accent)" }}>
          <Icon size={16} />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="chip chip-accent">STEP {k}</span>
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
