import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate, useSearchParams } from "react-router-dom";
import {
  AlertCircle, ArrowLeft, CheckCircle2, ChevronDown, GripVertical, Image as ImageIcon,
  Loader2, Music, Pause, Play, Plus, Rocket, Search, Tags, Trash2, Upload, X, XCircle,
} from "lucide-react";
import type {
  ContributorDto, DspRuleDto, EntityDetailDto, EntitySummaryDto, GenreDto, LanguageDto, QcGuardResultDto,
  ReleaseAcrViewDto, ReleaseDraftDto, ReleaseDraftTrackDto, ReleasePatchDto, ReleaseQuotaEstimateDto,
  ReleaseSubmitResultDto, ReleaseSyncStatusDto, TerritoryGroupDto, WorkAssetDto, WorkAssetPageDto, WorkplaceEntityType,
} from "@airtone/shared";
import {
  WORKPLACE_AI_DECLARATION, WORKPLACE_CONTENT_DECLARATION_VALUES, WORKPLACE_RELEASE_TYPE,
  WORKPLACE_TERRITORY_MODE, WORKPLACE_YOUTUBE_CID_STRATEGY,
} from "@airtone/shared";
import { useDistribution, useDistributionErrorMessage } from "@/contexts/DistributionContext";
import { useToast } from "@/components/ui/toast";
import { AcrPanel, hasAcrContent } from "../AcrPanel.js";

type Tr = (k: string, o?: any) => string;

const INPUT = "w-full rounded-md border px-3 py-2 bg-[var(--bg-primary)] outline-none text-sm disabled:opacity-50";
const borderStyle: React.CSSProperties = { borderColor: "var(--border-primary)", color: "var(--fg-primary)" };
const SMALL = "rounded-md border px-2 py-1.5 text-xs bg-[var(--bg-primary)] outline-none";

/** 曲目级演职员角色：严格对齐 Move Music 官方 8 角色 + Publisher，回传上游须保持标题大小写。 */
const TRACK_CONTRIBUTOR_ROLES = [
  "Arranger", "Composer", "Conductor", "Lyricist", "Engineer",
  "Mixer", "Orchestra", "Producer", "Publisher",
] as const;

/** 发行级演职员角色（对齐上游 release builder）。 */
const RELEASE_CONTRIBUTOR_ROLES = ["Primary Artist", "Featured Artist"] as const;

/** 角色文案 key：Primary Artist → primary_artist。 */
function roleLabelKey(role: string): string {
  return role.trim().toLowerCase().replace(/\s+/g, "_");
}

/** 把上游/历史角色对齐到规范选项（忽略大小写）；未知角色原样返回以便回显。 */
function normalizeContributorRole(role: string, roles: readonly string[]): string {
  const t = role.trim();
  if (!t) return "";
  return roles.find(r => r.toLowerCase() === t.toLowerCase()) ?? t;
}

/** 上游硬编码的 YouTube 相关门店 id（对齐 move_music_validation_service）。 */
const YOUTUBE_PREMIUM_ONLY_STORE_ID = "87";
const YOUTUBE_CID_BUNDLE_STORE_ID = "77";
const YOUTUBE_FALSE_EXCLUDED_STORE_IDS = ["77", "65", "81", "80"];
/** AirTone 不销售 SLA 计划，标准发行不可选 SLA 门店。 */
const SLA_ENABLED = false;

/** 上游 CONDITIONAL 门店 id（Beatport / Traxsource / Junodownload）。 */
const CONDITIONAL_STORE_IDS = ["6", "8", "12"];

/** 上游优先展示的常用语言，其余归入「全部语言」（对齐 _splitLanguages）。 */
const FREQUENT_LANGUAGE_CODES = ["zxx", "en", "zh", "cmn", "cmn_hans", "cmn_hant", "es", "es_419", "ja", "ko", "vi", "la"];

/** 曲目级必填角色（对齐上游 release_readiness：ZXX 纯音乐免 Lyricist）。 */
const TRACK_REQUIRED_ROLES = ["Composer", "Arranger", "Publisher"] as const;

function trackRequiredRoles(language: string | null | undefined): readonly string[] {
  return (language ?? "").trim().toLowerCase() === "zxx"
    ? TRACK_REQUIRED_ROLES
    : [...TRACK_REQUIRED_ROLES, "Lyricist"];
}

/** 角色 → 期望实体类型（对齐上游 ROLE_ENTITY_TYPES）。 */
function expectedEntityTypeForRole(role: string): string {
  const r = role.trim().toLowerCase();
  if (r === "publisher") return "publisher";
  if (r === "primary artist" || r === "featured artist") return "artist";
  return "contributor";
}

/** 实体是否已同步到分销（外部 ID 或同步状态为 synced/mapped）。 */
function isEntitySynced(entity: EntityDetailDto | null | undefined): boolean {
  const mm = entity?.move_music;
  if (!mm) return false;
  const status = (mm.sync_status ?? "").toLowerCase();
  return Boolean(mm.external_id) || status === "synced" || status === "mapped";
}

type CreditIssue = { role: string; kind: "missing" | "entity" | "type" | "sync" };

/** 计算曲目必填演职员的问题项（缺失 / 未选实体 / 类型不符 / 未同步）。 */
function creditIssuesFor(
  track: { language?: string | null; contributors?: ContributorDto[] | null },
  entityMap: Map<number, EntityDetailDto>,
  requireSync: boolean,
): CreditIssue[] {
  const issues: CreditIssue[] = [];
  const list = track.contributors ?? [];
  for (const role of trackRequiredRoles(track.language)) {
    const entries = list.filter(c => (c.role ?? "").trim().toLowerCase() === role.toLowerCase());
    if (entries.length === 0) {
      issues.push({ role, kind: "missing" });
      continue;
    }
    for (const c of entries) {
      if (c.entity_id == null) {
        issues.push({ role, kind: "entity" });
        continue;
      }
      const entity = entityMap.get(c.entity_id);
      if (!entity) {
        issues.push({ role, kind: "entity" });
        continue;
      }
      if (entity.entity_type.toLowerCase() !== expectedEntityTypeForRole(role)) {
        issues.push({ role, kind: "type" });
        continue;
      }
      if (requireSync && !isEntitySynced(entity)) issues.push({ role, kind: "sync" });
    }
  }
  return issues;
}

const MAX_COVER_BYTES = 4 * 1024 * 1024;
const COVER_MIME = ["image/jpeg", "image/png", "image/webp"];

function readImageSize(file: File): Promise<{ width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); resolve({ width: img.naturalWidth, height: img.naturalHeight }); };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("invalid image")); };
    img.src = url;
  });
}

