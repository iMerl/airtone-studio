import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate, useSearchParams } from "react-router-dom";
import { ArrowLeft, Loader2, Plus } from "lucide-react";
import type {
  DspRuleDto, EntityDetailDto, GenreDto, LanguageDto, QcGuardResultDto, ReleaseDraftDto,
  ReleaseQuotaEstimateDto, ReleaseSubmitResultDto, TerritoryGroupDto,
} from "@airtone/shared";
import { WORKPLACE_RELEASE_TYPE } from "@airtone/shared";
import { useDistribution, useDistributionErrorMessage } from "@/contexts/DistributionContext";
import { useToast } from "@/components/ui/toast";

import { INPUT, borderStyle } from "./builder/constants.js";
import {
  formatClock, isEntitySynced, releaseTypeLabel, todayIso,
} from "./builder/helpers.js";
import { buildReleasePatch, formFromDraft } from "./builder/form.js";
import { ErrorBanner } from "./builder/components/Primitives.js";
import { StepBar } from "./builder/components/StepBar.js";
import { NamingRulesPanel } from "./builder/components/NamingRulesPanel.js";
import { CandidatesModal } from "./builder/components/CandidatesModal.js";
import { CoreStep } from "./builder/components/CoreStep.js";
import { MetadataStep } from "./builder/components/MetadataStep.js";
import { AssetsStep } from "./builder/components/AssetsStep.js";
import { SubmitStep } from "./builder/components/SubmitStep.js";
import type { ReleaseForm, Step, Tr } from "./builder/types.js";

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
    catch (e) { setErr(errText(e)); throw e; }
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

  /**
   * 逐文件上传：每次请求只带一个文件，才能拿到该文件真实的发送进度；
   * 返回失败文件的下标，由上传队列逐项标记。
   */
  const uploadTracks = useCallback(async (
    files: File[],
    onFileProgress: (index: number, pct: number) => void,
  ): Promise<number[]> => {
    if (releaseId == null) return files.map((_, i) => i);
    setBusy(true); setErr(null);
    const failed: number[] = [];
    let succeeded = 0;
    try {
      for (let i = 0; i < files.length; i += 1) {
        const file = files[i];
        if (!file) continue;
        onFileProgress(i, 0);
        try {
          applyDraft(await api.uploadTracks(releaseId, [file], pct => onFileProgress(i, pct)));
          succeeded += 1;
        } catch (e) {
          failed.push(i);
          setErr(errText(e));
        }
      }
    } finally { setBusy(false); }
    if (succeeded > 0) toast.success({ title: tr("builder.tracks_uploaded") });
    return failed;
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
          onSyncEntity={syncEntity}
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