function formatClock(d: Date): string {
  const pad = (n: number): string => String(n).padStart(2, "0");
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

function formatDuration(ms: number | null | undefined): string {
  if (!ms || ms <= 0) return "—";
  const total = Math.round(ms / 1000);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}

type Step = 1 | 2 | 3 | 4;

function todayIso(): string {
  // 必须用本地日期：toISOString 为 UTC，东八区 00:00–08:00 会滞后一天
  const d = new Date();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${m}-${day}`;
}

/** 发行级表单（对齐上游 `form` 对象，仅保留草稿可编辑字段）。 */
interface ReleaseForm {
  title: string;
  release_type: string;
  primary_artist_id: string;
  label_id: string;
  publisher_id: string;
  publisher: string;
  publisher_year: string;
  copyright_holder: string;
  copyright_holder_year: string;
  release_date: string;
  original_date: string;
  language: string;
  primary_genre: string;
  move_music_subgenre: string;
  catalogue_number: string;
  explicit: boolean;
  youtube_declaration: boolean;
  youtube_cid_strategy: string;
  territory: string;
  countries: string[];
  exclusive_shop: string;
  exclusive_date: string;
  dolby_atmos: boolean;
  content_declaration: number | null;
  contributors: ContributorDto[];
  move_music_stores: string[];
}

function formFromDraft(d: ReleaseDraftDto): ReleaseForm {
  return {
    title: d.title === "Untitled Release" ? "" : d.title,
    release_type: d.release_type,
    primary_artist_id: d.primary_artist_id != null ? String(d.primary_artist_id) : "",
    label_id: d.label_id != null ? String(d.label_id) : "",
    publisher_id: d.publisher_id != null ? String(d.publisher_id) : "",
    publisher: d.publisher ?? "",
    publisher_year: d.publisher_year ?? "",
    copyright_holder: d.copyright_holder ?? "",
    copyright_holder_year: d.copyright_holder_year ?? "",
    release_date: d.release_date ?? "",
    original_date: d.original_date ?? "",
    language: d.language ?? "",
    primary_genre: d.primary_genre ?? "",
    move_music_subgenre: d.move_music_subgenre ?? "",
    catalogue_number: d.catalogue_number ?? "",
    explicit: d.explicit,
    youtube_declaration: d.youtube_declaration,
    youtube_cid_strategy: d.youtube_cid_strategy || "MONETIZE",
    territory: d.territory ?? "worldwide",
    countries: d.countries ?? [],
    exclusive_shop: d.exclusive_shop != null ? String(d.exclusive_shop) : "",
    exclusive_date: d.exclusive_date ?? "",
    dolby_atmos: d.dolby_atmos,
    content_declaration: d.content_declaration,
    contributors: d.contributors,
    move_music_stores: d.move_music_stores ?? [],
  };
}

function buildReleasePatch(f: ReleaseForm): ReleasePatchDto {
  return {
    title: f.title.trim(),
    release_type: f.release_type,
    primary_artist_id: f.primary_artist_id ? Number(f.primary_artist_id) : null,
    label_id: f.label_id ? Number(f.label_id) : null,
    publisher_id: f.publisher_id ? Number(f.publisher_id) : null,
    publisher: f.publisher.trim() || null,
    publisher_year: f.publisher_year.trim() || null,
    copyright_holder: f.copyright_holder.trim() || null,
    copyright_holder_year: f.copyright_holder_year.trim() || null,
    release_date: f.release_date || null,
    original_date: f.original_date || null,
    language: f.language || null,
    primary_genre: f.primary_genre || null,
    catalogue_number: f.catalogue_number.trim() || null,
    explicit: f.explicit,
    youtube_declaration: f.youtube_declaration,
    youtube_cid_strategy: f.youtube_cid_strategy,
    territory: f.territory || null,
    countries: f.territory === "worldwide" ? null : f.countries,
    exclusive_shop: f.exclusive_shop ? Number(f.exclusive_shop) : null,
    exclusive_date: f.exclusive_date || null,
    dolby_atmos: f.dolby_atmos,
    content_declaration: f.content_declaration,
    contributors: f.contributors,
    move_music_meta: {
      move_music_subgenre: f.move_music_subgenre || null,
      move_music_stores: f.move_music_stores,
    },
  };
}

export function ReleaseBuilderPage(): React.ReactElement {
  const { api } = useDistribution();
  const errText = useDistributionErrorMessage();
  const { t, i18n } = useTranslation(["distribution", "common"]);
  const tr = t as unknown as Tr;
  const lang = i18n.language;
  const toast = useToast();
  const nav = useNavigate();
  const [sp, setSp] = useSearchParams();

  const releaseIdParam = sp.get("id");
  const releaseId = releaseIdParam ? Number(releaseIdParam) : null;

  // step 以 URL 为唯一来源：刷新后仍停留在当前步骤，也便于直接分享某一步。
  const stepParam = Number(sp.get("step"));
  const step: Step = stepParam >= 1 && stepParam <= 4 ? (stepParam as Step) : 1;
  const goStep = useCallback((n: Step): void => {
    setSp(prev => {
      const next = new URLSearchParams(prev);
      next.set("step", String(n));
      return next;
    }, { replace: true });
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, [setSp]);
  const [draft, setDraft] = useState<ReleaseDraftDto | null>(null);
  const [form, setForm] = useState<ReleaseForm | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const [genres, setGenres] = useState<GenreDto[]>([]);
  const [languages, setLanguages] = useState<LanguageDto[]>([]);
  const [territories, setTerritories] = useState<TerritoryGroupDto[]>([]);
  const [dspRules, setDspRules] = useState<DspRuleDto[]>([]);
  const [artists, setArtists] = useState<EntityDetailDto[]>([]);
  const [labels, setLabels] = useState<EntityDetailDto[]>([]);
  const [publishers, setPublishers] = useState<EntityDetailDto[]>([]);
  const [contributorEntities, setContributorEntities] = useState<EntityDetailDto[]>([]);
  // 上游是否已配置分销集成；未配置时跳过「实体已同步」校验（对齐上游行为）
  const [syncConfigured, setSyncConfigured] = useState(false);
  const [entitiesLoaded, setEntitiesLoaded] = useState(false);
  const [savedAt, setSavedAt] = useState<Date | null>(null);

  const [qc, setQc] = useState<QcGuardResultDto | null>(null);
  const [estimate, setEstimate] = useState<ReleaseQuotaEstimateDto | null>(null);
  const [submitResult, setSubmitResult] = useState<ReleaseSubmitResultDto | null>(null);

  // ===== 草稿创建（作为合并后的 Step 1，创建后直接进入 Step 2，避免重复填写）=====
  const creatingRef = useRef(false);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [newTitle, setNewTitle] = useState("");
  const [newType, setNewType] = useState<string>("SINGLE");

  // 备选作品弹窗
  const [candidatesOpen, setCandidatesOpen] = useState(false);

  // 自动保存基线：保存成功或重新载入草稿后更新，避免重复提交
  const savedFormSig = useRef<string>("");
  const latestFormSig = useRef<string>("");
  const autoSaving = useRef(false);
  const busyRef = useRef(busy);
  busyRef.current = busy;

  const applyDraft = useCallback((d: ReleaseDraftDto) => {
    const nextForm = formFromDraft(d);
    setDraft(d);
    setForm(nextForm);
    const sig = JSON.stringify(nextForm);
    savedFormSig.current = sig;
    latestFormSig.current = sig;
  }, []);

  const loadDraft = useCallback(async (id: number): Promise<ReleaseDraftDto | null> => {
    try {
      const d = await api.getDraft(id);
      applyDraft(d);
      return d;
    } catch (e) {
      setErr(errText(e));
      return null;
    }
  }, [api, applyDraft, errText]);

  useEffect(() => {
    if (releaseId == null || !Number.isFinite(releaseId)) return;
    setBusy(true);
    void loadDraft(releaseId).finally(() => setBusy(false));
  }, [releaseId, loadDraft]);

  useEffect(() => {
    void api.genres().then(g => setGenres(g.items)).catch(() => {});
    void api.languages().then(l => setLanguages(l.items)).catch(() => {});
    void api.territories().then(x => setTerritories(x.items)).catch(() => {});
    void api.dspRules().then(r => setDspRules(r.items)).catch(() => {});
    void Promise.all([
      api.entities({ entity_type: "artist", limit: 500 }).then(e => setArtists(e.items)),
      api.entities({ entity_type: "label", limit: 500 }).then(e => setLabels(e.items)),
      api.entities({ entity_type: "publisher", limit: 500 }).then(e => setPublishers(e.items)),
      api.entities({ entity_type: "contributor", limit: 500 }).then(e => setContributorEntities(e.items)),
    ]).catch(() => {}).finally(() => setEntitiesLoaded(true));
  }, [api]);

  // 分销集成是否启用：决定「未同步实体」是否阻断（对齐上游 move_music_configured）
  useEffect(() => {
    if (releaseId == null || !Number.isFinite(releaseId)) return;
    void api.syncStatus(releaseId)
      .then(s => setSyncConfigured(s.move_music_configured))
      .catch(() => setSyncConfigured(false));
  }, [releaseId, api]);

  const entityMap = useMemo(() => {
    const m = new Map<number, EntityDetailDto>();
    for (const list of [artists, labels, publishers, contributorEntities]) {
      for (const e of list) m.set(e.id, e);
    }
    return m;
  }, [artists, labels, publishers, contributorEntities]);

  const editable = !!draft && (draft.status === "DRAFT" || draft.status === "FIX_REQUIRED");
  const today = todayIso();

  // 第 1/2 步自动保存：停止输入 1.2s 后落盘，避免刷新/切换丢失修改
  latestFormSig.current = form ? JSON.stringify(form) : "";
  useEffect(() => {
    if (!form || !draft || releaseId == null || !editable) return;
    const sig = latestFormSig.current;
    if (!sig || sig === savedFormSig.current) return;
    const timer = setTimeout(() => {
      if (autoSaving.current || busyRef.current) return;
      if (latestFormSig.current !== sig) return; // 仍在输入，等下一轮
      autoSaving.current = true;
      void api.patchRelease(releaseId, buildReleasePatch(form))
        .then(d => {
          savedFormSig.current = sig;
          setSavedAt(new Date());
          // 期间没有新的本地修改才回填服务端结果，避免打断输入
          if (latestFormSig.current === sig) applyDraft(d);
        })
        .catch(() => { /* 自动保存静默失败；显式保存/下一步会提示具体错误 */ })
        .finally(() => { autoSaving.current = false; });
    }, 1200);
    return () => clearTimeout(timer);
  }, [form, draft, editable, releaseId, api, applyDraft]);

  // ===== 实体就绪（主艺人 / 厂牌 / 出版方必选且已同步）=====
  const releaseEntityIssue = useMemo<string | null>(() => {
    if (!form) return null;
    const required = [
      { id: form.primary_artist_id, labelKey: "builder.metadata.artist" },
      { id: form.label_id, labelKey: "builder.metadata.label" },
      { id: form.publisher_id, labelKey: "builder.metadata.publisher_entity" },
    ];
    for (const r of required) {
      const label = tr(r.labelKey);
      if (!r.id) return tr("builder.gate.entity_required", { entity: label });
      if (syncConfigured && entitiesLoaded) {
        const entity = entityMap.get(Number(r.id));
        if (!entity || !isEntitySynced(entity)) return tr("builder.gate.entity_not_synced", { entity: label });
      }
    }
    return null;
  }, [form, entityMap, syncConfigured, entitiesLoaded, tr]);

  // ===== 门控（严格对齐上游）=====
  const gate = useMemo<{ ok: boolean; reason: string | null }>(() => {
    if (!form || !draft) return { ok: false, reason: null };
    if (step === 1) {
      const ok = form.title.trim().length > 0 && form.title.trim() !== "Untitled Release";
      return { ok, reason: ok ? null : tr("builder.gate.title") };
    }
    if (step === 2) {
      // 对齐上游 nextStep：先校验实体就绪，再拒绝早于今天的发行日期
      if (releaseEntityIssue) return { ok: false, reason: releaseEntityIssue };
      const ok = !form.release_date || form.release_date >= today;
      return { ok, reason: ok ? null : tr("builder.gate.release_date") };
    }
    if (step === 3) {
      const ok = !!draft.cover_url;
      return { ok, reason: ok ? null : tr("builder.gate.cover") };
    }
    return { ok: true, reason: null };
  }, [form, draft, step, today, tr, releaseEntityIssue]);

  // ===== 保存 =====
  const save = useCallback(async (): Promise<boolean> => {
    if (!form || releaseId == null) return false;
    setBusy(true);
    setErr(null);
    try {
      const d = await api.patchRelease(releaseId, buildReleasePatch(form));
      applyDraft(d);
      setSavedAt(new Date());
      toast.success({ title: tr("builder.saved") });
      return true;
    } catch (e) {
      setErr(errText(e));
      return false;
    } finally {
      setBusy(false);
    }
  }, [api, form, releaseId, applyDraft, errText, toast, tr]);

  const goNext = useCallback(async (): Promise<void> => {
    if (!editable) { goStep(Math.min(4, step + 1) as Step); return; }
    if (!gate.ok) return;
    const saved = await save();
    if (saved) goStep(Math.min(4, step + 1) as Step);
  }, [editable, gate.ok, save, goStep, step]);

  // ===== 资产 =====
  const uploadCover = useCallback(async (file: File): Promise<void> => {
    if (releaseId == null) return;
    setBusy(true); setErr(null);
    try { applyDraft(await api.uploadCover(releaseId, file)); toast.success({ title: tr("builder.cover_uploaded") }); }
    catch (e) { setErr(errText(e)); throw new Error(errText(e)); }
    finally { setBusy(false); }
  }, [api, releaseId, applyDraft, errText, toast, tr]);

  const uploadEvidence = useCallback(async (type: "license" | "proof_of_purchase", file: File): Promise<void> => {
    if (releaseId == null) return;
    setBusy(true); setErr(null);
    try {
      const d = await api.uploadDeclarationEvidence(releaseId, type, file);
      setDraft(d);
      toast.success({ title: tr("builder.metadata.evidence_uploaded") });
    } catch (e) { setErr(errText(e)); }
    finally { setBusy(false); }
  }, [api, releaseId, errText, toast, tr]);

  /** 同步实体后把最新实体写回列表，保证门禁与提交清单立即更新。 */
  const syncEntity = useCallback(async (id: number): Promise<void> => {
    const updated = await api.syncEntity(id);
    const apply = (list: EntityDetailDto[]): EntityDetailDto[] => list.map(x => (x.id === id ? updated : x));
    setArtists(apply);
    setLabels(apply);
    setPublishers(apply);
    setContributorEntities(apply);
  }, [api]);

  const uploadTracks = useCallback(async (files: File[]): Promise<void> => {
    if (releaseId == null) return;
    setBusy(true); setErr(null);
    try { applyDraft(await api.uploadTracks(releaseId, files)); toast.success({ title: tr("builder.tracks_uploaded") }); }
    catch (e) { setErr(errText(e)); throw e; }
    finally { setBusy(false); }
  }, [api, releaseId, applyDraft, errText, toast, tr]);

  /** 将 release 的流派/子流派批量写入全部曲目（仅 genre_code / subgenre_code）。 */
  const applyGenreToAll = useCallback(async (genre: string, subgenre: string): Promise<void> => {
    if (releaseId == null || !draft) return;
    const targetGenre = genre.trim();
    const targetSubgenre = subgenre.trim();
    if (!targetGenre && !targetSubgenre) return;
    setBusy(true); setErr(null);
    let applied = 0;
    let failed = 0;
    try {
      for (const t of draft.tracks) {
        const patch: Record<string, unknown> = {};
        if (targetGenre) patch.genre_code = targetGenre;
        if (targetSubgenre) patch.meta_data = { subgenre_code: targetSubgenre };
        if (Object.keys(patch).length === 0) continue;
        try {
          const updated = await api.patchTrack(releaseId, t.id, patch);
          const next = updated.tracks.find(x => x.id === t.id);
          if (next) {
            // 只替换该曲目，保留其他曲目未保存的本地编辑状态
            setDraft(prev => prev ? { ...prev, tracks: prev.tracks.map(x => (x.id === t.id ? next : x)) } : prev);
          }
          applied += 1;
        } catch {
          failed += 1;
        }
      }
      if (failed > 0) toast.error({ title: tr("builder.lineup.inherit_failed", { applied, failed }) });
      else toast.success({ title: tr("builder.lineup.inherit_done", { count: applied }) });
    } finally {
      setBusy(false);
    }
  }, [api, draft, releaseId, toast, tr]);

  // ===== 草稿创建 =====
  async function createDraft(): Promise<void> {
    if (creatingRef.current) return;
    const title = newTitle.trim();
    if (!title) return;
    creatingRef.current = true;
    setCreating(true);
    setCreateError(null);
    try {
      const r = await api.createDraft({ title, release_type: newType, local_source: "airtone-studio" });
      // 标题与类型已在创建时写入，直接进入 Step 2
      setSp({ id: String(r.release_id), step: "2" }, { replace: true });
      toast.success({ title: tr("builder.created_title") });
    } catch (e) {
      setCreateError(errText(e));
    } finally {
      setCreating(false);
      creatingRef.current = false;
    }
  }

  if (releaseId == null || !Number.isFinite(releaseId)) {
    return (
      <div className="mx-auto max-w-3xl px-6 py-8 space-y-6">
        <div>
          <button className="btn-ghost" onClick={() => nav("/distribution/releases")}><ArrowLeft size={14} /> {tr("builder.back_list")}</button>
        </div>

        <StepBar step={1} tr={tr} onJump={() => {}} />

        <section className="panel p-8">
          <span className="chip chip-accent">{tr("builder.title_en")}</span>
          <h1 className="mt-3 text-3xl font-light tracking-tight" style={{ color: "var(--fg-primary)" }}>{tr("builder.new_title")}</h1>
          <p className="mt-2 text-sm" style={{ color: "var(--fg-secondary)" }}>{tr("builder.new_subtitle")}</p>

          {createError ? <div className="mt-6"><ErrorBanner text={createError} /></div> : null}

          <div className="mt-6 space-y-4">
            <label className="block">
              <span className="label-mono">{tr("builder.core.title")} <span style={{ color: "var(--accent)" }}>*</span></span>
              <input className={INPUT + " mt-1.5"} style={borderStyle} value={newTitle} disabled={creating}
                onChange={e => setNewTitle(e.target.value)} placeholder={tr("builder.core.title_placeholder")} />
            </label>
            <label className="block">
              <span className="label-mono">{tr("builder.core.release_type")}</span>
              <select className={INPUT + " mt-1.5"} style={borderStyle} value={newType} disabled={creating}
                onChange={e => setNewType(e.target.value)}>
                {WORKPLACE_RELEASE_TYPE.map(rt => <option key={rt} value={rt}>{releaseTypeLabel(tr, rt)}</option>)}
              </select>
            </label>

            <NamingRulesPanel tr={tr} />
          </div>

          <div className="mt-6 flex justify-end">
            <button className="btn-primary" disabled={creating || !newTitle.trim()} onClick={() => void createDraft()}>
              {creating ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14} />}
              {creating ? tr("builder.creating") : tr("builder.create")}
            </button>
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-5xl px-6 py-8 space-y-6">
      <div className="flex items-center justify-between gap-3">
        <button className="btn-ghost" onClick={() => nav("/distribution/releases")}><ArrowLeft size={14} /> {tr("builder.back_list")}</button>
        <div className="flex items-center gap-2 text-xs" style={{ color: "var(--fg-muted)" }}>
          {savedAt
            ? <span className="font-mono">{tr("builder.saved_at", { time: formatClock(savedAt) })}</span>
            : <span className="font-mono">{tr("builder.autosave_on")}</span>}
          <span className="font-mono">#{releaseId}</span>
          {draft ? <span className="chip">{tr(`status.${draft.status.toLowerCase()}`)}</span> : null}
        </div>
      </div>

      <StepBar step={step} tr={tr} onJump={n => goStep(n)} />

      {err ? <ErrorBanner text={err} /> : null}
      {draft && !editable ? (
        <div className="rounded-md border px-4 py-3 text-xs" style={{ borderColor: "var(--border-primary)", color: "var(--fg-muted)" }}>
          {tr("builder.readonly")}
        </div>
      ) : null}

      {busy && !draft ? (
        <div className="panel p-8 flex items-center gap-2 text-sm" style={{ color: "var(--fg-muted)" }}>
          <Loader2 size={16} className="animate-spin" /> {tr("common:status.loading")}
        </div>
      ) : null}

      {draft && form && step === 1 ? (
        <CoreStep form={form} setForm={setForm} tr={tr} disabled={busy || !editable} />
      ) : null}

      {draft && form && step === 2 ? (
        <MetadataStep
          form={form} setForm={setForm} tr={tr} lang={lang} disabled={busy || !editable}
          genres={genres} languages={languages} territories={territories} dspRules={dspRules}
          artists={artists} labels={labels} publishers={publishers} contributorEntities={contributorEntities}
          entityMap={entityMap} syncConfigured={syncConfigured}
          evidence={draft.declaration_evidence}
          onLoadAcr={() => api.releaseAcr(releaseId)}
          onLoadSync={() => api.syncStatus(releaseId)}
          onNewEntity={async (entityType, name) => {
            const e = await api.createEntity({ name, entity_type: entityType });
            if (entityType === "artist") setArtists(p => [...p, e]);
            else if (entityType === "label") setLabels(p => [...p, e]);
            else if (entityType === "publisher") setPublishers(p => [...p, e]);
            else setContributorEntities(p => [...p, e]);
            return e;
          }}
          onUploadEvidence={uploadEvidence}
          onSyncEntity={syncEntity}
        />
      ) : null}

      {draft && form && step === 3 ? (
        <AssetsStep
          draft={draft} tr={tr} lang={lang} busy={busy} editable={editable}
          genres={genres} languages={languages}
          entityMap={entityMap} syncConfigured={syncConfigured}
          releaseGenre={form.primary_genre}
          releaseSubgenre={form.move_music_subgenre}
          onApplyGenreToAll={applyGenreToAll}
          onGoToMetadata={() => goStep(2)}
          onOpenCandidates={() => setCandidatesOpen(true)}
          onResolvePreview={async key => (await api.assetPreview(key)).url}
          onUploadCover={uploadCover}
          onUploadTracks={uploadTracks}
          onPatchTrack={async (trackId, patch) => {
            setBusy(true); setErr(null);
            try { applyDraft(await api.patchTrack(releaseId, trackId, patch)); }
            catch (e) { const msg = errText(e); setErr(msg); throw new Error(msg); }
            finally { setBusy(false); }
          }}
          onUploadTrackAudio={async (trackId, file, onProgress) => {
            setBusy(true); setErr(null);
            try { applyDraft(await api.uploadTrackAudio(releaseId, trackId, file, onProgress)); }
            catch (e) { setErr(errText(e)); throw e; }
            finally { setBusy(false); }
          }}
          onSearchEntities={async (type, q) => (await api.entities({ entity_type: type, q, limit: 30 })).items}
          onApplyContributorsToAll={async (contributors) => {
            setBusy(true); setErr(null);
            try { applyDraft(await api.applyContributorsToAll(releaseId, contributors)); }
            catch (e) { setErr(errText(e)); throw e; }
            finally { setBusy(false); }
          }}
          onContributors={async (trackId, contributors) => {
            setBusy(true); setErr(null);
            try { applyDraft(await api.updateContributors(releaseId, trackId, contributors)); }
            catch (e) { setErr(errText(e)); }
            finally { setBusy(false); }
          }}
          onDeleteTrack={async (trackId) => {
            setBusy(true); setErr(null);
            try { applyDraft(await api.deleteTrack(releaseId, trackId)); toast.info({ title: tr("builder.track_deleted") }); }
            catch (e) { setErr(errText(e)); }
            finally { setBusy(false); }
          }}
          onReorder={async (ordered) => {
            setBusy(true); setErr(null);
            try {
              applyDraft(await api.reorderTracks(releaseId, {
                tracks: ordered.map((t, i) => ({ track_id: t.id, disc_no: t.disc_no, track_no: i + 1 })),
              }));
            } catch (e) { setErr(errText(e)); }
            finally { setBusy(false); }
          }}
        />
      ) : null}

      {draft && form && step === 4 ? (
        <SubmitStep
          draft={draft} form={form} tr={tr} lang={lang} busy={busy} today={today}
          genres={genres} dspRules={dspRules} qc={qc} estimate={estimate} result={submitResult}
          artists={artists} labels={labels} publishers={publishers}
          entityMap={entityMap} syncConfigured={syncConfigured} releaseEntityIssue={releaseEntityIssue}
          onViewDetail={() => nav(`/distribution/releases/${releaseId}`)}
          onGoStep={n => goStep(n)}
          onTopUp={() => nav("/distribution/quota")}
          onLoadSync={() => api.syncStatus(releaseId)}
          onRun={async () => {
            setBusy(true); setErr(null);
            try {
              const [q, est] = await Promise.all([api.qcGuard(releaseId), api.quotaEstimate(releaseId)]);
              setQc(q); setEstimate(est);
            } catch (e) { setErr(errText(e)); }
            finally { setBusy(false); }
          }}
          onSubmit={async () => {
            setBusy(true); setErr(null);
            try {
              // 提交前先落盘当前表单，确保上游拿到最新值
              await api.patchRelease(releaseId, buildReleasePatch(form));
              const r = await api.submit(releaseId);
              setSubmitResult(r);
              const fresh = await api.getDraft(releaseId);
              applyDraft(fresh);
              toast.success({ title: tr("builder.submit_done") });
            } catch (e) { setErr(errText(e)); }
            finally { setBusy(false); }
          }}
        />
      ) : null}

      {/* 底部步骤导航：吸底跟随滚动，长页面无需拉到最下面 */}
      {draft ? (
        <div
          className="sticky bottom-0 z-20 -mx-6 -mb-8 flex flex-wrap items-center justify-between gap-3 border-t px-6 py-3 backdrop-blur"
          style={{ borderColor: "var(--border-primary)", backgroundColor: "rgba(11,11,13,0.82)" }}
        >
          <button className="btn-ghost" disabled={busy || step === 1} onClick={() => goStep(Math.max(1, step - 1) as Step)}>
            {tr("builder.prev")}
          </button>
          <div className="flex items-center gap-3">
            {step !== 4 && !gate.ok && gate.reason ? (
              <span className="hidden text-xs sm:inline" style={{ color: "var(--fg-muted)" }}>{gate.reason}</span>
            ) : null}
            {editable && step !== 4 ? (
              <button className="btn-ghost" disabled={busy} onClick={() => void save()}>
                {busy ? <Loader2 size={14} className="animate-spin" /> : null} {tr("builder.save")}
              </button>
            ) : null}
            {step !== 4 ? (
              <button className="btn-primary" disabled={busy || (editable && !gate.ok)} onClick={() => void goNext()}>
                {tr("builder.next")}
              </button>
            ) : null}
          </div>
        </div>
      ) : null}

      {candidatesOpen && releaseId != null ? (
        <CandidatesModal
          tr={tr}
          existingCount={draft?.tracks.length ?? 0}
          onClose={() => setCandidatesOpen(false)}
          onLoad={p => api.works(p)}
          onAdd={async ids => {
            setBusy(true); setErr(null);
            try {
              applyDraft(await api.addTracksFromWorks(releaseId, { work_asset_ids: ids }));
              toast.success({ title: tr("builder.candidates.added") });
              setCandidatesOpen(false);
            } catch (e) { setErr(errText(e)); }
            finally { setBusy(false); }
          }}
        />
      ) : null}
    </div>
  );
}

// ===== 备选作品弹窗（对齐上游 candidate works modal）=====
function CandidatesModal(props: {
  tr: Tr; existingCount: number;
  onClose: () => void;
  onLoad: (p: { page?: number; page_size?: number; keyword?: string; status?: string; has_content?: boolean }) => Promise<WorkAssetPageDto>;
  onAdd: (ids: number[]) => Promise<void>;
}): React.ReactElement {
  const { tr } = props;
  const [keyword, setKeyword] = useState("");
  const [status, setStatus] = useState("");
  const [hasContent, setHasContent] = useState("");
  const [page, setPage] = useState(1);
  const [items, setItems] = useState<WorkAssetDto[]>([]);
  const [totalPages, setTotalPages] = useState(1);
  const [selected, setSelected] = useState<number[]>([]);
  const [loading, setLoading] = useState(false);
  const [adding, setAdding] = useState(false);

  const loadRef = useRef(props.onLoad);
  loadRef.current = props.onLoad;
  const maxSelect = Math.max(0, 20 - props.existingCount);

  const run = useCallback(async (p: number): Promise<void> => {
    setLoading(true);
    try {
      const res = await loadRef.current({
        page: p, page_size: 10,
        keyword: keyword.trim() || undefined,
        status: status || undefined,
        has_content: hasContent === "" ? undefined : hasContent === "true",
      });
      setItems(res.items);
      setTotalPages(Math.max(1, res.total_pages));
      setPage(res.page);
    } finally { setLoading(false); }
  }, [keyword, status, hasContent]);

  useEffect(() => { void run(1); }, [run]);

  function toggle(id: number): void {
    setSelected(s => (s.includes(id) ? s.filter(x => x !== id) : (s.length >= maxSelect ? s : [...s, id])));
  }

  async function addSelected(): Promise<void> {
    if (selected.length === 0) return;
    setAdding(true);
    try { await props.onAdd(selected); } finally { setAdding(false); }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center px-4">
      <div className="absolute inset-0 bg-black/80 backdrop-blur-sm" onClick={props.onClose} />
      <div className="panel relative max-h-[88vh] w-full max-w-3xl overflow-y-auto p-6">
        <div className="flex items-start justify-between gap-6">
          <div>
            <span className="label-mono">{tr("builder.candidates.heading")}</span>
            <p className="mt-2 text-xs" style={{ color: "var(--fg-muted)" }}>{tr("builder.candidates.desc")}</p>
          </div>
          <button className="btn-ghost !px-2 !py-1" onClick={props.onClose}><XCircle size={16} /></button>
        </div>

        <div className="mt-5 grid grid-cols-1 gap-3 md:grid-cols-3">
          <input className={INPUT} style={borderStyle} value={keyword} placeholder={tr("builder.candidates.search_placeholder")}
            onChange={e => setKeyword(e.target.value)} onKeyDown={e => { if (e.key === "Enter") void run(1); }} />
          <select className={INPUT} style={borderStyle} value={status} onChange={e => setStatus(e.target.value)}>
            <option value="">{tr("builder.candidates.all")}</option>
            <option value="completed">{tr("builder.candidates.status_completed")}</option>
            <option value="published">{tr("builder.candidates.status_published")}</option>
            <option value="draft">{tr("builder.candidates.status_draft")}</option>
          </select>
          <select className={INPUT} style={borderStyle} value={hasContent} onChange={e => setHasContent(e.target.value)}>
            <option value="">{tr("builder.candidates.all")}</option>
            <option value="true">{tr("bool.yes")}</option>
            <option value="false">{tr("bool.no")}</option>
          </select>
        </div>

        <div className="mt-3 flex justify-end">
          <button className="btn-primary" disabled={loading} onClick={() => void run(1)}>
            {loading ? <Loader2 size={14} className="animate-spin" /> : <Search size={14} />} {tr("builder.candidates.search")}
          </button>
        </div>

        <div className="mt-4 max-h-96 space-y-2 overflow-y-auto pr-1">
          {items.map(w => {
            const checked = selected.includes(w.id);
            const disabled = !checked && selected.length >= maxSelect;
            return (
              <label key={w.id} className="flex items-center gap-3 rounded border p-3"
                style={{ borderColor: "var(--border-primary)", backgroundColor: "var(--bg-tertiary)", opacity: disabled ? 0.4 : 1, cursor: disabled ? "not-allowed" : "pointer" }}>
                <input type="checkbox" checked={checked} disabled={disabled} onChange={() => toggle(w.id)} className="shrink-0" />
                {w.cover_url ? <img src={w.cover_url} alt="cover" className="h-9 w-9 shrink-0 rounded border object-cover" style={{ borderColor: "var(--border-primary)" }} /> : null}
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="truncate text-sm" style={{ color: "var(--fg-primary)" }}>{w.title}</span>
                    {w.has_content ? (
                      <span className="shrink-0 rounded border px-1.5 py-0.5 font-mono text-[9px]" style={{ borderColor: "var(--border-primary)", color: "var(--accent, #ebb333)" }}>{tr("builder.candidates.has_content")}</span>
                    ) : null}
                  </div>
                  <div className="truncate font-mono text-[10px]" style={{ color: "var(--fg-muted)" }}>
                    {w.isrc ?? tr("builder.candidates.no_isrc")} · {w.genre_primary_code ?? "-"}{w.language ? ` · ${w.language}` : ""}
                  </div>
                </div>
                <div className="shrink-0 font-mono text-[10px]" style={{ color: "var(--fg-muted)" }}>
                  {w.duration_seconds ? `${Math.floor(w.duration_seconds / 60)}m ${w.duration_seconds % 60}s` : "-"}
                </div>
              </label>
            );
          })}
          {!loading && items.length === 0 ? (
            <div className="py-10 text-center text-xs" style={{ color: "var(--fg-muted)" }}>{tr("builder.candidates.none")}</div>
          ) : null}
        </div>

        <div className="mt-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 font-mono text-[10px]" style={{ color: "var(--fg-muted)" }}>
            <button className="btn-ghost !px-3 !py-1 text-[10px]" disabled={page <= 1 || loading} onClick={() => void run(page - 1)}>{tr("builder.candidates.prev")}</button>
            <span>{tr("builder.candidates.page", { page, total: totalPages })}</span>
            <button className="btn-ghost !px-3 !py-1 text-[10px]" disabled={page >= totalPages || loading} onClick={() => void run(page + 1)}>{tr("builder.candidates.next")}</button>
          </div>
          <div className="flex items-center gap-3">
            <button className="btn-ghost" onClick={props.onClose}>{tr("builder.candidates.cancel")}</button>
            <button className="btn-primary" disabled={adding || selected.length === 0} onClick={() => void addSelected()}>
              {adding ? <Loader2 size={14} className="animate-spin" /> : null} {adding ? tr("builder.candidates.adding") : `${tr("builder.candidates.add_selected")} (${selected.length})`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ===== 步骤条 =====
function StepBar({ step, tr, onJump }: { step: number; tr: Tr; onJump: (n: Step) => void }): React.ReactElement {
  const steps: Array<{ key: string; n: Step }> = [
    { key: "core", n: 1 },
    { key: "metadata", n: 2 },
    { key: "assets", n: 3 },
    { key: "submit", n: 4 },
  ];
  return (
    <div className="panel flex flex-wrap items-center gap-x-2 gap-y-2 p-4">
      {steps.map((s, i) => {
        const active = s.n === step;
        const done = s.n < step;
        return (
          <React.Fragment key={s.key}>
            <button
              type="button"
              onClick={() => s.n < step && onJump(s.n)}
              className="flex items-center gap-2 rounded-md px-3 py-1.5"
              style={{ backgroundColor: active ? "var(--accent-weak)" : "transparent", cursor: s.n < step ? "pointer" : "default" }}
            >
              <span className="flex h-6 w-6 items-center justify-center rounded-full border text-xs" style={{ borderColor: active || done ? "var(--accent)" : "var(--border-primary)", color: active || done ? "var(--accent)" : "var(--fg-muted)" }}>
                {done ? <CheckCircle2 size={13} /> : s.n}
              </span>
              <span className="text-sm" style={{ color: active ? "var(--fg-primary)" : "var(--fg-secondary)" }}>{tr(`builder.steps.${s.key}`)}</span>
            </button>
            {i < steps.length - 1 ? <div className="h-px w-4" style={{ backgroundColor: "var(--border-primary)" }} /> : null}
          </React.Fragment>
        );
      })}
    </div>
  );
}

interface StepProps {
  form: ReleaseForm;
  setForm: React.Dispatch<React.SetStateAction<ReleaseForm | null>>;
  tr: Tr;
  disabled: boolean;
}

// ===== 命名规范面板（Step 1 与新建入口共用）=====
function NamingRulesPanel({ tr }: { tr: Tr }): React.ReactElement {
  return (
    <div className="rounded-md border px-4 py-4"
      style={{ borderColor: "rgba(245,158,11,0.35)", backgroundColor: "rgba(245,158,11,0.05)" }}>
      <div className="label-mono" style={{ color: "var(--accent)" }}>{tr("builder.core.naming_eyebrow")}</div>
      <h3 className="mt-1 text-sm font-semibold" style={{ color: "var(--fg-primary)" }}>{tr("builder.core.naming_title")}</h3>
      <p className="mt-2 text-xs leading-relaxed" style={{ color: "var(--fg-secondary)" }}>{tr("builder.core.naming_desc")}</p>
      <ol className="mt-3 space-y-1.5 text-[11px] leading-relaxed" style={{ color: "var(--fg-secondary)" }}>
        {[1, 2, 3, 4, 5, 6].map(n => (
          <li key={n} className="flex gap-2">
            <span className="shrink-0 font-mono" style={{ color: "var(--accent)" }}>{String(n).padStart(2, "0")}</span>
            <span>{tr(`builder.core.naming_rule_${n}`)}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}

// ===== Step 1: CORE IDENTIFICATION =====
function CoreStep({ form, setForm, tr, disabled }: StepProps): React.ReactElement {
  return (
    <section className="panel">
      <div className="border-b px-6 py-4" style={{ borderColor: "var(--border-primary)" }}>
        <span className="label-mono">{tr("builder.core.heading")}</span>
      </div>
      <div className="grid grid-cols-1 gap-5 p-6 md:grid-cols-2">
        <div className="md:col-span-2"><NamingRulesPanel tr={tr} /></div>
        <label className="block md:col-span-2">
          <span className="label-mono">{tr("builder.core.title")} <span style={{ color: "var(--accent)" }}>*</span></span>
          <input className={INPUT + " mt-1.5"} style={borderStyle} value={form.title} disabled={disabled}
            onChange={e => setForm(f => f && { ...f, title: e.target.value })} placeholder={tr("builder.core.title_placeholder")} />
        </label>
        <label className="block">
          <span className="label-mono">{tr("builder.core.release_type")} <span style={{ color: "var(--accent)" }}>*</span></span>
          <select className={INPUT + " mt-1.5"} style={borderStyle} value={form.release_type} disabled={disabled}
            onChange={e => setForm(f => f && { ...f, release_type: e.target.value })}>
            {WORKPLACE_RELEASE_TYPE.map(rt => <option key={rt} value={rt}>{releaseTypeLabel(tr, rt)}</option>)}
          </select>
        </label>
        <div className="md:col-span-2 flex items-start gap-3 rounded-md border px-4 py-3"
          style={{ borderColor: "var(--border-primary)", backgroundColor: "var(--bg-tertiary)" }}>
          <AlertCircle size={16} className="mt-0.5 shrink-0" style={{ color: "var(--accent)" }} />
          <div className="text-xs leading-relaxed" style={{ color: "var(--fg-secondary)" }}>
            <strong style={{ color: "var(--fg-primary)" }}>{tr("builder.core.notice_label")}</strong> {tr("builder.core.notice")}
          </div>
        </div>
      </div>
    </section>
  );
}

// ===== Step 2: METADATA & ENTITIES =====

/** 拉取 ACR 全量明细 + sync-status 中的 review reason（对齐 Workplace builder 告警块）。 */
function useAcrSync(
  loadAcr: () => Promise<ReleaseAcrViewDto | null>,
  loadSync: () => Promise<ReleaseSyncStatusDto>,
): { view: ReleaseAcrViewDto | null; reason: string | null } {
  const [view, setView] = useState<ReleaseAcrViewDto | null>(null);
  const [reason, setReason] = useState<string | null>(null);
  const acrRef = useRef(loadAcr);
  const syncRef = useRef(loadSync);
  acrRef.current = loadAcr;
  syncRef.current = loadSync;
  useEffect(() => {
    let alive = true;
    void acrRef.current()
      .then(v => { if (alive) setView(v); })
      .catch(() => { if (alive) setView(null); });
    void syncRef.current()
      .then(s => {
        if (!alive) return;
        const r = s.review_notes.reason;
        setReason(typeof r === "string" ? r : null);
      })
      .catch(() => { if (alive) setReason(null); });
    return () => { alive = false; };
  }, []);
  return { view, reason };
}

function MetadataStep(props: {
  form: ReleaseForm; setForm: React.Dispatch<React.SetStateAction<ReleaseForm | null>>; tr: Tr; lang: string; disabled: boolean;
  genres: GenreDto[]; languages: LanguageDto[]; territories: TerritoryGroupDto[]; dspRules: DspRuleDto[];
  artists: EntityDetailDto[]; labels: EntityDetailDto[]; publishers: EntityDetailDto[]; contributorEntities: EntityDetailDto[];
  entityMap: Map<number, EntityDetailDto>; syncConfigured: boolean;
  evidence: Record<string, unknown> | null;
  onLoadAcr: () => Promise<ReleaseAcrViewDto | null>;
  onLoadSync: () => Promise<ReleaseSyncStatusDto>;
  onNewEntity: (entityType: WorkplaceEntityType, name: string) => Promise<EntityDetailDto>;
  onUploadEvidence: (type: "license" | "proof_of_purchase", file: File) => Promise<void>;
  onSyncEntity: (id: number) => Promise<void>;
}): React.ReactElement {
  const { form, setForm, tr, disabled } = props;
  const topGenres = useMemo(() => props.genres.filter(g => g.depth === 0), [props.genres]);
  const [territoryOpen, setTerritoryOpen] = useState(false);
  const allCountryCodes = useMemo(
    () => props.territories.flatMap(g => g.countries.map(c => c.code)),
    [props.territories],
  );

  const subgenreGroups = useMemo(() => {
    const parents = new Map(props.genres.filter(g => g.depth === 0).map(g => [g.code, g]));
    const groups = new Map<string, { label: string; items: GenreDto[] }>();
    for (const g of props.genres) {
      if (g.depth < 1) continue;
      const parent = g.parent_code ? parents.get(g.parent_code) : undefined;
      const key = g.parent_code ?? "__other__";
      const label = parent ? genreLabel(parent, props.lang) : tr("builder.metadata.subgenre_other");
      if (!groups.has(key)) groups.set(key, { label, items: [] });
      groups.get(key)!.items.push(g);
    }
    return Array.from(groups.values()).filter(g => g.items.length > 0);
  }, [props.genres, props.lang, tr]);

  const [countryQuery, setCountryQuery] = useState("");
  const evidence = props.evidence ?? {};

  // ACR 告警详情来自独立接口（全量命中明细）。
  const acr = useAcrSync(props.onLoadAcr, props.onLoadSync);

  const langOptions = useMemo(() => {
    const freq: LanguageDto[] = [];
    const other: LanguageDto[] = [];
    for (const l of props.languages) {
      if (FREQUENT_LANGUAGE_CODES.includes(l.code.toLowerCase())) freq.push(l);
      else other.push(l);
    }
    return { freq, other };
  }, [props.languages]);

  return (
    <div className="space-y-6">
      {/* 主体 */}
      <section className="panel">
        <div className="border-b px-6 py-4" style={{ borderColor: "var(--border-primary)" }}>
          <span className="label-mono">{tr("builder.metadata.entities_heading")}</span>
        </div>
        <div className="grid grid-cols-1 gap-5 p-6 md:grid-cols-2">
          <div>
            <EntitySelect label={tr("builder.metadata.artist")} value={form.primary_artist_id} disabled={disabled}
              onChange={v => setForm(f => f && { ...f, primary_artist_id: v })} items={props.artists} tr={tr}
              onCreate={n => props.onNewEntity("artist", n)} />
            <EntitySyncBadge tr={tr} entity={props.entityMap.get(Number(form.primary_artist_id))} disabled={disabled}
              syncConfigured={props.syncConfigured} onSync={props.onSyncEntity} />
          </div>
          <div>
            <EntitySelect label={tr("builder.metadata.label")} value={form.label_id} disabled={disabled}
              onChange={v => setForm(f => f && { ...f, label_id: v })} items={props.labels} tr={tr}
              onCreate={n => props.onNewEntity("label", n)} />
            <EntitySyncBadge tr={tr} entity={props.entityMap.get(Number(form.label_id))} disabled={disabled}
              syncConfigured={props.syncConfigured} onSync={props.onSyncEntity} />
          </div>
          <div>
            <EntitySelect label={tr("builder.metadata.publisher_entity")} value={form.publisher_id} disabled={disabled}
              onChange={v => setForm(f => f && { ...f, publisher_id: v })} items={props.publishers} tr={tr}
              onCreate={n => props.onNewEntity("publisher", n)} />
            <EntitySyncBadge tr={tr} entity={props.entityMap.get(Number(form.publisher_id))} disabled={disabled}
              syncConfigured={props.syncConfigured} onSync={props.onSyncEntity} />
          </div>
          <label className="block">
            <span className="label-mono">{tr("builder.metadata.publisher_name")}</span>
            <input className={INPUT + " mt-1.5"} style={borderStyle} value={form.publisher} disabled={disabled}
              onChange={e => setForm(f => f && { ...f, publisher: e.target.value })} />
          </label>
        </div>
        {form.release_type === "COMPILATION" ? (
          <div className="mx-6 mb-6 rounded-md border px-4 py-3 text-xs" style={{ borderColor: "var(--border-primary)", backgroundColor: "var(--bg-tertiary)", color: "var(--fg-secondary)" }}>
            {tr("builder.metadata.compilation_hint")}
          </div>
        ) : null}
      </section>

      {/* 发行信息 */}
      <section className="panel">
        <div className="border-b px-6 py-4" style={{ borderColor: "var(--border-primary)" }}>
          <span className="label-mono">{tr("builder.metadata.release_heading")}</span>
        </div>
        <div className="grid grid-cols-1 gap-5 p-6 md:grid-cols-2">
          <label className="block">
            <span className="label-mono">{tr("builder.metadata.release_date")}</span>
            <input type="date" className={INPUT + " mt-1.5"} style={borderStyle} value={form.release_date} disabled={disabled}
              min={todayIso()} onChange={e => setForm(f => f && { ...f, release_date: e.target.value })} />
            <span className="mt-1 block text-xs" style={{ color: "var(--fg-muted)" }}>{tr("builder.metadata.release_date_hint")}</span>
          </label>
          <label className="block">
            <span className="label-mono">{tr("builder.metadata.original_date")}</span>
            <input type="date" className={INPUT + " mt-1.5"} style={borderStyle} value={form.original_date} disabled={disabled}
              onChange={e => setForm(f => f && { ...f, original_date: e.target.value })} />
          </label>
          <label className="block">
            <span className="label-mono">{tr("builder.metadata.language")}</span>
            <select className={INPUT + " mt-1.5"} style={borderStyle} value={form.language} disabled={disabled}
              onChange={e => setForm(f => f && { ...f, language: e.target.value })}>
              <option value="">—</option>
              <optgroup label={tr("builder.metadata.language_frequent")}>
                {langOptions.freq.map(l => <option key={l.code} value={l.code}>{languageLabel(l, props.lang)}</option>)}
              </optgroup>
              <optgroup label={tr("builder.metadata.language_all")}>
                {langOptions.other.map(l => <option key={l.code} value={l.code}>{languageLabel(l, props.lang)}</option>)}
              </optgroup>
            </select>
          </label>
          <label className="block">
            <span className="label-mono">{tr("builder.metadata.catalogue_number")}</span>
            <input className={INPUT + " mt-1.5"} style={borderStyle} value={form.catalogue_number} disabled={disabled}
              onChange={e => setForm(f => f && { ...f, catalogue_number: e.target.value })} />
          </label>
          <label className="block">
            <span className="label-mono">{tr("builder.metadata.genre")}</span>
            <select className={INPUT + " mt-1.5"} style={borderStyle} value={form.primary_genre} disabled={disabled}
              onChange={e => setForm(f => f && { ...f, primary_genre: e.target.value })}>
              <option value="">{tr("builder.metadata.genre_none")}</option>
              {topGenres.map(g => <option key={g.code} value={g.code}>{genreLabel(g, props.lang)}</option>)}
            </select>
          </label>
          <label className="block">
            <span className="label-mono">{tr("builder.metadata.subgenre")}</span>
            <select className={INPUT + " mt-1.5"} style={borderStyle} value={form.move_music_subgenre} disabled={disabled}
              onChange={e => setForm(f => f && { ...f, move_music_subgenre: e.target.value })}>
              <option value="">{tr("builder.metadata.subgenre_none")}</option>
              {subgenreGroups.map(grp => (
                <optgroup key={grp.label} label={grp.label}>
                  {grp.items.map(g => <option key={g.code} value={g.code}>{genreLabel(g, props.lang)}</option>)}
                </optgroup>
              ))}
            </select>
          </label>
          <label className="flex items-start gap-2 pt-6">
            <input type="checkbox" className="mt-1" checked={form.explicit} disabled={disabled} onChange={e => setForm(f => f && { ...f, explicit: e.target.checked })} />
            <span>
              <span className="text-sm" style={{ color: "var(--fg-secondary)" }}>{tr("builder.metadata.explicit")}</span>
              <span className="mt-0.5 block text-xs" style={{ color: "var(--fg-muted)" }}>{tr("builder.metadata.explicit_hint")}</span>
            </span>
          </label>
          <label className="flex items-start gap-2 pt-6 opacity-70">
            <input type="checkbox" className="mt-1" checked={form.dolby_atmos} disabled onChange={() => {}} />
            <span>
              <span className="flex items-center gap-2 text-sm" style={{ color: "var(--fg-secondary)" }}>
                {tr("builder.metadata.dolby_atmos")}
                <span className="rounded border px-1.5 py-0.5 font-mono text-[10px]" style={{ borderColor: "var(--border-primary)", color: "var(--fg-muted)" }}>{tr("builder.metadata.coming_soon")}</span>
              </span>
              <span className="mt-0.5 block text-xs" style={{ color: "var(--fg-muted)" }}>{tr("builder.metadata.dolby_atmos_disabled")}</span>
            </span>
          </label>
        </div>
      </section>

      {/* 版权与声明 */}
      <section className="panel">
        <div className="border-b px-6 py-4" style={{ borderColor: "var(--border-primary)" }}>
          <span className="label-mono">{tr("builder.metadata.rights_heading")}</span>
        </div>
        <div className="grid grid-cols-1 gap-5 p-6 md:grid-cols-2">
          <label className="block">
            <span className="label-mono">{tr("builder.metadata.publisher_year")}</span>
            <input className={INPUT + " mt-1.5"} style={borderStyle} value={form.publisher_year} disabled={disabled}
              onChange={e => setForm(f => f && { ...f, publisher_year: e.target.value })} placeholder="2026" />
          </label>
          <label className="block">
            <span className="label-mono">{tr("builder.metadata.copyright_holder")}</span>
            <input className={INPUT + " mt-1.5"} style={borderStyle} value={form.copyright_holder} disabled={disabled}
              onChange={e => setForm(f => f && { ...f, copyright_holder: e.target.value })} />
          </label>
          <label className="block">
            <span className="label-mono">{tr("builder.metadata.copyright_holder_year")}</span>
            <input className={INPUT + " mt-1.5"} style={borderStyle} value={form.copyright_holder_year} disabled={disabled}
              onChange={e => setForm(f => f && { ...f, copyright_holder_year: e.target.value })} placeholder="2026" />
          </label>
        </div>
      </section>

      {/* 贡献者（发行级） */}
      <ContributorsPanel
        tr={tr} disabled={disabled} contributors={form.contributors}
        entities={props.artists}
        releaseType={form.release_type}
        onChange={c => setForm(f => f && { ...f, contributors: c })}
        heading={tr("builder.metadata.contributors_heading")}
        hint={tr("builder.metadata.contributors_hint")}
      />

      {/* 区域 */}
      <section className="panel">
        <button type="button" className="flex w-full items-center justify-between border-b px-6 py-4 text-left"
          style={{ borderColor: "var(--border-primary)" }} onClick={() => setTerritoryOpen(o => !o)}>
          <span>
            <span className="label-mono">{tr("builder.metadata.territory_heading")}</span>
            <span className="mt-1 block text-xs" style={{ color: "var(--fg-muted)" }}>
              {tr(`builder.metadata.territory_${form.territory || "worldwide"}`)}
            </span>
          </span>
          <ChevronDown size={16} style={{ color: "var(--fg-muted)", transform: territoryOpen ? "rotate(180deg)" : "none" }} />
        </button>
        {territoryOpen ? (
          <div className="space-y-4 p-6">
            <label className="block max-w-xs">
              <span className="label-mono">{tr("builder.metadata.territory_mode")}</span>
              <select className={INPUT + " mt-1.5"} style={borderStyle} value={form.territory} disabled={disabled}
                onChange={e => setForm(f => f && { ...f, territory: e.target.value })}>
                {WORKPLACE_TERRITORY_MODE.map(m => <option key={m} value={m}>{tr(`builder.metadata.territory_${m}`)}</option>)}
              </select>
            </label>
            {form.territory !== "worldwide" ? (
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <input className={INPUT + " max-w-xs"} style={borderStyle} value={countryQuery} disabled={disabled}
                    onChange={e => setCountryQuery(e.target.value)} placeholder={tr("builder.metadata.country_search")} />
                  <button type="button" className="text-xs underline underline-offset-2" style={{ color: "var(--accent)" }}
                    disabled={disabled}
                    onClick={() => setForm(f => f && ({ ...f, countries: f.territory === "select" ? allCountryCodes : [] }))}>
                    {form.territory === "select" ? tr("builder.metadata.select_all") : tr("builder.metadata.clear_all")}
                  </button>
                </div>
                <div className="mt-3 max-h-72 space-y-3 overflow-y-auto rounded-md border p-3" style={{ borderColor: "var(--border-primary)" }}>
                {props.territories.map(grp => {
                  const q = countryQuery.trim().toLowerCase();
                  const items = q ? grp.countries.filter(c => c.name.toLowerCase().includes(q) || c.code.toLowerCase().includes(q)) : grp.countries;
                  if (items.length === 0) return null;
                  return (
                    <div key={grp.continent}>
                      <div className="label-mono">{grp.continent}</div>
                      <div className="mt-1 grid grid-cols-2 gap-1 sm:grid-cols-3">
                        {items.map(c => {
                          const checked = form.countries.includes(c.code);
                          return (
                            <label key={c.code} className="flex items-center gap-2 text-xs" style={{ color: "var(--fg-secondary)" }}>
                              <input type="checkbox" checked={checked} disabled={disabled} onChange={e => {
                                setForm(f => {
                                  if (!f) return f;
                                  const next = e.target.checked ? [...f.countries, c.code] : f.countries.filter(x => x !== c.code);
                                  return { ...f, countries: next };
                                });
                              }} />
                              <span className="truncate">{c.name} · {c.code}</span>
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
              <p className="mt-2 text-xs" style={{ color: "var(--fg-muted)" }}>
                {tr("builder.metadata.countries_selected", { n: form.countries.length })}
              </p>
            </div>
          ) : null}
          </div>
        ) : null}
      </section>

      {/* YouTube CID 声明（对齐上游 DISTRIBUTION 区块） */}
      <section className="panel">
        <div className="border-b px-6 py-4" style={{ borderColor: "var(--border-primary)" }}>
          <span className="label-mono">{tr("builder.metadata.cid_heading")}</span>
        </div>
        <div className="space-y-4 p-6">
          <label className="flex items-start gap-3">
            <input type="checkbox" className="mt-1" checked={form.youtube_declaration} disabled={disabled}
              onChange={e => setForm(f => f && { ...f, youtube_declaration: e.target.checked })} />
            <span>
              <span className="text-sm" style={{ color: "var(--fg-secondary)" }}>{tr("builder.metadata.youtube_declaration")}</span>
              <span className="mt-0.5 block text-xs" style={{ color: "var(--fg-muted)" }}>{tr("builder.metadata.youtube_declaration_hint")}</span>
            </span>
          </label>
          <label className="block max-w-md">
            <span className="label-mono">{tr("builder.metadata.cid_strategy")}</span>
            <select className={INPUT + " mt-1.5"} style={borderStyle} value={form.youtube_cid_strategy} disabled={disabled || !form.youtube_declaration}
              onChange={e => setForm(f => f && { ...f, youtube_cid_strategy: e.target.value })}>
              {WORKPLACE_YOUTUBE_CID_STRATEGY.map(s => {
                const k = cidStrategyKey(s);
                return <option key={s} value={s}>{k ? tr(`builder.metadata.${k}`) : s}</option>;
              })}
            </select>
            {cidStrategyKey(form.youtube_cid_strategy) ? (
              <span className="mt-1 block text-xs" style={{ color: "var(--fg-muted)" }}>
                {tr(`builder.metadata.${cidStrategyKey(form.youtube_cid_strategy)}_desc`)}
              </span>
            ) : null}
          </label>
        </div>
      </section>

      {/* 内容版权声明 */}
      <section className="panel">
        <div className="flex items-center justify-between border-b px-6 py-4" style={{ borderColor: "var(--border-primary)" }}>
          <span className="label-mono">{tr("builder.metadata.declaration_heading")}</span>
          <span className="rounded border px-2 py-0.5 font-mono text-[10px]" style={{ borderColor: "var(--accent)", color: "var(--accent)" }}>
            {tr("builder.metadata.declaration_required")}
          </span>
        </div>
        <div className="space-y-3 p-6">
          <p className="text-xs" style={{ color: "var(--fg-muted)" }}>{tr("builder.metadata.declaration_hint")}</p>
          <select className={INPUT + " max-w-xl"} style={borderStyle}
            value={form.content_declaration != null ? String(form.content_declaration) : ""}
            disabled={disabled}
            onChange={e => setForm(f => f && { ...f, content_declaration: e.target.value ? Number(e.target.value) : null })}>
            <option value="">{tr("builder.metadata.declaration_placeholder")}</option>
            {WORKPLACE_CONTENT_DECLARATION_VALUES.map(v => (
              <option key={v} value={v}>{tr(`builder.metadata.declaration_${v}`)}</option>
            ))}
          </select>

          {form.content_declaration === 4 || form.content_declaration === 5 ? (
            <div className="mt-3 rounded-md border p-4" style={{ borderColor: "var(--border-primary)", backgroundColor: "var(--bg-tertiary)" }}>
              <span className="label-mono">
                {form.content_declaration === 4 ? tr("builder.metadata.evidence_license") : tr("builder.metadata.evidence_proof")}
              </span>
              <p className="mt-1 text-xs" style={{ color: "var(--fg-muted)" }}>
                {form.content_declaration === 4 ? tr("builder.metadata.evidence_license_hint") : tr("builder.metadata.evidence_proof_hint")}
              </p>
              <EvidenceUpload
                tr={tr} disabled={disabled}
                type={form.content_declaration === 4 ? "license" : "proof_of_purchase"}
                uploaded={!!(evidence[form.content_declaration === 4 ? "license" : "proof_of_purchase"])}
                onUpload={props.onUploadEvidence}
              />
            </div>
          ) : null}

          {acr.view && hasAcrContent(acr.view) ? (
            <AcrPanel
              acr={acr.view} tr={tr}
              declarationFallback={form.content_declaration}
              reason={acr.reason}
            />
          ) : (
            <div className="mt-3 flex items-start gap-3 rounded-md border px-4 py-3" style={{ borderColor: "rgba(245,158,11,0.4)", backgroundColor: "rgba(245,158,11,0.06)" }}>
              <AlertCircle size={15} className="mt-0.5 shrink-0" style={{ color: "#f59e0b" }} />
              <span className="text-xs leading-relaxed" style={{ color: "var(--fg-secondary)" }}>{tr("builder.metadata.acr_guidance")}</span>
            </div>
          )}
        </div>
      </section>

      {/* 上架门店 */}
      <StoresPanel
        tr={tr} disabled={disabled} rules={props.dspRules}
        youtubeDeclaration={form.youtube_declaration}
        selected={form.move_music_stores}
        onChange={ids => setForm(f => f && { ...f, move_music_stores: ids })}
      />
    </div>
  );
}

// ===== 贡献者面板 =====
function ContributorsPanel(props: {
  tr: Tr; disabled: boolean; contributors: ContributorDto[]; entities: EntitySummaryDto[];
  releaseType: string; onChange: (c: ContributorDto[]) => void; heading: string; hint?: string;
}): React.ReactElement {
  const { tr, disabled } = props;
  // 单曲/EP/专辑只能有 1 位主艺人，不开放 Primary Artist；COMPILATION 允许多位主艺人。
  const roles = props.releaseType === "COMPILATION"
    ? RELEASE_CONTRIBUTOR_ROLES
    : RELEASE_CONTRIBUTOR_ROLES.filter(r => r !== "Primary Artist");
  const addRole = roles[0] ?? "Featured Artist";
  return (
    <section className="panel">
      <div className="flex items-center justify-between border-b px-6 py-4" style={{ borderColor: "var(--border-primary)" }}>
        <div>
          <span className="label-mono">{props.heading}</span>
          {props.hint ? <div className="mt-1 text-[11px]" style={{ color: "var(--fg-muted)" }}>{props.hint}</div> : null}
        </div>
        <button className="btn-ghost !px-2 !py-1 text-xs" disabled={disabled}
          onClick={() => props.onChange([...props.contributors, { role: addRole, entity_type: null, entity_id: null, entity_name: null, name: null }])}>
          <Plus size={12} /> {tr("builder.metadata.add_contributor")}
        </button>
      </div>
      <div className="p-6">
        {props.contributors.length === 0 ? (
          <p className="text-xs" style={{ color: "var(--fg-muted)" }}>{tr("builder.metadata.no_contributors")}</p>
        ) : (
          <div className="space-y-2">
            {props.contributors.map((c, idx) => {
              const role = normalizeContributorRole(c.role ?? "", roles);
              const roleInList = roles.some(r => r.toLowerCase() === role.toLowerCase());
              const entityKnown = c.entity_id != null && props.entities.some(a => a.id === c.entity_id);
              return (
                <div key={idx} className="flex items-center gap-2">
                  <select className={SMALL} style={borderStyle} value={role} disabled={disabled}
                    onChange={e => props.onChange(props.contributors.map((x, i) => (i === idx ? { ...x, role: e.target.value } : x)))}>
                    {!roleInList ? <option value="">{tr("builder.metadata.select_role")}</option> : null}
                    {roles.map(r => <option key={r} value={r}>{tr(`builder.roles.${roleLabelKey(r)}`)}</option>)}
                    {role && !roleInList ? <option value={role}>{role}</option> : null}
                  </select>
                  <select className={SMALL + " flex-1"} style={borderStyle}
                    value={c.entity_id != null ? String(c.entity_id) : ""} disabled={disabled}
                    onChange={e => {
                      const id = e.target.value ? Number(e.target.value) : null;
                      const name = props.entities.find(a => a.id === id)?.name ?? null;
                      props.onChange(props.contributors.map((x, i) => (i === idx
                        ? { ...x, entity_type: id != null ? "artist" : null, entity_id: id, entity_name: name }
                        : x)));
                    }}>
                    <option value="">{tr("builder.metadata.entity_optional")}</option>
                    {c.entity_id != null && !entityKnown ? (
                      <option value={String(c.entity_id)}>{c.entity_name ?? `#${c.entity_id}`}</option>
                    ) : null}
                    {props.entities.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
                  </select>
                  <input className={SMALL + " flex-1"} style={borderStyle}
                    value={c.name ?? ""} placeholder={tr("builder.metadata.name_placeholder")}
                    disabled={disabled}
                    onChange={e => props.onChange(props.contributors.map((x, i) => (i === idx ? { ...x, name: e.target.value } : x)))} />
                  <button className="btn-ghost !px-2 !py-1" disabled={disabled}
                    onClick={() => props.onChange(props.contributors.filter((_, i) => i !== idx))}>
                    <Trash2 size={12} />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}

// ===== 声明证据上传 =====
function EvidenceUpload(props: {
  tr: Tr; disabled: boolean; type: "license" | "proof_of_purchase"; uploaded: boolean;
  onUpload: (type: "license" | "proof_of_purchase", file: File) => Promise<void>;
}): React.ReactElement {
  const ref = useRef<HTMLInputElement>(null);
  const accept = props.type === "license" ? "application/pdf" : "application/pdf,image/jpeg,image/png";
  return (
    <div className="mt-3 flex items-center gap-3">
      <input ref={ref} type="file" accept={accept} className="hidden"
        onChange={e => { const f = e.target.files?.[0]; if (f) void props.onUpload(props.type, f); e.target.value = ""; }} />
      <button className="btn-ghost" disabled={props.disabled} onClick={() => ref.current?.click()}>
        <Upload size={14} /> {props.tr("builder.metadata.evidence_upload")}
      </button>
      {props.uploaded ? (
        <span className="flex items-center gap-1 text-xs" style={{ color: "var(--success)" }}>
          <CheckCircle2 size={13} /> {props.tr("builder.metadata.evidence_attached")}
        </span>
      ) : (
        <span className="text-xs" style={{ color: "var(--fg-muted)" }}>{props.tr("builder.metadata.evidence_missing")}</span>
      )}
    </div>
  );
}

// ===== 门店面板 =====
function StoresPanel(props: {
  tr: Tr; disabled: boolean; rules: DspRuleDto[]; youtubeDeclaration: boolean;
  selected: string[]; onChange: (ids: string[]) => void;
}): React.ReactElement {
  const { tr, rules, youtubeDeclaration } = props;
  const selectedSet = useMemo(() => new Set(props.selected), [props.selected]);
  const [open, setOpen] = useState(false);

  const isDisabled = useCallback((r: DspRuleDto): boolean => {
    if (r.is_sla_plan && !SLA_ENABLED) return true;
    const sid = r.store_id;
    if (youtubeDeclaration) return sid === YOUTUBE_PREMIUM_ONLY_STORE_ID;
    return YOUTUBE_FALSE_EXCLUDED_STORE_IDS.includes(sid);
  }, [youtubeDeclaration]);

  const isLocked = useCallback((r: DspRuleDto): boolean => {
    if (isDisabled(r)) return false;
    if (youtubeDeclaration && r.store_id === YOUTUBE_CID_BUNDLE_STORE_ID) return true;
    return r.is_mandatory;
  }, [youtubeDeclaration, isDisabled]);

  const groups = useMemo(() => {
    const g = { mandatory: [] as DspRuleDto[], sla: [] as DspRuleDto[], optional: [] as DspRuleDto[] };
    for (const r of rules) {
      if (r.is_mandatory) g.mandatory.push(r);
      else if (r.is_sla_plan) g.sla.push(r);
      else g.optional.push(r);
    }
    return g;
  }, [rules]);

  const mandatorySelectedCount = useMemo(
    () => groups.mandatory.filter(r => selectedSet.has(r.store_id)).length,
    [groups.mandatory, selectedSet],
  );
  const missingMandatory = useMemo(
    () => groups.mandatory.filter(r => !selectedSet.has(r.store_id)),
    [groups.mandatory, selectedSet],
  );

  const ruleBadge = useCallback((r: DspRuleDto): string | null => {
    if (r.is_mandatory) return tr("builder.metadata.rule_mandatory");
    if (r.is_sla_plan) return tr("builder.metadata.rule_sla");
    if (CONDITIONAL_STORE_IDS.includes(r.store_id)) return tr("builder.metadata.rule_conditional");
    return null;
  }, [tr]);

  // 锁定项必须始终选中；失效项必须移除
  useEffect(() => {
    const next = new Set(props.selected);
    let changed = false;
    for (const r of rules) {
      if (isDisabled(r) && next.has(r.store_id)) { next.delete(r.store_id); changed = true; }
      if (isLocked(r) && !next.has(r.store_id)) { next.add(r.store_id); changed = true; }
    }
    if (changed) props.onChange(Array.from(next));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rules, youtubeDeclaration]);

  function toggle(r: DspRuleDto, on: boolean): void {
    const next = new Set(props.selected);
    if (on) next.add(r.store_id); else next.delete(r.store_id);
    props.onChange(Array.from(next));
  }

  function toggleAllOptional(on: boolean): void {
    const next = new Set(props.selected);
    for (const r of groups.optional) {
      if (isDisabled(r) || isLocked(r)) continue;
      if (on) next.add(r.store_id); else next.delete(r.store_id);
    }
    props.onChange(Array.from(next));
  }

  const renderGroup = (label: string, items: DspRuleDto[]): React.ReactNode => {
    if (items.length === 0) return null;
    return (
      <div>
        <div className="label-mono">{label} · {items.length}</div>
        <div className="mt-2 grid grid-cols-1 gap-1 sm:grid-cols-2">
          {items.map(r => {
            const disabled = isDisabled(r);
            const locked = isLocked(r);
            const checked = locked || selectedSet.has(r.store_id);
            const badge = ruleBadge(r);
            const youtubePremiumHint = youtubeDeclaration && r.store_id === YOUTUBE_PREMIUM_ONLY_STORE_ID;
            return (
              <label key={r.store_id} className="flex items-start gap-2 text-xs" style={{ color: disabled ? "var(--fg-muted)" : "var(--fg-secondary)", opacity: disabled ? 0.5 : 1 }}>
                <input type="checkbox" className="mt-0.5" checked={checked} disabled={props.disabled || disabled || locked}
                  onChange={e => toggle(r, e.target.checked)} />
                <span className="min-w-0">
                  <span className="flex items-center gap-2">
                    <span className="truncate">{r.dsp_name}</span>
                    {badge ? <span className="shrink-0 rounded border px-1 py-0.5 font-mono text-[9px]" style={{ borderColor: "rgba(245,158,11,0.4)", color: "#f59e0b" }}>{badge}</span> : null}
                  </span>
                  {youtubePremiumHint ? <span className="mt-0.5 block text-[10px]" style={{ color: "var(--fg-muted)" }}>{tr("builder.metadata.youtube_premium_disabled")}</span> : null}
                </span>
              </label>
            );
          })}
        </div>
      </div>
    );
  };

  return (
    <section className="panel">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b px-6 py-4" style={{ borderColor: "var(--border-primary)" }}>
        <button type="button" className="flex items-center gap-2 text-left" onClick={() => setOpen(o => !o)}>
          <span className="label-mono">{tr("builder.metadata.stores_heading")}</span>
          <span className="font-mono text-[11px]" style={{ color: "var(--fg-muted)" }}>
            {tr("builder.metadata.mandatory_selected")} <b style={{ color: "var(--fg-primary)" }}>{mandatorySelectedCount}</b>/{groups.mandatory.length}
          </span>
          <ChevronDown size={15} style={{ color: "var(--fg-muted)", transform: open ? "rotate(180deg)" : "none" }} />
        </button>
        {open ? (
          <label className="flex items-center gap-2 text-xs" style={{ color: "var(--fg-secondary)" }}>
            <input type="checkbox" disabled={props.disabled}
              checked={groups.optional.length > 0 && groups.optional.filter(r => !isDisabled(r) && !isLocked(r)).every(r => selectedSet.has(r.store_id))}
              onChange={e => toggleAllOptional(e.target.checked)} />
            {tr("builder.metadata.stores_select_all")}
          </label>
        ) : null}
      </div>
      {open ? (
      <div className="space-y-4 p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs" style={{ color: "var(--fg-muted)" }}>{tr("builder.metadata.stores_hint")}</p>
          <div className="font-mono text-[11px]" style={{ color: "var(--fg-muted)" }}>
            <span>{tr("builder.metadata.mandatory_selected")} <b style={{ color: "var(--fg-primary)" }}>{mandatorySelectedCount}</b>/{groups.mandatory.length}</span>
            {missingMandatory.length > 0 ? (
              <span className="ml-2" style={{ color: "#f59e0b" }}>{tr("builder.metadata.missing")} {missingMandatory.map(r => r.dsp_name).join(", ")}</span>
            ) : null}
          </div>
        </div>
        {rules.length === 0 ? (
          <p className="text-xs" style={{ color: "var(--fg-muted)" }}>{tr("builder.metadata.stores_empty")}</p>
        ) : (
          <>
            {renderGroup(tr("builder.metadata.stores_mandatory"), groups.mandatory)}
            {renderGroup(tr("builder.metadata.stores_sla"), groups.sla)}
            {renderGroup(tr("builder.metadata.stores_optional"), groups.optional)}
            <div className="space-y-1 rounded-md border px-4 py-3 text-[11px] leading-relaxed" style={{ borderColor: "var(--border-primary)", backgroundColor: "var(--bg-tertiary)", color: "var(--fg-muted)" }}>
              <div>{tr("builder.metadata.stores_legend_1")}</div>
              <div>{tr("builder.metadata.stores_legend_2")}</div>
              <div>{tr("builder.metadata.stores_legend_3")}</div>
            </div>
          </>
        )}
      </div>
      ) : null}
    </section>
  );
}

// ===== Step 3: ASSET UPLOAD =====
interface UploadQueueItem { id: number; name: string; statusText: string; progress: number }

function AssetsStep(props: {
  draft: ReleaseDraftDto; tr: Tr; lang: string; busy: boolean; editable: boolean;
  genres: GenreDto[]; languages: LanguageDto[];
  entityMap: Map<number, EntityDetailDto>; syncConfigured: boolean;
  releaseGenre: string; releaseSubgenre: string;
  onApplyGenreToAll: (genre: string, subgenre: string) => Promise<void>;
  onGoToMetadata: () => void;
  onUploadCover: (file: File) => Promise<void>;
  onUploadTracks: (files: File[]) => Promise<void>;
  onUploadTrackAudio: (trackId: number, file: File, onProgress?: (pct: number) => void) => Promise<void>;
  onPatchTrack: (trackId: number, patch: Record<string, unknown>) => Promise<void>;
  onContributors: (trackId: number, contributors: ContributorDto[]) => Promise<void>;
  onApplyContributorsToAll: (contributors: ContributorDto[]) => Promise<void>;
  onSearchEntities: (type: "artist" | "publisher" | "contributor", q: string) => Promise<EntityDetailDto[]>;
  onDeleteTrack: (trackId: number) => Promise<void>;
  onReorder: (tracks: ReleaseDraftTrackDto[]) => Promise<void>;
  onOpenCandidates: () => void;
  onResolvePreview: (key: string) => Promise<string | null>;
}): React.ReactElement {
  const { draft, tr } = props;
  const coverRef = useRef<HTMLInputElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [queue, setQueue] = useState<UploadQueueItem[]>([]);
  const [aiBulkApplying, setAiBulkApplying] = useState(false);
  const [inheritApplying, setInheritApplying] = useState(false);
  const [inheritConfirmOpen, setInheritConfirmOpen] = useState(false);
  const [inheritConflicts, setInheritConflicts] = useState(0);
  const [coverPhase, setCoverPhase] = useState<"" | "validating" | "uploading">("");
  const [coverError, setCoverError] = useState<string | null>(null);
  const [coverSuccess, setCoverSuccess] = useState<string | null>(null);
  const [creditsTrackId, setCreditsTrackId] = useState<number | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ReleaseDraftTrackDto | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [audioUploadingId, setAudioUploadingId] = useState<number | null>(null);
  const [audioProgress, setAudioProgress] = useState<number | null>(null);
  const [dragId, setDragId] = useState<number | null>(null);
  const [overId, setOverId] = useState<number | null>(null);
  const [overInsert, setOverInsert] = useState<"before" | "after">("before");
  const queueSeq = useRef(0);
  const disabled = props.busy || !props.editable;
  const coverBusy = coverPhase !== "";

  const releaseGenre = props.releaseGenre.trim();
  const releaseSubgenre = props.releaseSubgenre.trim();
  const hasInheritTarget = Boolean(releaseGenre || releaseSubgenre);
  const genreName = (code: string): string => {
    const g = props.genres.find(x => x.code === code);
    return g ? genreLabel(g, props.lang) : code;
  };
  const inheritGenreLabel = releaseGenre ? genreName(releaseGenre) : "—";
  const inheritSubgenreLabel = releaseSubgenre ? genreName(releaseSubgenre) : "—";

  function countInheritConflicts(): number {
    let count = 0;
    for (const t of props.draft.tracks) {
      const currentGenre = (t.genre_code ?? "").trim();
      const currentSubgenre = (t.subgenre_code ?? "").trim();
      if (releaseGenre && currentGenre && currentGenre !== releaseGenre) {
        count += 1;
        continue;
      }
      if (releaseSubgenre && currentSubgenre && currentSubgenre !== releaseSubgenre) count += 1;
    }
    return count;
  }

  async function confirmInherit(): Promise<void> {
    if (inheritApplying || !hasInheritTarget) return;
    setInheritApplying(true);
    setInheritConfirmOpen(false);
    try {
      await props.onApplyGenreToAll(releaseGenre, releaseSubgenre);
    } finally {
      setInheritApplying(false);
    }
  }

  function requestInherit(): void {
    if (inheritApplying || disabled || !hasInheritTarget) return;
    const conflicts = countInheritConflicts();
    if (conflicts > 0) {
      setInheritConflicts(conflicts);
      setInheritConfirmOpen(true);
      return;
    }
    void confirmInherit();
  }

  async function handleUpload(files: File[]): Promise<void> {
    const items: UploadQueueItem[] = files.map(f => ({ id: ++queueSeq.current, name: f.name, statusText: "QUEUED", progress: 0 }));
    setQueue(items);
    setQueue(q => q.map(it => ({ ...it, statusText: "UPLOADING...", progress: 10 })));
    try {
      await props.onUploadTracks(files);
      setQueue(q => q.map(it => ({ ...it, statusText: "DONE", progress: 100 })));
    } catch (e) {
      setQueue(q => q.map(it => ({ ...it, statusText: "FAILED", progress: 100 })));
      throw e;
    }
  }

  async function applyAiDeclaration(value: string): Promise<void> {
    if (!value) return;
    setAiBulkApplying(true);
    try {
      for (const t of draft.tracks) {
        // 上游只接受 meta_data，AI 声明也须并入 meta_data。
        await props.onPatchTrack(t.id, { meta_data: { ...(t.meta_data ?? {}), ai_declaration: value } });
      }
    } finally {
      setAiBulkApplying(false);
    }
  }

  async function handleCover(file: File): Promise<void> {
    if (coverBusy) return;
    setCoverError(null);
    setCoverSuccess(null);
    if (!COVER_MIME.includes(file.type)) {
      setCoverError(tr("builder.assets.cover_type_error"));
      return;
    }
    if (file.size > MAX_COVER_BYTES) {
      setCoverError(tr("builder.assets.cover_size_error", { size: (file.size / 1024 / 1024).toFixed(1) }));
      return;
    }
    setCoverPhase("validating");
    try {
      const dims = await readImageSize(file);
      if (dims.width !== 3000 || dims.height !== 3000) {
        setCoverError(tr("builder.assets.cover_dimension_error", { width: dims.width, height: dims.height }));
        return;
      }
    } catch {
      setCoverError(tr("builder.assets.cover_type_error"));
      return;
    } finally {
      setCoverPhase("");
    }
    setCoverPhase("uploading");
    try {
      await props.onUploadCover(file);
      setCoverSuccess(tr("builder.assets.cover_success"));
    } catch (e) {
      setCoverError(e instanceof Error ? e.message : tr("builder.assets.cover_upload_failed"));
    } finally {
      setCoverPhase("");
    }
  }

  async function handleTrackAudio(trackId: number, file: File): Promise<void> {
    if (audioUploadingId != null) return;
    setAudioUploadingId(trackId);
    setAudioProgress(0);
    try { await props.onUploadTrackAudio(trackId, file, pct => setAudioProgress(pct)); }
    catch { /* 错误由上层错误横幅提示 */ }
    finally { setAudioUploadingId(null); setAudioProgress(null); }
  }

  async function confirmDelete(): Promise<void> {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    try {
      await props.onDeleteTrack(deleteTarget.id);
      setDeleteTarget(null);
    } finally { setDeleting(false); }
  }

  /** 拖拽落点：按落点相对位置插入并整体持久化顺序。 */
  function dropTrack(targetId: number): void {
    const fromId = dragId;
    const mode = overInsert;
    setDragId(null); setOverId(null);
    if (fromId == null || fromId === targetId) return;
    const fromIdx = draft.tracks.findIndex(t => t.id === fromId);
    const toIdx = draft.tracks.findIndex(t => t.id === targetId);
    if (fromIdx < 0 || toIdx < 0) return;
    const next = [...draft.tracks];
    const [moved] = next.splice(fromIdx, 1);
    if (!moved) return;
    let insertIdx = toIdx + (mode === "after" ? 1 : 0);
    if (fromIdx < insertIdx) insertIdx -= 1;
    insertIdx = Math.max(0, Math.min(next.length, insertIdx));
    next.splice(insertIdx, 0, moved);
    void props.onReorder(next);
  }

  const creditsTrack = creditsTrackId != null ? draft.tracks.find(t => t.id === creditsTrackId) ?? null : null;

  return (
    <div className="space-y-8">
      {/* 封面（对齐上游 cover art 区块） */}
      <section>
        <h3 className="text-sm font-semibold" style={{ color: "var(--fg-primary)" }}>{tr("builder.assets.cover_heading")}</h3>
        <div className="mt-3 flex items-start gap-6">
          <div className="group relative h-40 w-40 shrink-0 overflow-hidden rounded-lg border"
            style={{ borderColor: "var(--border-primary)", backgroundColor: "var(--bg-tertiary)" }}>
            {draft.cover_url
              ? <img src={draft.cover_url} alt="cover" className="h-full w-full object-cover" />
              : <div className="flex h-full w-full items-center justify-center"><ImageIcon size={36} style={{ color: "var(--fg-muted)" }} /></div>}
            {coverBusy ? (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 px-3" style={{ backgroundColor: "rgba(0,0,0,0.8)" }}>
                <Loader2 size={22} className="animate-spin" style={{ color: "var(--accent)" }} />
                <span className="text-center font-mono text-[10px]" style={{ color: "var(--fg-secondary)" }}>
                  {coverPhase === "validating" ? tr("builder.assets.cover_validating") : tr("builder.assets.uploading")}
                </span>
              </div>
            ) : (
              <div className="absolute inset-0 flex items-center justify-center opacity-0 transition-opacity group-hover:opacity-100"
                style={{ backgroundColor: "rgba(0,0,0,0.6)" }}>
                <input ref={coverRef} type="file" accept="image/jpeg,image/png,image/webp" className="hidden"
                  onChange={e => { const f = e.target.files?.[0]; if (f) void handleCover(f); e.target.value = ""; }} />
                <button className="btn-primary !px-3 !py-1.5 text-xs" disabled={disabled}
                  onClick={() => coverRef.current?.click()}>
                  <Upload size={13} /> {tr("builder.assets.upload")}
                </button>
              </div>
            )}
          </div>
          <div className="space-y-1.5 text-xs" style={{ color: "var(--fg-muted)" }}>
            <div>{tr("builder.assets.cover_rule_1")}</div>
            <div>{tr("builder.assets.cover_rule_2")}</div>
            <div>{tr("builder.assets.cover_rule_3")}</div>
            <div>{tr("builder.assets.cover_rule_4")}</div>
            <div>{tr("builder.assets.cover_rule_5")}</div>
            {!draft.cover_url ? <div style={{ color: "var(--warning, #f59e0b)" }}>{tr("builder.assets.cover_required")}</div> : null}
            {coverError ? (
              <div className="flex flex-wrap items-center gap-2 text-[11px]" style={{ color: "var(--danger, #ef4444)" }}>
                <span>{coverError}</span>
                <button type="button" className="underline underline-offset-2" style={{ color: "var(--accent)" }}
                  onClick={() => coverRef.current?.click()}>{tr("builder.assets.cover_retry")}</button>
              </div>
            ) : null}
            {coverSuccess ? <div className="text-[11px]" style={{ color: "var(--success)" }}>{coverSuccess}</div> : null}
          </div>
        </div>
      </section>

      <hr style={{ borderColor: "var(--border-primary)" }} />

      {/* 音频曲目 */}
      <section>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h3 className="text-sm font-semibold" style={{ color: "var(--fg-primary)" }}>{tr("builder.assets.audio_tracks_heading")}</h3>
          <div className="flex items-center gap-2">
            <button className="btn-ghost !px-3 !py-1.5 text-xs" disabled={disabled || draft.tracks.length >= 20} onClick={props.onOpenCandidates}>
              <Plus size={13} /> {tr("builder.lineup.add_track")}
            </button>
            <input ref={fileRef} type="file" accept=".wav,audio/wav,audio/x-wav" multiple className="hidden"
              onChange={e => { const files = Array.from(e.target.files ?? []); if (files.length) void handleUpload(files).catch(() => {}); e.target.value = ""; }} />
            <button className="btn-primary !px-3 !py-1.5 text-xs" disabled={disabled || draft.tracks.length >= 20} onClick={() => fileRef.current?.click()}>
              {props.busy ? <Loader2 size={13} className="animate-spin" /> : <Upload size={13} />} {tr("builder.lineup.upload")}
            </button>
          </div>
        </div>

        <p className="mt-2 text-xs" style={{ color: "var(--fg-muted)" }}>{tr("builder.lineup.hint")}</p>

        {/* 生成式 AI 批量声明 */}
        {draft.tracks.length > 0 ? (
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <span className="label-mono">{tr("builder.lineup.ai_bulk")}</span>
            <select className={SMALL} style={borderStyle} disabled={disabled || aiBulkApplying} value=""
              onChange={e => void applyAiDeclaration(e.target.value)}>
              <option value="">—</option>
              {WORKPLACE_AI_DECLARATION.map(a => <option key={a} value={a}>{tr(`builder.ai.${a}`)}</option>)}
            </select>
            {aiBulkApplying ? (
              <span className="text-xs" style={{ color: "var(--accent)" }}>{tr("builder.lineup.ai_bulk_applying")}</span>
            ) : (
              <span className="text-xs" style={{ color: "var(--fg-muted)" }}>{tr("builder.lineup.ai_bulk_hint")}</span>
            )}
          </div>
        ) : null}

        {/* 上传队列 */}
        {queue.length > 0 ? (
          <div className="mt-3 overflow-hidden rounded-md border" style={{ borderColor: "var(--border-primary)", backgroundColor: "var(--bg-tertiary)" }}>
            <div className="flex items-center justify-between border-b px-4 py-2" style={{ borderColor: "var(--border-primary)" }}>
              <span className="label-mono">{tr("builder.lineup.upload_queue")}</span>
              <button className="btn-ghost !px-2 !py-0.5 text-[10px]" disabled={props.busy} onClick={() => setQueue([])}>CLEAR</button>
            </div>
            <div className="divide-y" style={{ borderColor: "var(--border-primary)" }}>
              {queue.map(it => (
                <div key={it.id} className="px-4 py-2">
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="truncate text-xs" style={{ color: "var(--fg-primary)" }}>{it.name}</div>
                      <div className="text-[10px]" style={{ color: "var(--fg-muted)" }}>{it.statusText}</div>
                    </div>
                    <span className="shrink-0 font-mono text-[10px]" style={{ color: "var(--fg-muted)" }}>{Math.round(it.progress)}%</span>
                  </div>
                  <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded" style={{ backgroundColor: "var(--bg-primary)" }}>
                    <div className="h-1.5" style={{ width: `${Math.max(0, Math.min(100, it.progress))}%`, backgroundColor: "var(--accent)" }} />
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : null}

        {/* 从 release 继承流派 / 子流派到全部曲目 */}
        {draft.tracks.length > 0 ? (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-md border px-3 py-2" style={{ borderColor: "var(--border-primary)", backgroundColor: "var(--bg-tertiary)" }}>
            <div className="flex min-w-0 flex-wrap items-center gap-3">
              <span className="label-mono">{tr("builder.lineup.inherit_heading")}</span>
              <span className="text-xs" style={{ color: "var(--fg-muted)" }}>
                {tr("builder.lineup.inherit_from")}:{" "}
                <span style={{ color: "var(--fg-primary)" }}>{inheritGenreLabel} · {inheritSubgenreLabel}</span>
              </span>
              {!hasInheritTarget ? (
                <button type="button" className="text-xs underline underline-offset-2" style={{ color: "var(--accent)" }} onClick={props.onGoToMetadata}>
                  {tr("builder.lineup.inherit_missing")}
                </button>
              ) : null}
            </div>
            <button type="button" className="btn-ghost flex items-center gap-1.5 !px-3 !py-1.5 text-xs"
              disabled={disabled || inheritApplying || !hasInheritTarget} onClick={requestInherit}>
              {inheritApplying ? <Loader2 size={13} className="animate-spin" /> : <Tags size={13} />}
              {inheritApplying ? tr("builder.lineup.inherit_applying") : tr("builder.lineup.inherit_apply")}
            </button>
          </div>
        ) : null}

        {/* 曲目清单 */}
        <div className="mt-4 flex items-end justify-between gap-3">
          <span className="label-mono">{tr("builder.lineup.heading")}</span>
          <span className="chip chip-accent font-mono">{draft.tracks.length} / 20</span>
        </div>
        <div className="mt-2 overflow-hidden rounded-lg border" style={{ borderColor: "var(--border-primary)" }}>
          {draft.tracks.length === 0 ? (
            <div className="py-8 text-center text-xs" style={{ color: "var(--fg-muted)" }}>{tr("builder.lineup.empty")}</div>
          ) : (
            <ul className="divide-y" style={{ borderColor: "var(--border-primary)" }}>
              {draft.tracks.map((track, i) => (
                <TrackRow
                  key={track.id} index={i} track={track}
                  genres={props.genres} languages={props.languages} tr={tr} lang={props.lang}
                  disabled={!props.editable}
                  dragging={dragId === track.id}
                  dropIndicator={overId === track.id ? overInsert : null}
                  audioUploading={audioUploadingId === track.id}
                  audioProgress={audioUploadingId === track.id ? audioProgress : null}
                  creditIssues={creditIssuesFor(track, props.entityMap, props.syncConfigured)}
                  onPatch={p => props.onPatchTrack(track.id, p)}
                  onOpenCredits={() => setCreditsTrackId(track.id)}
                  onUploadAudio={file => handleTrackAudio(track.id, file)}
                  onRequestDelete={() => setDeleteTarget(track)}
                  onResolvePreview={props.onResolvePreview}
                  onDragStart={() => { setDragId(track.id); setOverId(null); }}
                  onDragOver={mode => { setOverId(track.id); setOverInsert(mode); }}
                  onDrop={() => dropTrack(track.id)}
                  onDragEnd={() => { setDragId(null); setOverId(null); }}
                />
              ))}
            </ul>
          )}
        </div>
      </section>

      {/* 批量继承流派确认弹窗（覆盖已有不同值时才出现） */}
      {inheritConfirmOpen ? (
        <div className="fixed inset-0 z-[60] flex items-center justify-center px-4">
          <div className="absolute inset-0" style={{ backgroundColor: "rgba(0,0,0,0.72)" }} onClick={() => setInheritConfirmOpen(false)} />
          <div className="relative w-full max-w-md rounded-lg border p-5" style={{ borderColor: "rgba(245,158,11,0.45)", backgroundColor: "var(--bg-primary)" }}>
            <div className="label-mono" style={{ color: "var(--accent)" }}>{tr("builder.lineup.inherit_confirm_tag")}</div>
            <h3 className="mt-1 text-lg font-light" style={{ color: "var(--fg-primary)" }}>{tr("builder.lineup.inherit_confirm_title")}</h3>
            <p className="mt-3 text-sm leading-relaxed" style={{ color: "var(--fg-secondary)" }}>
              {tr("builder.lineup.inherit_confirm_desc", { count: inheritConflicts })}
            </p>
            <div className="mt-3 space-y-1 rounded border p-3 text-xs" style={{ borderColor: "var(--border-primary)", backgroundColor: "var(--bg-tertiary)" }}>
              <div className="flex justify-between gap-3">
                <span className="label-mono">{tr("builder.lineup.inherit_target_genre")}</span>
                <span style={{ color: "var(--fg-primary)" }}>{inheritGenreLabel}</span>
              </div>
              <div className="flex justify-between gap-3">
                <span className="label-mono">{tr("builder.lineup.inherit_target_subgenre")}</span>
                <span style={{ color: "var(--fg-primary)" }}>{inheritSubgenreLabel}</span>
              </div>
            </div>
            <p className="mt-2 text-xs leading-relaxed" style={{ color: "var(--fg-muted)" }}>{tr("builder.lineup.inherit_confirm_note")}</p>
            <div className="mt-4 flex justify-end gap-2">
              <button className="btn-ghost" onClick={() => setInheritConfirmOpen(false)}>{tr("builder.lineup.inherit_cancel")}</button>
              <button className="btn-primary" disabled={inheritApplying} onClick={() => void confirmInherit()}>
                {tr("builder.lineup.inherit_confirm_btn")}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {/* TRACK CREDITS 弹窗 */}
      {creditsTrack ? (
        <TrackCreditsModal
          tr={tr} track={creditsTrack}
          entityMap={props.entityMap} syncConfigured={props.syncConfigured}
          onClose={() => setCreditsTrackId(null)}
          onSave={async c => { await props.onContributors(creditsTrack.id, c); setCreditsTrackId(null); }}
          onApplyAll={async c => { await props.onApplyContributorsToAll(c); setCreditsTrackId(null); }}
          onSearchEntities={props.onSearchEntities}
        />
      ) : null}

      {/* 删除曲目确认 */}
      {deleteTarget ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center px-4">
          <div className="absolute inset-0" style={{ backgroundColor: "rgba(0,0,0,0.8)" }} onClick={() => setDeleteTarget(null)} />
          <div className="relative w-full max-w-md rounded-lg border p-6" style={{ borderColor: "rgba(239,68,68,0.25)", backgroundColor: "var(--bg-primary)" }}>
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0">
                <div className="label-mono" style={{ color: "var(--danger, #ef4444)" }}>{tr("builder.lineup.delete_confirm_tag")}</div>
                <h3 className="mt-1.5 text-base" style={{ color: "var(--fg-primary)" }}>{tr("builder.lineup.delete_confirm_title")}</h3>
              </div>
              <button className="shrink-0" style={{ color: "var(--fg-muted)" }} onClick={() => setDeleteTarget(null)}><X size={16} /></button>
            </div>
            <p className="mt-4 text-xs leading-relaxed" style={{ color: "var(--fg-muted)" }}>{tr("builder.lineup.delete_confirm_desc")}</p>
            <div className="mt-4 rounded-md border px-3.5 py-3" style={{ borderColor: "var(--border-primary)", backgroundColor: "var(--bg-tertiary)" }}>
              <div className="label-mono">{tr("builder.lineup.delete_confirm_track_label")}</div>
              <div className="mt-0.5 truncate text-sm" style={{ color: "var(--fg-primary)" }}>{deleteTarget.title || `#${deleteTarget.id}`}</div>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button className="btn-ghost" disabled={deleting} onClick={() => setDeleteTarget(null)}>{tr("builder.lineup.inherit_cancel")}</button>
              <button className="btn-primary" disabled={deleting} onClick={() => void confirmDelete()}>
                {deleting ? <Loader2 size={14} className="animate-spin" /> : null} {tr("builder.lineup.confirm_delete")}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

interface TrackFields {
  title: string;
  language: string;
  genre: string;
  subgenre: string;
  ai: string;
  explicit: boolean;
  albumOnly: boolean;
  mixName: string;
  keywords: string;
  caption: string;
  isrc: string;
}

function fieldsFromTrack(t: ReleaseDraftTrackDto): TrackFields {
  return {
    title: t.title,
    // 上游返回大写语言码（如 ZH），选项是 ISO 小写码，统一小写避免下拉匹配失败
    language: (t.language ?? "").toLowerCase(),
    genre: t.genre_code ?? "",
    subgenre: t.subgenre_code ?? "",
    ai: t.ai_declaration ?? "",
    explicit: t.explicit,
    albumOnly: t.album_only,
    mixName: t.mix_name ?? "",
    keywords: t.keywords ?? "",
    caption: t.caption ?? "",
    isrc: (t.isrc ?? "").toUpperCase(),
  };
}

/** 组装曲目局部更新：meta_data 上游是整体替换，须合并现值；AI 声明只存在于 meta_data。 */
function buildTrackPatch(f: TrackFields, t: ReleaseDraftTrackDto, includeIsrc: boolean): Record<string, unknown> {
  const meta: Record<string, unknown> = { ...(t.meta_data ?? {}) };
  if (f.subgenre) {
    meta.subgenre_code = f.subgenre;
    delete meta.subgenre;
  } else {
    delete meta.subgenre_code;
    delete meta.subgenre;
  }
  meta.explicit = f.explicit;
  meta.album_only = f.albumOnly;
  meta.mix_name = f.mixName.trim() || null;
  if (f.ai) meta.ai_declaration = f.ai;
  else delete meta.ai_declaration;

  const patch: Record<string, unknown> = {
    // 上游把 null 视为「不更新」，置空必须传空字符串才会真正清空
    language: f.language,
    genre_code: f.genre,
    keywords: f.keywords.trim(),
    caption: f.caption.trim(),
    meta_data: meta,
  };
  if (f.title.trim()) patch.title = f.title.trim();
  // ISRC 只在用户真正改动时提交，避免把系统分配的 ISRC 一并回传而被上游拒绝
  if (includeIsrc) patch.isrc = f.isrc.trim().toUpperCase();
  return patch;
}

function TrackRow(props: {
  index: number; track: ReleaseDraftTrackDto;
  genres: GenreDto[]; languages: LanguageDto[]; tr: Tr; lang: string; disabled: boolean;
  dragging: boolean; dropIndicator: "before" | "after" | null; audioUploading: boolean; audioProgress: number | null;
  creditIssues: CreditIssue[];
  onPatch: (patch: Record<string, unknown>) => Promise<void>;
  onOpenCredits: () => void;
  onUploadAudio: (file: File) => Promise<void>;
  onRequestDelete: () => void;
  onResolvePreview: (key: string) => Promise<string | null>;
  onDragStart: () => void;
  onDragOver: (mode: "before" | "after") => void;
  onDrop: () => void;
  onDragEnd: () => void;
}): React.ReactElement {
  const { track, tr } = props;
  const [fields, setFields] = useState<TrackFields>(() => fieldsFromTrack(track));
  const fieldsRef = useRef(fields);
  fieldsRef.current = fields;
  const savedRef = useRef(JSON.stringify(fieldsFromTrack(track)));
  const savedIsrcRef = useRef(fieldsFromTrack(track).isrc);
  const [saving, setSaving] = useState(false);
  const [isrcError, setIsrcError] = useState<string | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [playing, setPlaying] = useState(false);
  const [previewErr, setPreviewErr] = useState(false);
  const audioRef = useRef<HTMLAudioElement>(null);
  const audioInputRef = useRef<HTMLInputElement>(null);
  const isrcLocked = String(track.meta_data?.isrc_source ?? "").toLowerCase() === "isrc_center";
  const isrcSource = String(track.meta_data?.isrc_source ?? "").toLowerCase();

  useEffect(() => {
    const incoming = fieldsFromTrack(track);
    const sig = JSON.stringify(incoming);
    // 服务端回显与最近一次保存一致时，不覆盖用户正在编辑的本地值
    if (sig === savedRef.current) return;
    savedRef.current = sig;
    savedIsrcRef.current = incoming.isrc;
    setIsrcError(null);
    setFields(incoming);
    setPreviewUrl(null);
    setPlaying(false);
  }, [track]);

  // 常用语言 / 全部语言分组
  const langOptions = useMemo(() => {
    const freq: LanguageDto[] = [];
    const other: LanguageDto[] = [];
    for (const l of props.languages) {
      if (FREQUENT_LANGUAGE_CODES.includes(l.code.toLowerCase())) freq.push(l);
      else other.push(l);
    }
    return { freq, other };
  }, [props.languages]);

  const topGenres = useMemo(() => props.genres.filter(g => g.depth === 0), [props.genres]);

  /** 语言下拉选中值：按大小写无关匹配到选项 code，避免上游大写码导致空白。 */
  const languageValue = useMemo(() => {
    const cur = fields.language.toLowerCase();
    if (!cur) return "";
    const all = [...langOptions.freq, ...langOptions.other];
    return all.find(l => l.code.toLowerCase() === cur)?.code ?? cur;
  }, [fields.language, langOptions]);

  useEffect(() => {
    const el = audioRef.current;
    if (!el || !previewUrl) return;
    const p = el.play();
    if (p && typeof p.then === "function") p.then(() => setPlaying(true)).catch(() => setPlaying(false));
  }, [previewUrl]);

  async function togglePreview(): Promise<void> {
    const el = audioRef.current;
    if (!el) return;
    if (playing) { el.pause(); setPlaying(false); return; }
    if (previewUrl) { void el.play().then(() => setPlaying(true)).catch(() => setPlaying(false)); return; }
    const key = track.audio_url;
    if (!key) { setPreviewErr(true); return; }
    setPreviewErr(false);
    const url = await props.onResolvePreview(key);
    if (!url) { setPreviewErr(true); return; }
    setPreviewUrl(url);
  }

  const subgenreGroups = useMemo(() => {
    const parents = new Map(props.genres.filter(g => g.depth === 0).map(g => [g.code, g]));
    const groups = new Map<string, { label: string; items: GenreDto[] }>();
    for (const g of props.genres) {
      if (g.depth < 1) continue;
      const parent = g.parent_code ? parents.get(g.parent_code) : undefined;
      const key = g.parent_code ?? "__other__";
      const label = parent ? genreLabel(parent, props.lang) : tr("builder.metadata.subgenre_other");
      if (!groups.has(key)) groups.set(key, { label, items: [] });
      groups.get(key)!.items.push(g);
    }
    return Array.from(groups.values()).filter(g => g.items.length > 0);
  }, [props.genres, props.lang, tr]);

  /** 失焦/切换即保存（对齐上游 saveTrackTitle），签名相同则跳过。 */
  async function persist(next: TrackFields): Promise<void> {
    const sig = JSON.stringify(next);
    if (sig === savedRef.current) return;
    const isrcChanged = !isrcLocked && next.isrc.trim().toUpperCase() !== savedIsrcRef.current;
    setSaving(true);
    try {
      await props.onPatch(buildTrackPatch(next, track, isrcChanged));
      savedRef.current = sig;
      savedIsrcRef.current = next.isrc.trim().toUpperCase();
      setIsrcError(null);
    } catch (e) {
      // 上层已把错误映射为可读文案；ISRC 冲突/锁定需要就近提示
      if (isrcChanged) setIsrcError(e instanceof Error ? e.message : String(e));
    } finally { setSaving(false); }
  }

  function update(patch: Partial<TrackFields>): void {
    const next = { ...fieldsRef.current, ...patch };
    fieldsRef.current = next;
    setFields(next);
    void persist(next);
  }

  const rowInput = "w-full rounded border bg-transparent px-2 py-1 text-sm outline-none disabled:opacity-60";
  const rowSmall = "rounded border bg-transparent px-2 py-1 text-xs outline-none disabled:opacity-60";
  const hintCls = "flex items-center text-[10px]";
  const hintStyle: React.CSSProperties = { color: "var(--fg-muted)" };
  const creditIssueText = props.creditIssues.map(i =>
    tr(`builder.lineup.credit_issue_${i.kind}`, { role: tr(`builder.roles.${roleLabelKey(i.role)}`) }));

  return (
    <li
      className="relative flex items-start gap-3 px-3 py-3"
      style={{ backgroundColor: props.dragging ? "var(--bg-tertiary)" : "transparent" }}
      onDragOver={e => {
        e.preventDefault();
        const rect = e.currentTarget.getBoundingClientRect();
        props.onDragOver(e.clientY - rect.top < rect.height / 2 ? "before" : "after");
      }}
      onDrop={e => { e.preventDefault(); props.onDrop(); }}
    >
      {props.dropIndicator === "before" ? (
        <div className="absolute left-0 right-0 top-0 h-0.5" style={{ backgroundColor: "var(--accent)", boxShadow: "0 0 12px var(--accent)" }} />
      ) : null}
      {props.dropIndicator === "after" ? (
        <div className="absolute bottom-0 left-0 right-0 h-0.5" style={{ backgroundColor: "var(--accent)", boxShadow: "0 0 12px var(--accent)" }} />
      ) : null}

      <audio ref={audioRef} src={previewUrl ?? undefined} className="hidden"
        onEnded={() => setPlaying(false)} onPause={() => setPlaying(false)} />

      <div draggable={!props.disabled} onDragStart={props.onDragStart} onDragEnd={props.onDragEnd}
        className="mt-1 cursor-grab px-1" style={{ color: "var(--fg-muted)" }}
        role="button" aria-label={tr("builder.lineup.drag_hint")}>
        <GripVertical size={15} />
      </div>
      <span className="mt-1 w-5 shrink-0 text-center font-mono text-xs" style={{ color: "var(--fg-muted)" }}>{props.index + 1}</span>

      <div className="min-w-0 flex-1 space-y-2">
        <div className="flex items-center gap-2">
          <input className={rowInput} style={borderStyle} value={fields.title} disabled={props.disabled}
            placeholder={tr("builder.lineup.track_title_placeholder")}
            onChange={e => setFields(cur => ({ ...cur, title: e.target.value }))}
            onBlur={() => void persist(fieldsRef.current)}
            onKeyDown={e => { if (e.key === "Enter") e.currentTarget.blur(); }} />
          {saving ? <span className="shrink-0 font-mono text-[10px]" style={{ color: "var(--accent)" }}>{tr("builder.lineup.saving")}</span> : null}
        </div>

        <div className="flex gap-2">
          <select className={rowSmall + " w-1/3"} style={borderStyle} value={fields.genre} disabled={props.disabled}
            onChange={e => update({ genre: e.target.value })}>
            <option value="">{tr("builder.lineup.select_genre")}</option>
            {topGenres.map(g => <option key={g.code} value={g.code}>{genreLabel(g, props.lang)}</option>)}
          </select>
          <input className={rowSmall + " w-2/3"} style={borderStyle} value={fields.keywords} disabled={props.disabled}
            placeholder={tr("builder.lineup.keywords_placeholder")}
            onChange={e => setFields(cur => ({ ...cur, keywords: e.target.value }))}
            onBlur={() => void persist(fieldsRef.current)} />
        </div>

        <div className="flex gap-2">
          <select className={rowSmall + " w-1/3"} style={borderStyle} value={fields.subgenre} disabled={props.disabled}
            onChange={e => update({ subgenre: e.target.value })}>
            <option value="">{tr("builder.lineup.select_subgenre")}</option>
            {subgenreGroups.map(grp => (
              <optgroup key={grp.label} label={grp.label}>
                {grp.items.map(g => <option key={g.code} value={g.code}>{genreLabel(g, props.lang)}</option>)}
              </optgroup>
            ))}
          </select>
          <div className={hintCls + " w-2/3"} style={hintStyle}>{tr("builder.lineup.subgenre_hint")}</div>
        </div>

        <input className={rowSmall + " w-full"} style={borderStyle} value={fields.caption} disabled={props.disabled}
          placeholder={tr("builder.lineup.caption_placeholder")}
          onChange={e => setFields(cur => ({ ...cur, caption: e.target.value }))}
          onBlur={() => void persist(fieldsRef.current)} />

        <div className="flex gap-2">
          <input className={rowSmall + " w-1/3"} style={borderStyle} value={fields.mixName} disabled={props.disabled}
            placeholder={tr("builder.lineup.mix_name_placeholder")}
            onChange={e => setFields(cur => ({ ...cur, mixName: e.target.value }))}
            onBlur={() => void persist(fieldsRef.current)} />
          <div className={hintCls + " w-2/3"} style={hintStyle}>{tr("builder.lineup.mix_name_hint")}</div>
        </div>

        <div className="flex gap-2">
          <select className={rowSmall + " w-1/3"} style={borderStyle} value={languageValue} disabled={props.disabled}
            onChange={e => update({ language: e.target.value })}>
            <option value="">{tr("builder.lineup.select_language")}</option>
            <optgroup label={tr("builder.metadata.language_frequent")}>
              {langOptions.freq.map(l => <option key={l.code} value={l.code}>{languageLabel(l, props.lang)}</option>)}
            </optgroup>
            <optgroup label={tr("builder.metadata.language_all")}>
              {langOptions.other.map(l => <option key={l.code} value={l.code}>{languageLabel(l, props.lang)}</option>)}
            </optgroup>
          </select>
          <div className={hintCls + " w-2/3"} style={hintStyle}>{tr("builder.lineup.language_hint")}</div>
        </div>

        <div className="flex flex-wrap items-center gap-4">
          <label className="flex cursor-pointer items-center gap-2 font-mono text-[10px]" style={{ color: "var(--fg-primary)" }}>
            <input type="checkbox" className="h-3.5 w-3.5" style={{ accentColor: "#ef4444" }} checked={fields.explicit} disabled={props.disabled}
              onChange={e => update({ explicit: e.target.checked })} />
            {tr("builder.lineup.explicit")}
          </label>
          <label className="flex cursor-pointer items-center gap-2 font-mono text-[10px]" style={{ color: "var(--fg-primary)" }}>
            <input type="checkbox" className="h-3.5 w-3.5" style={{ accentColor: "var(--accent)" }} checked={fields.albumOnly} disabled={props.disabled}
              onChange={e => update({ albumOnly: e.target.checked })} />
            {tr("builder.lineup.album_only")}
          </label>
          <label className="flex items-center gap-2 font-mono text-[10px]">
            <span style={{ color: fields.ai ? "var(--fg-primary)" : "var(--warning, #f59e0b)" }}>{tr("builder.lineup.ai_declaration")}</span>
            <select className={rowSmall + " !py-0.5 !text-[10px]"} disabled={props.disabled} value={fields.ai}
              style={{ ...borderStyle, borderColor: fields.ai ? "var(--border-primary)" : "rgba(245,158,11,0.6)" }}
              onChange={e => update({ ai: e.target.value })}>
              <option value="" disabled>{tr("builder.lineup.ai_select")}</option>
              {WORKPLACE_AI_DECLARATION.map(a => <option key={a} value={a}>{tr(`builder.ai.${a}`)}</option>)}
            </select>
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className={hintCls} style={hintStyle}>{tr("builder.lineup.isrc_label")}</span>
          {isrcLocked ? (
            <span className="font-mono text-[10px] tracking-wider" style={{ color: "var(--fg-primary)" }}>{fields.isrc || "—"}</span>
          ) : (
            <input className={rowSmall + " w-56 font-mono uppercase tracking-wider"} style={borderStyle}
              value={fields.isrc} disabled={props.disabled} maxLength={20} spellCheck={false} autoComplete="off"
              placeholder={tr("builder.lineup.isrc_placeholder")}
              onChange={e => setFields(cur => ({ ...cur, isrc: e.target.value.toUpperCase() }))}
              onBlur={() => void persist(fieldsRef.current)}
              onKeyDown={e => { if (e.key === "Enter") e.currentTarget.blur(); }} />
          )}
          {isrcSource === "user" || isrcSource === "isrc_center" ? (
            <span className="rounded border px-1.5 py-0.5 font-mono text-[9px]"
              style={isrcSource === "isrc_center"
                ? { borderColor: "rgba(245,158,11,0.4)", color: "#f59e0b" }
                : { borderColor: "var(--border-primary)", color: "var(--fg-muted)" }}>
              {isrcSource === "isrc_center" ? tr("builder.lineup.isrc_source_system") : tr("builder.lineup.isrc_source_user")}
            </span>
          ) : null}
          {fields.language ? <span className="font-mono text-[10px]" style={hintStyle}>{fields.language}</span> : null}
        </div>
        <div className="font-mono text-[10px]" style={hintStyle}>
          {isrcLocked ? tr("builder.lineup.isrc_locked_hint") : tr("builder.lineup.isrc_hint")}
        </div>
        {isrcError ? <div className="font-mono text-[10px]" style={{ color: "var(--danger, #ef4444)" }}>{isrcError}</div> : null}
        {!track.audio_url ? (
          <div className="font-mono text-[10px]" style={{ color: "var(--warning, #f59e0b)" }}>{tr("builder.lineup.audio_required")}</div>
        ) : null}
        {previewErr ? (
          <div className="font-mono text-[10px]" style={{ color: "var(--warning, #f59e0b)" }}>{tr("builder.lineup.preview_unavailable")}</div>
        ) : null}
      </div>

      <div className="mt-1 hidden shrink-0 sm:block" style={{ color: "var(--accent)" }}>
        <Music size={18} />
      </div>

      {track.audio_url ? (
        <button className="btn-ghost shrink-0 !px-2.5 !py-1 text-[10px]" disabled={props.disabled} onClick={() => void togglePreview()}>
          {playing ? <Pause size={12} /> : <Play size={12} />}
          <span className="ml-1">{playing ? tr("builder.lineup.pause") : tr("builder.lineup.play")}</span>
        </button>
      ) : (
        <div className="shrink-0">
          <input ref={audioInputRef} type="file" accept=".wav,audio/wav,audio/x-wav" className="hidden"
            onChange={e => { const f = e.target.files?.[0]; if (f) void props.onUploadAudio(f); e.target.value = ""; }} />
          <button className="btn-ghost shrink-0 !px-2.5 !py-1 text-[10px]"
            disabled={props.disabled || props.audioUploading} onClick={() => audioInputRef.current?.click()}>
            {props.audioUploading ? <Loader2 size={12} className="animate-spin" /> : <Upload size={12} />}
            <span className="ml-1">
              {props.audioUploading
                ? `${tr("builder.lineup.uploading")}${props.audioProgress != null ? ` ${props.audioProgress}%` : ""}`
                : tr("builder.lineup.upload_audio")}
            </span>
          </button>
        </div>
      )}

      <div className="flex shrink-0 items-center gap-2">
        <button className="btn-ghost !px-2.5 !py-1 text-[10px]" disabled={props.disabled} onClick={props.onOpenCredits}>
          {tr("builder.lineup.credits")}
        </button>
        {track.contributors.length > 0 ? (
          <span className="inline-flex h-[22px] min-w-[22px] items-center justify-center rounded-full px-1.5 font-mono text-[10px] font-semibold"
            style={{ border: "1px solid rgba(245,158,11,0.4)", backgroundColor: "rgba(245,158,11,0.1)", color: "var(--accent)" }}>
            {track.contributors.length}
          </span>
        ) : null}
        {props.creditIssues.length > 0 ? (
          <span className="rounded border px-1.5 py-0.5 font-mono text-[9px]" title={creditIssueText.join(" · ")}
            style={{ borderColor: "rgba(245,158,11,0.45)", backgroundColor: "rgba(245,158,11,0.08)", color: "#f59e0b" }}>
            {tr("builder.lineup.credits_incomplete")}
          </span>
        ) : null}
      </div>

      <button className="btn-ghost shrink-0 !px-2.5 !py-1 text-[10px]" disabled={props.disabled}
        style={{ borderColor: "rgba(239,68,68,0.3)", color: "var(--danger, #ef4444)" }}
        onClick={props.onRequestDelete}>
        {tr("builder.lineup.delete")}
      </button>
    </li>
  );
}

// ===== 曲目演职员弹窗（对齐上游 TRACK CREDITS）=====
function TrackCreditsModal(props: {
  tr: Tr; track: ReleaseDraftTrackDto;
  entityMap: Map<number, EntityDetailDto>; syncConfigured: boolean;
  onClose: () => void;
  onSave: (c: ContributorDto[]) => Promise<void>;
  onApplyAll: (c: ContributorDto[]) => Promise<void>;
  onSearchEntities: (type: "artist" | "publisher" | "contributor", q: string) => Promise<EntityDetailDto[]>;
}): React.ReactElement {
  const { tr } = props;
  const [list, setList] = useState<ContributorDto[]>(props.track.contributors);
  const [queries, setQueries] = useState<Record<number, string>>({});
  const [results, setResults] = useState<Record<number, EntityDetailDto[]>>({});
  const [saving, setSaving] = useState(false);
  const [applying, setApplying] = useState(false);
  const [confirmApply, setConfirmApply] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const timers = useRef<Record<number, ReturnType<typeof setTimeout>>>({});
  const requiredIssues = creditIssuesFor(
    { language: props.track.language, contributors: list },
    props.entityMap,
    props.syncConfigured,
  );

  useEffect(() => {
    const t = timers.current;
    return () => { Object.values(t).forEach(x => clearTimeout(x)); };
  }, []);

  /** 按角色推断要搜索的实体类型：Publisher→publisher，制作角色→contributor，其余艺人角色→artist。 */
  function entityTypeForRole(role: string): "artist" | "publisher" | "contributor" {
    const r = role.trim().toLowerCase();
    if (r === "publisher") return "publisher";
    if (r === "primary artist" || r === "featured artist") return "artist";
    return "contributor";
  }

  function onQueryChange(idx: number, role: string, value: string): void {
    setQueries(q => ({ ...q, [idx]: value }));
    if (timers.current[idx]) clearTimeout(timers.current[idx]);
    if (value.trim().length < 2) {
      setResults(r => ({ ...r, [idx]: [] }));
      return;
    }
    timers.current[idx] = setTimeout(() => {
      void props.onSearchEntities(entityTypeForRole(role), value.trim())
        .then(items => setResults(r => ({ ...r, [idx]: items.slice(0, 8) })))
        .catch(() => setResults(r => ({ ...r, [idx]: [] })));
    }, 500);
  }

  function pickEntity(idx: number, e: EntitySummaryDto): void {
    setList(l => l.map((x, i) => (i === idx ? { ...x, entity_id: e.id, entity_name: e.name, entity_type: e.entity_type } : x)));
    setResults(r => ({ ...r, [idx]: [] }));
    setQueries(q => ({ ...q, [idx]: "" }));
  }

  function serialize(items: ContributorDto[]): ContributorDto[] {
    return items
      .filter(c => c.entity_id != null || (c.name ?? "").trim())
      .map(c => ({
        role: normalizeContributorRole(c.role ?? "", TRACK_CONTRIBUTOR_ROLES),
        entity_type: c.entity_id != null ? (c.entity_type ?? "artist") : null,
        entity_id: c.entity_id ?? null,
        entity_name: c.entity_name ?? null,
        name: (c.name ?? "").trim() || null,
      }));
  }

  async function submit(): Promise<void> {
    const missingRole = list.some(c => (c.entity_id != null || (c.name ?? "").trim()) && !normalizeContributorRole(c.role ?? "", TRACK_CONTRIBUTOR_ROLES));
    if (missingRole) { setError(tr("builder.lineup.role_required")); return; }
    setSaving(true);
    setError(null);
    try { await props.onSave(serialize(list)); }
    catch { setError(tr("builder.lineup.save_failed")); }
    finally { setSaving(false); }
  }

  async function applyAll(): Promise<void> {
    if (applying) return;
    setApplying(true);
    setError(null);
    try { await props.onApplyAll(serialize(list)); setConfirmApply(false); }
    catch { setError(tr("builder.lineup.save_failed")); }
    finally { setApplying(false); }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center px-4">
      <div className="absolute inset-0" style={{ backgroundColor: "rgba(0,0,0,0.8)" }} onClick={props.onClose} />
      <div className="panel relative max-h-[88vh] w-full max-w-2xl overflow-y-auto p-6">
        <div className="flex items-start justify-between gap-6">
          <div className="min-w-0">
            <span className="label-mono">{tr("builder.lineup.track_credits")}</span>
            <h3 className="mt-2 truncate text-lg" style={{ color: "var(--fg-primary)" }}>{props.track.title || `#${props.track.id}`}</h3>
            <p className="mt-2 text-xs" style={{ color: "var(--fg-muted)" }}>{tr("builder.lineup.track_credits_desc")}</p>
          </div>
          <button className="shrink-0" style={{ color: "var(--fg-muted)" }} onClick={props.onClose}><X size={18} /></button>
        </div>

        <div className="mt-6">
          <div className="mb-3 flex items-end justify-between gap-4">
            <span className="label-mono">{tr("builder.metadata.contributors_heading")}</span>
            <button className="btn-ghost !px-3 !py-1.5 text-xs" disabled={saving || applying}
              onClick={() => setList(l => [...l, { role: "", entity_type: null, entity_id: null, entity_name: null, name: null }])}>
              <Plus size={12} /> {tr("builder.metadata.add_contributor")}
            </button>
          </div>

          <div className="space-y-2">
            {list.length === 0 ? (
              <div className="text-xs" style={{ color: "var(--fg-muted)" }}>—</div>
            ) : list.map((c, idx) => {
              const role = normalizeContributorRole(c.role ?? "", TRACK_CONTRIBUTOR_ROLES);
              const roleInList = TRACK_CONTRIBUTOR_ROLES.some(r => r.toLowerCase() === role.toLowerCase());
              const opts = results[idx] ?? [];
              return (
                <div key={idx} className="grid grid-cols-12 items-center gap-2">
                  <div className="col-span-3">
                    <select className={SMALL + " w-full"} style={borderStyle} value={role} disabled={saving || applying}
                      onChange={e => setList(l => l.map((x, i) => (i === idx ? { ...x, role: e.target.value } : x)))}>
                      <option value="" disabled>{tr("builder.lineup.select_role")}</option>
                      {TRACK_CONTRIBUTOR_ROLES.map(r => <option key={r} value={r}>{tr(`builder.roles.${roleLabelKey(r)}`)}</option>)}
                      {role && !roleInList ? <option value={role}>{role}</option> : null}
                    </select>
                  </div>
                  <div className="relative col-span-6">
                    {c.entity_id != null ? (
                      <div className="flex items-center justify-between gap-2 rounded border px-3 py-1.5"
                        style={{ borderColor: "rgba(245,158,11,0.35)", backgroundColor: "var(--bg-tertiary)" }}>
                        <div className="min-w-0">
                          <div className="truncate text-xs" style={{ color: "var(--fg-primary)" }}>{c.entity_name || `#${c.entity_id}`}</div>
                          <div className="font-mono text-[10px] uppercase" style={{ color: "var(--fg-muted)" }}>{c.entity_type || "artist"}</div>
                        </div>
                        <button className="btn-ghost !px-2 !py-0.5 text-[10px]" disabled={saving || applying}
                          onClick={() => setList(l => l.map((x, i) => (i === idx ? { ...x, entity_type: null, entity_id: null, entity_name: null } : x)))}>
                          {tr("builder.lineup.clear")}
                        </button>
                      </div>
                    ) : (
                      <>
                        <input className={SMALL + " w-full"} style={borderStyle}
                          value={queries[idx] ?? ""} placeholder={tr("builder.lineup.search_entity")}
                          disabled={saving || applying}
                          onChange={e => onQueryChange(idx, role, e.target.value)} />
                        {opts.length > 0 ? (
                          <div className="absolute z-20 mt-1 max-h-48 w-full overflow-y-auto rounded-md border"
                            style={{ borderColor: "var(--border-primary)", backgroundColor: "var(--bg-primary)" }}>
                            {opts.map(e => (
                              <button key={e.id} className="flex w-full items-center justify-between gap-2 border-b px-3 py-2 text-left last:border-0"
                                style={{ borderColor: "var(--border-primary)" }}
                                onClick={() => pickEntity(idx, e)}>
                                <span className="truncate text-xs" style={{ color: "var(--fg-primary)" }}>{e.name}</span>
                                <span className="font-mono text-[10px] uppercase" style={{ color: "var(--fg-muted)" }}>{e.entity_type}</span>
                              </button>
                            ))}
                          </div>
                        ) : null}
                      </>
                    )}
                  </div>
                  <div className="col-span-2">
                    <input className={SMALL + " w-full"} style={borderStyle} value={c.name ?? ""}
                      placeholder={tr("builder.lineup.display_name")} disabled={saving || applying}
                      onChange={e => setList(l => l.map((x, i) => (i === idx ? { ...x, name: e.target.value } : x)))} />
                  </div>
                  <div className="col-span-1 flex justify-end">
                    <button className="inline-flex h-8 w-8 items-center justify-center rounded border"
                      style={{ borderColor: "rgba(239,68,68,0.3)", color: "var(--danger, #ef4444)" }}
                      disabled={saving || applying}
                      onClick={() => setList(l => l.filter((_, i) => i !== idx))}>
                      <X size={12} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {error ? <div className="mt-3 text-xs" style={{ color: "#ef4444" }}>{error}</div> : null}
          {requiredIssues.length > 0 ? (
            <div className="mt-3 space-y-1 rounded border px-3 py-2 text-[11px]"
              style={{ borderColor: "rgba(245,158,11,0.4)", backgroundColor: "rgba(245,158,11,0.06)", color: "#f59e0b" }}>
              <div className="font-mono text-[10px] uppercase tracking-wider">{tr("builder.lineup.credits_incomplete")}</div>
              {requiredIssues.map((i, idx) => (
                <div key={`${i.role}-${i.kind}-${idx}`}>
                  {tr(`builder.lineup.credit_issue_${i.kind}`, { role: tr(`builder.roles.${roleLabelKey(i.role)}`) })}
                </div>
              ))}
            </div>
          ) : null}

          <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
            <button type="button" className="btn-ghost !px-4 !py-2 text-xs"
              disabled={saving || applying || list.length === 0}
              onClick={() => { setError(null); setConfirmApply(true); }}>
              {tr("builder.lineup.apply_credits_all")}
            </button>
            <div className="flex items-center gap-2">
              <button className="btn-ghost" disabled={saving || applying} onClick={props.onClose}>{tr("builder.lineup.inherit_cancel")}</button>
              <button className="btn-primary" disabled={saving || applying} onClick={() => void submit()}>
                {saving ? <Loader2 size={14} className="animate-spin" /> : null}
                {saving ? tr("builder.lineup.saving") : tr("builder.lineup.save")}
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* 应用到全部曲目确认 */}
      {confirmApply ? (
        <div className="fixed inset-0 z-[60] flex items-center justify-center px-4">
          <div className="absolute inset-0" style={{ backgroundColor: "rgba(0,0,0,0.8)" }} onClick={() => setConfirmApply(false)} />
          <div className="relative w-full max-w-md rounded-lg border p-6" style={{ borderColor: "rgba(245,158,11,0.4)", backgroundColor: "var(--bg-primary)" }}>
            <div className="flex items-start justify-between gap-4">
              <div>
                <span className="label-mono" style={{ color: "var(--accent)" }}>{tr("builder.lineup.apply_credits_all_title")}</span>
                <p className="mt-3 text-sm leading-relaxed" style={{ color: "var(--fg-secondary)" }}>{tr("builder.lineup.apply_credits_all_desc")}</p>
              </div>
              <button className="shrink-0" style={{ color: "var(--fg-muted)" }} onClick={() => setConfirmApply(false)}><X size={16} /></button>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button className="btn-ghost" disabled={applying} onClick={() => setConfirmApply(false)}>{tr("builder.lineup.inherit_cancel")}</button>
              <button className="btn-primary" disabled={applying} onClick={() => void applyAll()}>
                {applying ? <Loader2 size={14} className="animate-spin" /> : null}
                {applying ? tr("builder.lineup.applying") : tr("builder.lineup.apply_credits_all_confirm")}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

// ===== Step 4: SUBMIT & REVIEW =====
function SubmitStep(props: {
  draft: ReleaseDraftDto; form: ReleaseForm; tr: Tr; lang: string; busy: boolean; today: string;
  genres: GenreDto[]; dspRules: DspRuleDto[]; qc: QcGuardResultDto | null; estimate: ReleaseQuotaEstimateDto | null;
  artists: EntityDetailDto[]; labels: EntityDetailDto[]; publishers: EntityDetailDto[];
  entityMap: Map<number, EntityDetailDto>; syncConfigured: boolean; releaseEntityIssue: string | null;
  result: ReleaseSubmitResultDto | null;
  onRun: () => Promise<void>;
  onLoadSync: () => Promise<ReleaseSyncStatusDto>;
  onSubmit: () => Promise<void>;
  onViewDetail: () => void;
  onGoStep: (n: Step) => void;
  onTopUp: () => void;
}): React.ReactElement {
  const { draft, form, tr } = props;

  const [sync, setSync] = useState<ReleaseSyncStatusDto | null>(null);
  const [syncLoading, setSyncLoading] = useState(false);
  const loadSyncRef = useRef(props.onLoadSync);
  loadSyncRef.current = props.onLoadSync;
  const loadSync = useCallback(async (): Promise<void> => {
    setSyncLoading(true);
    try { setSync(await loadSyncRef.current()); }
    catch { setSync(null); }
    finally { setSyncLoading(false); }
  }, []);
  useEffect(() => { void loadSync(); }, [loadSync]);

  // 进入 Step 4 自动拉取预检与配额估算（对齐上游 init 即加载 qc-guard）
  const autoRunRef = useRef<(() => Promise<void>) | null>(props.onRun);
  autoRunRef.current = props.onRun;
  useEffect(() => { if (autoRunRef.current) void autoRunRef.current(); }, []);

  const missingMandatoryStores = useMemo(() => {
    const selected = new Set(form.move_music_stores);
    return props.dspRules.filter(r => r.is_mandatory && !selected.has(r.store_id)).map(r => r.dsp_name);
  }, [props.dspRules, form.move_music_stores]);

  const checks = useMemo<Array<{ key: string; ok: boolean; detail?: string }>>(() => {
    const trackNames = (list: ReleaseDraftTrackDto[]): string => list.map(t => t.title || `#${t.id}`).join("、");

    const missingAudio = draft.tracks.filter(t => !t.audio_url);
    const missingAi = draft.tracks.filter(t => !(t.ai_declaration ?? "").trim());
    const missingTrackGenre = draft.tracks.filter(t => !(t.genre_code ?? "").trim());
    const missingTrackLanguage = draft.tracks.filter(t => !(t.language ?? "").trim());
    const creditIssueTracks = draft.tracks
      .map(t => ({ track: t, issues: creditIssuesFor(t, props.entityMap, props.syncConfigured) }))
      .filter(x => x.issues.length > 0);
    const issueLabel = (i: CreditIssue): string =>
      tr(`builder.lineup.credit_issue_${i.kind}`, { role: tr(`builder.roles.${roleLabelKey(i.role)}`) });
    const creditIssueDetail = creditIssueTracks
      .map(x => `${x.track.title || `#${x.track.id}`}: ${x.issues.map(issueLabel).join(", ")}`)
      .join("；");
    const unnamedTrackContributor = draft.tracks.filter(t =>
      t.contributors.some(c => !String(c.name ?? c.entity_name ?? "").trim() && c.entity_id == null));
    const unnamedReleaseContributor = form.contributors.some(c =>
      !String(c.name ?? c.entity_name ?? "").trim() && c.entity_id == null);

    const oneTrackTitleOk = draft.tracks.length !== 1 || (() => {
      const only = draft.tracks[0];
      const trackTitle = (only?.title ?? "").trim().toLowerCase();
      const releaseTitle = form.title.trim().toLowerCase();
      return !trackTitle || !releaseTitle || trackTitle === releaseTitle;
    })();
    const appleStyleOk = !(draft.tracks.length > 1 && draft.tracks.some(t => /\s+track\s+\d+\s*$/i.test(t.title ?? "")));
    const hasPrimaryArtistRole = (c: ContributorDto): boolean =>
      c.entity_type === "artist" && (c.role ?? "").trim().toLowerCase() === "primary artist";
    const compilationPrimaryOk = form.release_type !== "COMPILATION" || form.contributors.some(hasPrimaryArtistRole);
    const strayPrimaryOk = form.release_type === "COMPILATION" || !form.contributors.some(hasPrimaryArtistRole);

    const evidence = draft.declaration_evidence ?? {};
    const declarationEvidenceOk = form.content_declaration == null
      || ((form.content_declaration !== 4 || Boolean(evidence.license))
        && (form.content_declaration !== 5 || Boolean(evidence.proof_of_purchase)));

    const conflictingStores = form.youtube_declaration
      ? []
      : form.move_music_stores.filter(id => YOUTUBE_FALSE_EXCLUDED_STORE_IDS.includes(String(id)));
    const conflictingStoreNames = conflictingStores.map(id =>
      props.dspRules.find(r => r.store_id === String(id))?.dsp_name ?? String(id));

    const hasTitle = form.title.trim().length > 0 && form.title.trim() !== "Untitled Release";
    const hasCover = !!draft.cover_url;
    const hasTracks = draft.tracks.length > 0 && draft.tracks.length <= 20;
    // 对齐上游 submitBlockingReason：发行日期非必填，仅拒绝早于今天的日期
    const hasDate = !form.release_date || form.release_date >= props.today;
    const hasGenre = !!form.primary_genre;
    const hasStores = missingMandatoryStores.length === 0 && form.move_music_stores.length > 0;
    const hasDeclaration = form.content_declaration != null;
    // 上游提交时强制校验版权持有者（且不能是标题兜底值），本地提前拦截
    const hasCopyrightHolder = form.copyright_holder.trim().length > 0 && form.copyright_holder.trim() !== form.title.trim();

    return [
      { key: "title", ok: hasTitle },
      { key: "cover", ok: hasCover },
      { key: "tracks", ok: hasTracks },
      { key: "audio", ok: missingAudio.length === 0, detail: trackNames(missingAudio) },
      { key: "ai", ok: missingAi.length === 0, detail: trackNames(missingAi) },
      { key: "track_genre", ok: missingTrackGenre.length === 0, detail: trackNames(missingTrackGenre) },
      { key: "track_language", ok: missingTrackLanguage.length === 0, detail: trackNames(missingTrackLanguage) },
      { key: "track_credits", ok: creditIssueTracks.length === 0, detail: creditIssueDetail },
      { key: "release_entities", ok: !props.releaseEntityIssue, detail: props.releaseEntityIssue ?? undefined },
      { key: "track_contributor", ok: unnamedTrackContributor.length === 0, detail: trackNames(unnamedTrackContributor) },
      { key: "release_contributor", ok: !unnamedReleaseContributor },
      { key: "one_track_title", ok: oneTrackTitleOk },
      { key: "apple_style", ok: appleStyleOk },
      { key: "compilation_primary", ok: compilationPrimaryOk },
      { key: "stray_primary", ok: strayPrimaryOk },
      { key: "genre", ok: hasGenre },
      { key: "date", ok: hasDate },
      { key: "stores", ok: hasStores, detail: missingMandatoryStores.join("、") },
      { key: "store_conflict", ok: conflictingStores.length === 0, detail: conflictingStoreNames.join("、") },
      { key: "declaration", ok: hasDeclaration },
      { key: "declaration_evidence", ok: declarationEvidenceOk },
      { key: "copyright_holder", ok: hasCopyrightHolder },
      { key: "qc", ok: !!props.qc?.ok },
    ];
  }, [draft, form, props.today, props.dspRules, missingMandatoryStores, props.qc,
      props.entityMap, props.syncConfigured, props.releaseEntityIssue, tr]);

  const ready = checks.every(c => c.ok);
  const firstFailed = checks.find(c => !c.ok) ?? null;

  /** 清单项 → 需要返回的步骤（对齐上游 goToRequirement）。 */
  const checkTargetStep = (key: string): Step => {
    if (["title", "one_track_title", "apple_style"].includes(key)) return 1;
    if (["cover", "tracks", "audio", "ai", "track_genre", "track_language",
      "track_credits", "track_contributor", "qc"].includes(key)) return 3;
    return 2;
  };

  // 分布同步状态（对齐上游 sync status card）
  const syncStatus = sync?.release_status ?? draft.status;
  const isPreUpstream = ["DRAFT", "PENDING_REVIEW", "APPROVED"].includes(syncStatus);
  const syncedTracks = sync ? sync.tracks.filter(m => m.external_id).length : 0;
  const syncedEntities = sync ? sync.entities.filter(m => m.external_id).length : 0;
  const syncExternalDisplay = isPreUpstream
    ? (syncStatus === "PENDING_REVIEW"
      ? tr("builder.submit.sync_pending_approval")
      : syncStatus === "APPROVED"
        ? tr("builder.submit.sync_pending_submitted")
        : "—")
    : (sync?.release.external_id ?? "—");
  const syncModeDisplay = !sync
    ? tr("builder.submit.sync_mode_no_record")
    : !sync.move_music_configured
      ? tr("builder.submit.sync_mode_local")
      : syncStatus === "DRAFT"
        ? tr("builder.submit.sync_mode_not_submitted")
        : syncStatus === "PENDING_REVIEW"
          ? tr("builder.submit.sync_mode_awaiting")
          : syncStatus === "APPROVED"
            ? tr("builder.submit.sync_mode_approved")
            : tr("builder.submit.sync_mode_upstream");

  const entityName = (items: EntitySummaryDto[], id: string): string => {
    const found = items.find(e => String(e.id) === id);
    return found ? found.name : "—";
  };

  if (props.result) {
    return (
      <section className="panel p-8 text-center">
        <CheckCircle2 size={36} style={{ color: "var(--success)" }} className="mx-auto" />
        <h2 className="mt-4 text-xl" style={{ color: "var(--fg-primary)" }}>{tr("builder.submit_success_title")}</h2>
        <p className="mt-2 text-sm" style={{ color: "var(--fg-secondary)" }}>{props.result.message}</p>
        <div className="mt-4 flex flex-wrap justify-center gap-4 text-xs" style={{ color: "var(--fg-muted)" }}>
          <span>{tr("builder.submit_status")}: <b style={{ color: "var(--fg-primary)" }}>{tr(`status.${draft.status.toLowerCase()}`)}</b></span>
          {props.result.upc_assigned ? <span>UPC: <b className="font-mono" style={{ color: "var(--fg-primary)" }}>{draft.upc ?? "—"}</b></span> : null}
          {props.result.remaining_quota != null ? <span>{tr("builder.review.balance")}: <b className="font-mono" style={{ color: "var(--fg-primary)" }}>{props.result.remaining_quota.toLocaleString()}</b></span> : null}
        </div>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <button className="btn-primary" onClick={() => props.onViewDetail()}>
            {tr("builder.submit.view_detail")}
          </button>
        </div>
      </section>
    );
  }

  return (
    <div className="space-y-6">
      {/* 摘要 */}
      <section className="panel">
        <div className="border-b px-6 py-4" style={{ borderColor: "var(--border-primary)" }}>
          <span className="label-mono">{tr("builder.submit.summary_heading")}</span>
        </div>
        <div className="grid grid-cols-2 gap-4 p-6 sm:grid-cols-3">
          <Summary label={tr("builder.core.title")} value={form.title || "—"} />
          <Summary label={tr("builder.core.release_type")} value={releaseTypeLabel(tr, form.release_type)} />
          <Summary label={tr("builder.metadata.artist")} value={entityName(props.artists, form.primary_artist_id)} />
          <Summary label={tr("builder.metadata.label")} value={entityName(props.labels, form.label_id)} />
          <Summary label={tr("builder.metadata.publisher_name")} value={form.publisher || entityName(props.publishers, form.publisher_id)} />
          <Summary label={tr("builder.metadata.release_date")} value={form.release_date || "—"} />
          <Summary label={tr("builder.metadata.original_date")} value={form.original_date || "—"} />
          <Summary label={tr("builder.metadata.catalogue_number")} value={form.catalogue_number || "—"} />
          <Summary label={tr("builder.metadata.genre")} value={genreName(props.genres, form.primary_genre, props.lang)} />
          <Summary label={tr("builder.metadata.subgenre")} value={genreName(props.genres, form.move_music_subgenre, props.lang)} />
          <Summary label={tr("builder.metadata.language")} value={form.language || "—"} />
          <Summary label={tr("builder.metadata.territory_mode")} value={tr(`builder.metadata.territory_${form.territory || "worldwide"}`)} />
          <Summary label={tr("builder.metadata.copyright_holder")} value={form.copyright_holder || "—"} />
          <Summary label={tr("builder.metadata.explicit")} value={form.explicit ? tr("bool.yes") : tr("bool.no")} />
          <Summary label={tr("builder.lineup.heading")} value={String(draft.tracks.length)} />
          <Summary label={tr("builder.metadata.stores_heading")} value={String(form.move_music_stores.length)} />
          <Summary label={tr("builder.metadata.declaration_heading")} value={form.content_declaration != null ? tr(`builder.metadata.declaration_${form.content_declaration}`) : "—"} />
        </div>
      </section>

      {/* 曲目复核表 */}
      <section className="panel">
        <div className="border-b px-6 py-4" style={{ borderColor: "var(--border-primary)" }}>
          <span className="label-mono">{tr("builder.submit.tracks_heading")}</span>
        </div>
        <div className="overflow-x-auto p-6">
          {draft.tracks.length === 0 ? (
            <p className="text-xs" style={{ color: "var(--fg-muted)" }}>{tr("builder.lineup.empty")}</p>
          ) : (
            <table className="w-full text-xs">
              <thead>
                <tr style={{ color: "var(--fg-muted)" }}>
                  <th className="py-2 pr-3 text-left font-normal">#</th>
                  <th className="py-2 pr-3 text-left font-normal">{tr("builder.lineup.title")}</th>
                  <th className="py-2 pr-3 text-left font-normal">ISRC</th>
                  <th className="py-2 pr-3 text-left font-normal">{tr("builder.lineup.language")}</th>
                  <th className="py-2 pr-3 text-left font-normal">{tr("builder.lineup.genre")}</th>
                  <th className="py-2 pr-3 text-left font-normal">{tr("builder.submit.track_duration")}</th>
                  <th className="py-2 pr-3 text-left font-normal">{tr("builder.lineup.ai_declaration")}</th>
                  <th className="py-2 text-left font-normal">{tr("builder.submit.track_audio")}</th>
                </tr>
              </thead>
              <tbody>
                {draft.tracks.map((t, i) => (
                  <tr key={t.id} className="border-t" style={{ borderColor: "var(--border-primary)" }}>
                    <td className="py-2 pr-3 font-mono" style={{ color: "var(--fg-muted)" }}>{i + 1}</td>
                    <td className="py-2 pr-3" style={{ color: "var(--fg-primary)" }}>{t.title || `#${t.id}`}</td>
                    <td className="py-2 pr-3 font-mono" style={{ color: "var(--fg-muted)" }}>{t.isrc || "—"}</td>
                    <td className="py-2 pr-3" style={{ color: "var(--fg-muted)" }}>{t.language || "—"}</td>
                    <td className="py-2 pr-3" style={{ color: "var(--fg-muted)" }}>{t.genre_code || "—"}</td>
                    <td className="py-2 pr-3 font-mono" style={{ color: "var(--fg-muted)" }}>{formatDuration(t.duration_ms)}</td>
                    <td className="py-2 pr-3" style={{ color: t.ai_declaration ? "var(--fg-muted)" : "#f59e0b" }}>
                      {t.ai_declaration || tr("builder.lineup.ai_required")}
                    </td>
                    <td className="py-2" style={{ color: t.audio_url ? "var(--success)" : "#f59e0b" }}>
                      {t.audio_url ? tr("builder.submit.audio_ready") : tr("builder.submit.audio_pending")}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </section>

      {/* 要求清单 */}
      <section className="panel">
        <div className="border-b px-6 py-4" style={{ borderColor: "var(--border-primary)" }}>
          <span className="label-mono">{tr("builder.submit.checklist_heading")}</span>
        </div>
        <div className="space-y-2 p-6">
          {checks.map(c => (
            <button key={c.key} type="button" onClick={() => props.onGoStep(checkTargetStep(c.key))}
              className="flex w-full items-start gap-2 text-left text-sm hover:opacity-80" style={{ color: "var(--fg-secondary)" }}>
              {c.ok
                ? <CheckCircle2 size={15} className="mt-0.5 shrink-0" style={{ color: "var(--success)" }} />
                : <XCircle size={15} className="mt-0.5 shrink-0" style={{ color: "#ef4444" }} />}
              <span className="min-w-0">
                {tr(`builder.submit.check_${c.key}`)}
                {!c.ok && c.detail ? (
                  <span className="ml-2 text-xs" style={{ color: "var(--fg-muted)" }}>{c.detail}</span>
                ) : null}
              </span>
            </button>
          ))}
          <div className="flex items-center gap-2 pt-2 text-sm" style={{ color: "var(--fg-secondary)" }}>
            <CheckCircle2 size={15} style={{ color: "var(--success)" }} />
            <span>{tr("builder.submit.quota_deducted")} <b style={{ color: "var(--fg-primary)" }}>{draft.tracks.length}</b></span>
          </div>
        </div>
      </section>

      {/* 提交流程说明 */}
      <section className="panel">
        <div className="border-b px-6 py-4" style={{ borderColor: "var(--border-primary)" }}>
          <span className="label-mono">{tr("builder.submit.flow_heading")}</span>
        </div>
        <ol className="list-decimal space-y-2 p-6 pl-10 text-xs leading-relaxed" style={{ color: "var(--fg-secondary)" }}>
          <li>{tr("builder.submit.flow_1")}</li>
          <li>{tr("builder.submit.flow_2")}</li>
          <li>{tr("builder.submit.flow_3")}</li>
          <li>{tr("builder.submit.flow_4")}</li>
        </ol>
      </section>

      {/* 分销同步状态 */}
      <section className="panel">
        <div className="flex items-center justify-between border-b px-6 py-4" style={{ borderColor: "var(--border-primary)" }}>
          <span className="label-mono">{tr("builder.submit.sync_heading")}</span>
          <button className="btn-ghost !px-2 !py-1 text-xs" disabled={syncLoading} onClick={() => void loadSync()}>
            {syncLoading ? <Loader2 size={13} className="animate-spin" /> : null} {tr("builder.submit.sync_refresh")}
          </button>
        </div>
        <div className="p-6">
          {sync && !sync.move_music_configured ? (
            <p className="text-xs" style={{ color: "var(--fg-muted)" }}>{tr("builder.submit.sync_not_connected")}</p>
          ) : (
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
              <Summary label={tr("builder.submit.sync_external_id")} value={syncExternalDisplay} />
              <Summary label={tr("builder.submit.sync_mode")} value={syncModeDisplay} />
              <Summary label={tr("builder.submit.sync_tracks")} value={isPreUpstream ? "—" : `${syncedTracks}/${draft.tracks.length}`} />
              <Summary label={tr("builder.submit.sync_entities")} value={isPreUpstream ? "—" : String(syncedEntities)} />
            </div>
          )}
          {sync?.release.last_error ? (
            <div className="mt-4 rounded-md border px-4 py-3 text-xs" style={{ borderColor: "rgba(239,68,68,0.4)", backgroundColor: "rgba(239,68,68,0.07)" }}>
              <div className="font-mono font-bold" style={{ color: "#ef4444" }}>{tr("builder.submit.sync_error")}</div>
              <div className="mt-1" style={{ color: "var(--fg-secondary)" }}>{sync.release.last_error}</div>
            </div>
          ) : null}
        </div>
      </section>

      {/* 预检 */}
      <section className="panel">
        <div className="flex items-center justify-between border-b px-6 py-4" style={{ borderColor: "var(--border-primary)" }}>
          <span className="label-mono">{tr("builder.review.heading")}</span>
          <button className="btn-ghost" disabled={props.busy} onClick={() => void props.onRun()}>
            {props.busy ? <Loader2 size={14} className="animate-spin" /> : null} {tr("builder.review.run")}
          </button>
        </div>
        <div className="p-6 space-y-5">
          {props.qc ? (
            <div>
              <div className="flex items-center gap-2">
                {props.qc.ok ? <CheckCircle2 size={16} style={{ color: "var(--success)" }} /> : <XCircle size={16} style={{ color: "#ef4444" }} />}
                <span className="text-sm" style={{ color: "var(--fg-primary)" }}>{props.qc.ok ? tr("builder.review.qc_ok") : tr("builder.review.qc_fail")}</span>
              </div>
              <div className="mt-3 space-y-2">
                {props.qc.checks.map(c => (
                  <div key={c.key} className="flex items-start gap-3 rounded-md border px-4 py-3" style={{ borderColor: "var(--border-primary)", backgroundColor: "var(--bg-tertiary)" }}>
                    {c.passed ? <CheckCircle2 size={14} style={{ color: "var(--success)" }} className="mt-0.5 shrink-0" /> : <AlertCircle size={14} style={{ color: "#ef4444" }} className="mt-0.5 shrink-0" />}
                    <div className="min-w-0">
                      <div className="text-sm" style={{ color: "var(--fg-primary)" }}>{c.label}</div>
                      {c.issues.length > 0 ? <ul className="mt-1 list-disc pl-4 text-xs" style={{ color: "var(--fg-secondary)" }}>{c.issues.map((it, i) => <li key={i}>{it}</li>)}</ul> : null}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : <p className="text-sm" style={{ color: "var(--fg-muted)" }}>{tr("builder.review.qc_pending")}</p>}

          {props.estimate ? (
            <div className="rounded-md border p-5" style={{ borderColor: "var(--border-primary)", backgroundColor: "var(--bg-tertiary)" }}>
              <span className="label-mono">{tr("builder.review.quota")}</span>
              <div className="mt-3 grid grid-cols-2 gap-4 sm:grid-cols-4">
                <Metric label={tr("builder.review.track_count")} value={String(props.estimate.track_count)} />
                <Metric label={tr("builder.review.missing_isrc")} value={String(props.estimate.missing_isrc_count)} />
                <Metric label={tr("builder.review.cost")} value={props.estimate.total_points.toLocaleString()} accent />
                <Metric label={tr("builder.review.balance")} value={props.estimate.balance != null ? props.estimate.balance.toLocaleString() : "—"} />
              </div>
              {props.estimate.sufficient === false ? (
                <div className="mt-3 rounded-md border px-4 py-3 text-xs" style={{ borderColor: "rgba(239,68,68,0.45)", backgroundColor: "rgba(239,68,68,0.07)" }}>
                  <div className="flex items-center gap-2" style={{ color: "#ef4444" }}>
                    <AlertCircle size={13} /> {tr("builder.review.insufficient")}
                  </div>
                  <div className="mt-2 flex flex-wrap gap-x-6 gap-y-1 font-mono" style={{ color: "var(--fg-secondary)" }}>
                    <span>{tr("builder.review.required")}: <b style={{ color: "#ef4444" }}>{props.estimate.total_points.toLocaleString()}</b></span>
                    <span>{tr("builder.review.available")}: <b style={{ color: "var(--fg-primary)" }}>{props.estimate.balance != null ? props.estimate.balance.toLocaleString() : "—"}</b></span>
                    {props.estimate.balance != null ? (
                      <span>{tr("builder.review.shortfall")}: <b style={{ color: "#ef4444" }}>{Math.max(0, props.estimate.total_points - props.estimate.balance).toLocaleString()}</b></span>
                    ) : null}
                  </div>
                  <button type="button" className="btn-primary mt-3 !px-3 !py-1.5 text-xs" onClick={props.onTopUp}>
                    {tr("builder.review.top_up")}
                  </button>
                </div>
              ) : null}
            </div>
          ) : null}
        </div>
      </section>

      {/* 提交 */}
      <section className="panel p-8">
        <div className="flex items-start gap-4">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-md border" style={{ borderColor: "var(--accent)", color: "var(--accent)", backgroundColor: "var(--accent-weak)" }}>
            <Rocket size={18} />
          </div>
          <div>
            <h2 className="text-lg" style={{ color: "var(--fg-primary)" }}>{tr("builder.submit_title")}</h2>
            <p className="mt-1 text-sm leading-relaxed" style={{ color: "var(--fg-secondary)" }}>{tr("builder.submit_hint")}</p>
          </div>
        </div>
        <div className="mt-6 flex justify-end">
          <div className="flex flex-col items-end gap-2">
            <button className="btn-primary" disabled={props.busy || !ready} onClick={() => void props.onSubmit()}>
              {props.busy ? <Loader2 size={14} className="animate-spin" /> : <Rocket size={14} />} {tr("builder.submit_button")}
            </button>
            {!ready && firstFailed ? (
              <div className="text-right font-mono text-[10px]" style={{ color: "#f59e0b" }}>
                {tr(`builder.submit.check_${firstFailed.key}`)}
                <button type="button" className="ml-2 underline underline-offset-2" style={{ color: "var(--accent)" }}
                  onClick={() => props.onGoStep(checkTargetStep(firstFailed.key))}>
                  {tr("builder.submit.fix")}
                </button>
              </div>
            ) : null}
          </div>
        </div>
      </section>
    </div>
  );
}

// ===== 通用小组件 =====
function EntitySyncBadge(props: {
  tr: Tr; entity: EntityDetailDto | null | undefined; disabled: boolean; syncConfigured: boolean;
  onSync: (id: number) => Promise<void>;
}): React.ReactElement | null {
  const { entity } = props;
  const [syncing, setSyncing] = useState(false);
  const [failed, setFailed] = useState(false);

  async function sync(): Promise<void> {
    if (!entity || syncing) return;
    setSyncing(true);
    setFailed(false);
    try {
      await props.onSync(entity.id);
    } catch {
      setFailed(true);
    } finally {
      setSyncing(false);
    }
  }

  if (!entity) return null;
  if (isEntitySynced(entity)) {
    const externalId = entity.move_music?.external_id ?? null;
    return (
      <div className="mt-1.5 flex items-center gap-1.5 text-[10px]" style={{ color: "var(--success)" }}>
        <CheckCircle2 size={11} />
        <span>{props.tr("builder.metadata.entity_synced")}{externalId ? ` · ${externalId}` : ""}</span>
      </div>
    );
  }
  if (!props.syncConfigured) {
    return <div className="mt-1.5 text-[10px]" style={{ color: "var(--fg-muted)" }}>{props.tr("builder.metadata.mm_not_configured")}</div>;
  }
  return (
    <div className="mt-1.5 rounded border px-2 py-1.5 text-[10px]"
      style={{ borderColor: "rgba(245,158,11,0.35)", backgroundColor: "rgba(245,158,11,0.06)", color: "var(--warning, #f59e0b)" }}>
      <div>{failed ? props.tr("builder.metadata.entity_sync_failed") : props.tr("builder.metadata.entity_not_synced")}</div>
      <button type="button" className="mt-1 underline underline-offset-2 disabled:opacity-50"
        style={{ color: "var(--accent)" }} disabled={props.disabled || syncing} onClick={() => void sync()}>
        {syncing ? props.tr("builder.metadata.entity_syncing") : props.tr("builder.metadata.entity_sync")}
      </button>
    </div>
  );
}

function EntitySelect(props: {
  label: string; value: string; onChange: (v: string) => void; items: EntitySummaryDto[]; tr: Tr; disabled: boolean;
  onCreate: (name: string) => Promise<EntitySummaryDto>;
}): React.ReactElement {
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);

  async function create(): Promise<void> {
    if (!name.trim()) return;
    setBusy(true);
    try {
      const e = await props.onCreate(name.trim());
      props.onChange(String(e.id));
      setAdding(false); setName("");
    } finally { setBusy(false); }
  }

  return (
    <div className="block">
      <div className="flex items-center justify-between">
        <span className="label-mono">{props.label}</span>
        <button className="text-xs hover:text-[var(--accent)]" style={{ color: "var(--fg-muted)" }} disabled={props.disabled} onClick={() => setAdding(a => !a)}>
          <Plus size={12} className="inline" /> {props.tr("builder.metadata.new_entity")}
        </button>
      </div>
      <select className={INPUT + " mt-1.5"} style={borderStyle} value={props.value} disabled={props.disabled} onChange={e => props.onChange(e.target.value)}>
        <option value="">—</option>
        {props.items.map(e => <option key={e.id} value={e.id}>{e.name}</option>)}
      </select>
      {adding ? (
        <div className="mt-2 flex gap-2">
          <input className={INPUT} style={borderStyle} value={name} placeholder={props.tr("builder.metadata.entity_name")} onChange={e => setName(e.target.value)} />
          <button className="btn-ghost" disabled={busy} onClick={() => void create()}>
            {busy ? <Loader2 size={13} className="animate-spin" /> : props.tr("builder.metadata.entity_add")}
          </button>
        </div>
      ) : null}
    </div>
  );
}

function Summary({ label, value }: { label: string; value: string }): React.ReactElement {
  return (
    <div>
      <div className="label-mono">{label}</div>
      <div className="mt-1 truncate text-sm" style={{ color: "var(--fg-primary)" }}>{value}</div>
    </div>
  );
}

function ErrorBanner({ text }: { text: string }): React.ReactElement {
  return (
    <div className="flex items-start gap-3 rounded-md border px-4 py-3" style={{ borderColor: "rgba(239,68,68,0.45)", backgroundColor: "rgba(239,68,68,0.07)" }}>
      <AlertCircle size={15} style={{ color: "#ef4444" }} className="mt-0.5 shrink-0" />
      <div className="text-sm" style={{ color: "var(--fg-secondary)" }}>{text}</div>
    </div>
  );
}

function Metric({ label, value, accent }: { label: string; value: string; accent?: boolean }): React.ReactElement {
  return (
    <div>
      <div className="label-mono">{label}</div>
      <div className="mt-1 font-mono text-xl" style={{ color: accent ? "var(--accent)" : "var(--fg-primary)" }}>{value}</div>
    </div>
  );
}

function releaseTypeLabel(tr: Tr, rt: string): string {
  const map: Record<string, string> = {
    SINGLE: "rt_single", EP: "rt_ep", ALBUM: "rt_album", COMPILATION: "rt_compilation",
  };
  const key = map[rt];
  return key ? tr(`builder.core.${key}`) : rt;
}

function cidStrategyKey(s: string): string | null {
  if (s === "MONETIZE") return "cid_monetize";
  if (s === "TRACK") return "cid_track";
  if (s === "BLOCK") return "cid_block";
  return null;
}

function genreLabel(g: GenreDto, lang: string): string {
  if (lang.startsWith("zh")) return g.name_zh ?? g.name_en ?? g.code;
  return g.name_en ?? g.name_zh ?? g.code;
}

function languageLabel(l: LanguageDto, lang: string): string {
  const name = lang.startsWith("zh") ? (l.name_zh || l.name_en) : (l.name_en || l.name_zh);
  return name ? `${l.code} · ${name}` : l.code;
}

function genreName(genres: GenreDto[], code: string | null, lang: string): string {
  if (!code) return "—";
  const g = genres.find(x => x.code === code);
  return g ? genreLabel(g, lang) : code;
}
