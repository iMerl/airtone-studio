import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate, useSearchParams } from "react-router-dom";
import {
  AlertCircle, ArrowLeft, CheckCircle2, ChevronDown, ChevronUp, FileAudio, Image as ImageIcon,
  Loader2, Plus, Rocket, Trash2, Upload, XCircle,
} from "lucide-react";
import type {
  ContributorDto, EntitySummaryDto, GenreDto, QcGuardResultDto, ReleaseDraftDto,
  ReleaseQuotaEstimateDto, ReleaseSubmitResultDto,
} from "@airtone/shared";
import { WORKPLACE_RELEASE_TYPE, WORKPLACE_YOUTUBE_CID_STRATEGY } from "@airtone/shared";
import { useDistribution, useDistributionErrorMessage } from "@/contexts/DistributionContext";
import { useToast } from "@/components/ui/toast";

type Tr = (k: string, o?: any) => string;

const INPUT = "w-full rounded-md border px-3 py-2 bg-[var(--bg-primary)] outline-none text-sm disabled:opacity-50";
const AK_DECLARATIONS = ["none", "partly", "all"] as const;
const CONTRIBUTOR_ROLES = ["composer", "lyricist", "producer", "arranger", "vocalist", "mixing_engineer", "mastering_engineer"] as const;

export function ReleaseBuilderPage(): React.ReactElement {
  const { api } = useDistribution();
  const errText = useDistributionErrorMessage();
  const { t, i18n } = useTranslation(["distribution", "common"]);
  const tr = t as unknown as Tr;
  const toast = useToast();
  const nav = useNavigate();
  const [sp, setSp] = useSearchParams();

  const releaseIdParam = sp.get("id");
  const releaseId = releaseIdParam ? Number(releaseIdParam) : null;

  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [draft, setDraft] = useState<ReleaseDraftDto | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const [genres, setGenres] = useState<GenreDto[]>([]);
  const [artists, setArtists] = useState<EntitySummaryDto[]>([]);
  const [labels, setLabels] = useState<EntitySummaryDto[]>([]);

  const [qc, setQc] = useState<QcGuardResultDto | null>(null);
  const [estimate, setEstimate] = useState<ReleaseQuotaEstimateDto | null>(null);
  const [submitResult, setSubmitResult] = useState<ReleaseSubmitResultDto | null>(null);

  // ===== 草稿创建 =====
  const [newTitle, setNewTitle] = useState("");
  const [newType, setNewType] = useState<string>("SINGLE");

  const loadDraft = useCallback(async (id: number): Promise<ReleaseDraftDto | null> => {
    try {
      const d = await api.getDraft(id);
      setDraft(d);
      return d;
    } catch (e) {
      setErr(errText(e));
      return null;
    }
  }, [api, errText]);

  useEffect(() => {
    if (releaseId == null || !Number.isFinite(releaseId)) return;
    setBusy(true);
    void loadDraft(releaseId).finally(() => setBusy(false));
  }, [releaseId, loadDraft]);

  useEffect(() => {
    void api.genres().then(g => setGenres(g.items)).catch(() => {});
    void api.entities({ entity_type: "artist", limit: 200 }).then(e => setArtists(e.items)).catch(() => {});
    void api.entities({ entity_type: "label", limit: 200 }).then(e => setLabels(e.items)).catch(() => {});
  }, [api]);

  // ===== 草稿创建 =====
  async function createDraft(): Promise<void> {
    setBusy(true);
    setErr(null);
    try {
      const r = await api.createDraft({ title: newTitle.trim() || undefined, release_type: newType, local_source: "airtone-studio" });
      setSp({ id: String(r.release_id) });
      toast.success({ title: tr("builder.created_title") });
    } catch (e) {
      setErr(errText(e));
    } finally {
      setBusy(false);
    }
  }

  if (releaseId == null || !Number.isFinite(releaseId)) {
    return (
      <div className="mx-auto max-w-3xl px-6 py-8 space-y-6">
        <div>
          <button className="btn-ghost" onClick={() => nav("/distribution/releases")}><ArrowLeft size={14} /> {tr("builder.back_list")}</button>
        </div>
        <section className="panel p-8">
          <span className="chip chip-accent">{tr("builder.title_en")}</span>
          <h1 className="mt-3 text-3xl font-light tracking-tight" style={{ color: "var(--fg-primary)" }}>{tr("builder.new_title")}</h1>
          <p className="mt-2 text-sm" style={{ color: "var(--fg-secondary)" }}>{tr("builder.new_subtitle")}</p>

          {err ? <ErrorBanner text={err} /> : null}

          <div className="mt-6 space-y-4">
            <label className="block">
              <span className="label-mono">{tr("builder.details.title")}</span>
              <input className={INPUT + " mt-1.5"} style={borderStyle} value={newTitle} disabled={busy} onChange={e => setNewTitle(e.target.value)} placeholder={tr("releases.untitled")} />
            </label>
            <label className="block">
              <span className="label-mono">{tr("builder.details.release_type")}</span>
              <select className={INPUT + " mt-1.5"} style={borderStyle} value={newType} disabled={busy} onChange={e => setNewType(e.target.value)}>
                {WORKPLACE_RELEASE_TYPE.map(rt => <option key={rt} value={rt}>{rt}</option>)}
              </select>
            </label>
          </div>

          <div className="mt-6 flex justify-end">
            <button className="btn-primary" disabled={busy} onClick={() => void createDraft()}>
              {busy ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14} />} {tr("builder.create")}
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
          <span className="font-mono">#{releaseId}</span>
          {draft ? <span className="chip">{tr(`status.${draft.status.toLowerCase()}`)}</span> : null}
        </div>
      </div>

      <StepBar step={step} tr={tr} />

      {err ? <ErrorBanner text={err} /> : null}

      {busy && !draft ? (
        <div className="panel p-8 flex items-center gap-2 text-sm" style={{ color: "var(--fg-muted)" }}>
          <Loader2 size={16} className="animate-spin" /> {tr("common:status.loading")}
        </div>
      ) : null}

      {draft && step === 1 ? (
        <DetailsStep
          draft={draft} genres={genres} artists={artists} labels={labels} tr={tr} lang={i18n.language}
          busy={busy}
          onSave={async (patch) => {
            setBusy(true); setErr(null);
            try { const d = await api.patchRelease(releaseId, patch); setDraft(d); toast.success({ title: tr("builder.saved") }); return true; }
            catch (e) { setErr(errText(e)); return false; }
            finally { setBusy(false); }
          }}
          onUploadCover={async (file) => {
            setBusy(true); setErr(null);
            try { const d = await api.uploadCover(releaseId, file); setDraft(d); toast.success({ title: tr("builder.cover_uploaded") }); }
            catch (e) { setErr(errText(e)); }
            finally { setBusy(false); }
          }}
          onNewArtist={async (name) => { const e = await api.createEntity({ name, entity_type: "artist" }); setArtists(prev => [...prev, e]); return e; }}
          onNewLabel={async (name) => { const e = await api.createEntity({ name, entity_type: "label" }); setLabels(prev => [...prev, e]); return e; }}
        />
      ) : null}

      {draft && step === 2 ? (
        <LineupStep
          draft={draft} artists={artists} genres={genres} tr={tr} lang={i18n.language} busy={busy}
          onUploadTracks={async (files) => {
            setBusy(true); setErr(null);
            try { const d = await api.uploadTracks(releaseId, files); setDraft(d); toast.success({ title: tr("builder.tracks_uploaded") }); }
            catch (e) { setErr(errText(e)); throw e; }
            finally { setBusy(false); }
          }}
          onPatchTrack={async (trackId, patch) => {
            setBusy(true); setErr(null);
            try { setDraft(await api.patchTrack(releaseId, trackId, patch)); }
            catch (e) { setErr(errText(e)); }
            finally { setBusy(false); }
          }}
          onContributors={async (trackId, contributors) => {
            setBusy(true); setErr(null);
            try { setDraft(await api.updateContributors(releaseId, trackId, contributors)); }
            catch (e) { setErr(errText(e)); }
            finally { setBusy(false); }
          }}
          onDeleteTrack={async (trackId) => {
            setBusy(true); setErr(null);
            try { setDraft(await api.deleteTrack(releaseId, trackId)); toast.info({ title: tr("builder.track_deleted") }); }
            catch (e) { setErr(errText(e)); }
            finally { setBusy(false); }
          }}
          onReorder={async (ordered) => {
            setBusy(true); setErr(null);
            try {
              setDraft(await api.reorderTracks(releaseId, {
                tracks: ordered.map((t, i) => ({ track_id: t.id, disc_no: t.disc_no, track_no: i + 1 })),
              }));
            } catch (e) { setErr(errText(e)); }
            finally { setBusy(false); }
          }}
        />
      ) : null}

      {draft && step === 3 ? (
        <ReviewStep
          draft={draft} tr={tr} busy={busy} qc={qc} estimate={estimate}
          onRun={async () => {
            setBusy(true); setErr(null);
            try {
              const [q, est] = await Promise.all([api.qcGuard(releaseId), api.quotaEstimate(releaseId)]);
              setQc(q); setEstimate(est);
            } catch (e) { setErr(errText(e)); }
            finally { setBusy(false); }
          }}
        />
      ) : null}

      {draft && step === 4 ? (
        <SubmitStep draft={draft} tr={tr} busy={busy} result={submitResult} onSubmit={async () => {
          setBusy(true); setErr(null);
          try {
            const r = await api.submit(releaseId);
            setSubmitResult(r);
            setDraft(await api.getDraft(releaseId));
            toast.success({ title: tr("builder.submit_done") });
          } catch (e) { setErr(errText(e)); }
          finally { setBusy(false); }
        }} />
      ) : null}

      {/* 底部步骤导航 */}
      {draft ? (
        <div className="flex items-center justify-between">
          <button className="btn-ghost" disabled={busy || step === 1} onClick={() => setStep(s => (Math.max(1, (s as number) - 1) as 1 | 2 | 3 | 4))}>
            {tr("builder.prev")}
          </button>
          <button className="btn-primary" disabled={busy || step === 4 || (step === 2 && draft.tracks.length === 0)} onClick={() => setStep(s => (Math.min(4, (s as number) + 1) as 1 | 2 | 3 | 4))}>
            {step === 3 ? tr("builder.goto_submit") : tr("builder.next")}
          </button>
        </div>
      ) : null}
    </div>
  );
}

const borderStyle: React.CSSProperties = { borderColor: "var(--border-primary)", color: "var(--fg-primary)" };

// ===== 步骤条 =====
function StepBar({ step, tr }: { step: number; tr: Tr }): React.ReactElement {
  const steps = ["details", "lineup", "review", "submit"] as const;
  return (
    <div className="panel flex flex-wrap items-center gap-x-2 gap-y-2 p-4">
      {steps.map((s, i) => {
        const n = i + 1;
        const active = n === step;
        const done = n < step;
        return (
          <React.Fragment key={s}>
            <div className="flex items-center gap-2 rounded-md px-3 py-1.5" style={{ backgroundColor: active ? "var(--accent-weak)" : "transparent" }}>
              <span className="flex h-6 w-6 items-center justify-center rounded-full border text-xs" style={{ borderColor: active || done ? "var(--accent)" : "var(--border-primary)", color: active || done ? "var(--accent)" : "var(--fg-muted)" }}>
                {done ? <CheckCircle2 size={13} /> : n}
              </span>
              <span className="text-sm" style={{ color: active ? "var(--fg-primary)" : "var(--fg-secondary)" }}>{tr(`builder.steps.${s}`)}</span>
            </div>
            {i < steps.length - 1 ? <div className="h-px w-4" style={{ backgroundColor: "var(--border-primary)" }} /> : null}
          </React.Fragment>
        );
      })}
    </div>
  );
}

// ===== Step 1: 详情/元数据 =====
function DetailsStep(props: {
  draft: ReleaseDraftDto; genres: GenreDto[]; artists: EntitySummaryDto[]; labels: EntitySummaryDto[];
  tr: Tr; lang: string; busy: boolean;
  onSave: (patch: Record<string, unknown>) => Promise<boolean>;
  onUploadCover: (file: File) => Promise<void>;
  onNewArtist: (name: string) => Promise<EntitySummaryDto>;
  onNewLabel: (name: string) => Promise<EntitySummaryDto>;
}): React.ReactElement {
  const { draft, tr } = props;
  const [title, setTitle] = useState(draft.title);
  const [releaseType, setReleaseType] = useState(draft.release_type);
  const [releaseDate, setReleaseDate] = useState(draft.release_date ?? "");
  const [language, setLanguage] = useState(draft.language ?? "");
  const [genre, setGenre] = useState(draft.primary_genre ?? "");
  const [artistId, setArtistId] = useState<string>(draft.primary_artist_id != null ? String(draft.primary_artist_id) : "");
  const [labelId, setLabelId] = useState<string>(draft.label_id != null ? String(draft.label_id) : "");
  const [explicit, setExplicit] = useState(draft.explicit);
  const [copyright, setCopyright] = useState(draft.copyright_holder ?? "");
  const [cidStrategy, setCidStrategy] = useState(draft.youtube_cid_strategy || "MONETIZE");
  const coverRef = useRef<HTMLInputElement>(null);

  async function save(): Promise<void> {
    const ok = await props.onSave({
      title: title.trim(),
      release_type: releaseType,
      release_date: releaseDate || null,
      language: language || null,
      primary_genre: genre || null,
      primary_artist_id: artistId ? Number(artistId) : null,
      label_id: labelId ? Number(labelId) : null,
      explicit,
      copyright_holder: copyright || null,
      youtube_cid_strategy: cidStrategy,
    });
    void ok;
  }

  return (
    <section className="panel">
      <div className="border-b px-6 py-4" style={{ borderColor: "var(--border-primary)" }}>
        <span className="label-mono">{tr("builder.details.heading")}</span>
      </div>
      <div className="grid grid-cols-1 gap-5 p-6 md:grid-cols-2">
        <label className="block md:col-span-2">
          <span className="label-mono">{tr("builder.details.title")}</span>
          <input className={INPUT + " mt-1.5"} style={borderStyle} value={title} disabled={props.busy} onChange={e => setTitle(e.target.value)} />
        </label>
        <label className="block">
          <span className="label-mono">{tr("builder.details.release_type")}</span>
          <select className={INPUT + " mt-1.5"} style={borderStyle} value={releaseType} disabled={props.busy} onChange={e => setReleaseType(e.target.value)}>
            {WORKPLACE_RELEASE_TYPE.map(rt => <option key={rt} value={rt}>{rt}</option>)}
          </select>
        </label>
        <label className="block">
          <span className="label-mono">{tr("builder.details.release_date")}</span>
          <input type="date" className={INPUT + " mt-1.5"} style={borderStyle} value={releaseDate} disabled={props.busy} onChange={e => setReleaseDate(e.target.value)} />
        </label>
        <label className="block">
          <span className="label-mono">{tr("builder.details.language")}</span>
          <input className={INPUT + " mt-1.5"} style={borderStyle} value={language} disabled={props.busy} onChange={e => setLanguage(e.target.value)} placeholder="zh / en / ja" />
        </label>
        <label className="block">
          <span className="label-mono">{tr("builder.details.genre")}</span>
          <select className={INPUT + " mt-1.5"} style={borderStyle} value={genre} disabled={props.busy} onChange={e => setGenre(e.target.value)}>
            <option value="">{tr("builder.details.genre_none")}</option>
            {props.genres.map(g => <option key={g.code} value={g.code}>{genreLabel(g, props.lang)}</option>)}
          </select>
        </label>
        <EntitySelect
          label={tr("builder.details.artist")} value={artistId} onChange={setArtistId} items={props.artists} tr={tr}
          onCreate={props.onNewArtist} disabled={props.busy}
        />
        <EntitySelect
          label={tr("builder.details.label")} value={labelId} onChange={setLabelId} items={props.labels} tr={tr}
          onCreate={props.onNewLabel} disabled={props.busy}
        />
        <label className="block">
          <span className="label-mono">{tr("builder.details.copyright")}</span>
          <input className={INPUT + " mt-1.5"} style={borderStyle} value={copyright} disabled={props.busy} onChange={e => setCopyright(e.target.value)} />
        </label>
        <label className="block">
          <span className="label-mono">{tr("builder.details.cid_strategy")}</span>
          <select className={INPUT + " mt-1.5"} style={borderStyle} value={cidStrategy} disabled={props.busy} onChange={e => setCidStrategy(e.target.value)}>
            {WORKPLACE_YOUTUBE_CID_STRATEGY.map(s => <option key={s} value={s}>{s}</option>)}
          </select>
        </label>
        <label className="flex items-center gap-2 pt-6">
          <input type="checkbox" checked={explicit} disabled={props.busy} onChange={e => setExplicit(e.target.checked)} />
          <span className="text-sm" style={{ color: "var(--fg-secondary)" }}>{tr("builder.details.explicit")}</span>
        </label>
      </div>

      {/* 封面 */}
      <div className="border-t px-6 py-5" style={{ borderColor: "var(--border-primary)" }}>
        <div className="flex items-start gap-5">
          <div className="flex h-28 w-28 shrink-0 items-center justify-center overflow-hidden rounded-md border" style={{ borderColor: "var(--border-primary)", backgroundColor: "var(--bg-tertiary)" }}>
            {draft.cover_url ? <img src={draft.cover_url} alt="cover" className="h-full w-full object-cover" /> : <ImageIcon size={26} style={{ color: "var(--fg-muted)" }} />}
          </div>
          <div className="min-w-0 flex-1">
            <span className="label-mono">{tr("builder.details.cover")}</span>
            <p className="mt-1 text-xs" style={{ color: "var(--fg-muted)" }}>{tr("builder.details.cover_hint")}</p>
            <input
              ref={coverRef} type="file" accept="image/jpeg,image/png,image/webp" className="hidden"
              onChange={e => { const f = e.target.files?.[0]; if (f) void props.onUploadCover(f); e.target.value = ""; }}
            />
            <button className="btn-ghost mt-3" disabled={props.busy} onClick={() => coverRef.current?.click()}>
              <Upload size={14} /> {tr("builder.details.upload_cover")}
            </button>
          </div>
        </div>
      </div>

      <div className="flex justify-end border-t px-6 py-4" style={{ borderColor: "var(--border-primary)" }}>
        <button className="btn-primary" disabled={props.busy} onClick={() => void save()}>
          {props.busy ? <Loader2 size={14} className="animate-spin" /> : null} {tr("builder.save")}
        </button>
      </div>
    </section>
  );
}

// ===== Step 2: 曲目 =====
function LineupStep(props: {
  draft: ReleaseDraftDto; artists: EntitySummaryDto[]; genres: GenreDto[]; tr: Tr; lang: string; busy: boolean;
  onUploadTracks: (files: File[]) => Promise<void>;
  onPatchTrack: (trackId: number, patch: Record<string, unknown>) => Promise<void>;
  onContributors: (trackId: number, contributors: ContributorDto[]) => Promise<void>;
  onDeleteTrack: (trackId: number) => Promise<void>;
  onReorder: (tracks: ReleaseDraftDto["tracks"]) => Promise<void>;
}): React.ReactElement {
  const { draft, tr } = props;
  const fileRef = useRef<HTMLInputElement>(null);
  const [expanded, setExpanded] = useState<number | null>(null);

  return (
    <section className="panel">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b px-6 py-4" style={{ borderColor: "var(--border-primary)" }}>
        <span className="label-mono">{tr("builder.lineup.heading")} · {draft.tracks.length}</span>
        <div>
          <input
            ref={fileRef} type="file" accept=".wav,audio/wav,audio/x-wav" multiple className="hidden"
            onChange={e => { const files = Array.from(e.target.files ?? []); if (files.length) void props.onUploadTracks(files).catch(() => {}); e.target.value = ""; }}
          />
          <button className="btn-ghost" disabled={props.busy} onClick={() => fileRef.current?.click()}>
            {props.busy ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />} {tr("builder.lineup.upload")}
          </button>
        </div>
      </div>

      <p className="px-6 pt-4 text-xs" style={{ color: "var(--fg-muted)" }}>{tr("builder.lineup.hint")}</p>

      {draft.tracks.length === 0 ? (
        <div className="p-8 text-center text-sm" style={{ color: "var(--fg-muted)" }}>
          <FileAudio size={26} className="mx-auto" />
          <div className="mt-2">{tr("builder.lineup.empty")}</div>
        </div>
      ) : (
        <div className="divide-y" style={{ borderColor: "var(--border-primary)" }}>
          {draft.tracks.map((track, i) => (
            <TrackRow
              key={track.id} index={i} track={track} total={draft.tracks.length}
              artists={props.artists} genres={props.genres} tr={tr} lang={props.lang} busy={props.busy}
              expanded={expanded === track.id}
              onToggle={() => setExpanded(cur => (cur === track.id ? null : track.id))}
              onPatch={p => props.onPatchTrack(track.id, p)}
              onContributors={c => props.onContributors(track.id, c)}
              onDelete={() => props.onDeleteTrack(track.id)}
              onMove={dir => {
                const next = [...draft.tracks];
                const target = i + dir;
                if (target < 0 || target >= next.length) return;
                const a = next[i];
                const b = next[target];
                if (!a || !b) return;
                next[i] = b;
                next[target] = a;
                void props.onReorder(next);
              }}
            />
          ))}
        </div>
      )}
    </section>
  );
}

function TrackRow(props: {
  index: number; track: ReleaseDraftDto["tracks"][number]; total: number;
  artists: EntitySummaryDto[]; genres: GenreDto[]; tr: Tr; lang: string; busy: boolean; expanded: boolean;
  onToggle: () => void;
  onPatch: (patch: Record<string, unknown>) => Promise<void>;
  onContributors: (c: ContributorDto[]) => Promise<void>;
  onDelete: () => Promise<void>;
  onMove: (dir: number) => void;
}): React.ReactElement {
  const { track, tr } = props;
  const [title, setTitle] = useState(track.title);
  const [language, setLanguage] = useState(track.language ?? "");
  const [genre, setGenre] = useState(track.genre_code ?? "");
  const [aiDeclaration, setAiDeclaration] = useState(track.ai_declaration ?? "none");
  const [contributors, setContributors] = useState<ContributorDto[]>(track.contributors);

  useEffect(() => {
    setTitle(track.title);
    setLanguage(track.language ?? "");
    setGenre(track.genre_code ?? "");
    setAiDeclaration(track.ai_declaration ?? "none");
    setContributors(track.contributors);
  }, [track]);

  return (
    <div className="px-6 py-4">
      <div className="flex items-center gap-3">
        <span className="font-mono text-xs" style={{ color: "var(--fg-muted)" }}>{String(props.index + 1).padStart(2, "0")}</span>
        <input className={INPUT} style={borderStyle} value={title} disabled={props.busy} onChange={e => setTitle(e.target.value)} />
        <span className="hidden font-mono text-xs sm:block" style={{ color: "var(--fg-muted)" }}>{track.isrc ?? "ISRC —"}</span>
        <div className="flex shrink-0 items-center gap-1">
          <button className="btn-ghost !px-2 !py-1" disabled={props.busy || props.index === 0} onClick={() => props.onMove(-1)}><ChevronUp size={13} /></button>
          <button className="btn-ghost !px-2 !py-1" disabled={props.busy || props.index === props.total - 1} onClick={() => props.onMove(1)}><ChevronDown size={13} /></button>
          <button className="btn-ghost !px-2 !py-1" onClick={props.onToggle}><ChevronDown size={13} className={props.expanded ? "rotate-180" : ""} /></button>
        </div>
      </div>

      {props.expanded ? (
        <div className="mt-4 space-y-4 rounded-md border p-4" style={{ borderColor: "var(--border-primary)", backgroundColor: "var(--bg-tertiary)" }}>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <label className="block">
              <span className="label-mono">{tr("builder.lineup.language")}</span>
              <input className={INPUT + " mt-1.5"} style={borderStyle} value={language} disabled={props.busy} onChange={e => setLanguage(e.target.value)} />
            </label>
            <label className="block">
              <span className="label-mono">{tr("builder.lineup.genre")}</span>
              <select className={INPUT + " mt-1.5"} style={borderStyle} value={genre} disabled={props.busy} onChange={e => setGenre(e.target.value)}>
                <option value="">—</option>
                {props.genres.map(g => <option key={g.code} value={g.code}>{genreLabel(g, props.lang)}</option>)}
              </select>
            </label>
            <label className="block">
              <span className="label-mono">{tr("builder.lineup.ai_declaration")}</span>
              <select className={INPUT + " mt-1.5"} style={borderStyle} value={aiDeclaration} disabled={props.busy} onChange={e => setAiDeclaration(e.target.value)}>
                {AK_DECLARATIONS.map(a => <option key={a} value={a}>{tr(`builder.ai.${a}`)}</option>)}
              </select>
            </label>
          </div>

          {/* 贡献者 */}
          <div>
            <div className="flex items-center justify-between">
              <span className="label-mono">{tr("builder.lineup.contributors")}</span>
              <button className="btn-ghost !px-2 !py-1 text-xs" disabled={props.busy}
                onClick={() => setContributors(c => [...c, { role: "composer", entity_type: "artist", entity_id: null, entity_name: null, name: null }])}>
                <Plus size={12} /> {tr("builder.lineup.add_contributor")}
              </button>
            </div>
            {contributors.length === 0 ? (
              <p className="mt-2 text-xs" style={{ color: "var(--fg-muted)" }}>{tr("builder.lineup.no_contributors")}</p>
            ) : (
              <div className="mt-2 space-y-2">
                {contributors.map((c, idx) => (
                  <div key={idx} className="flex items-center gap-2">
                    <select className="rounded-md border px-2 py-1.5 text-xs bg-[var(--bg-primary)] outline-none" style={borderStyle}
                      value={c.role} disabled={props.busy}
                      onChange={e => setContributors(list => list.map((x, i2) => (i2 === idx ? { ...x, role: e.target.value } : x)))}>
                      {CONTRIBUTOR_ROLES.map(r => <option key={r} value={r}>{tr(`builder.roles.${r}`)}</option>)}
                    </select>
                    <select className="flex-1 rounded-md border px-2 py-1.5 text-xs bg-[var(--bg-primary)] outline-none" style={borderStyle}
                      value={c.entity_id != null ? String(c.entity_id) : ""} disabled={props.busy}
                      onChange={e => {
                        const id = e.target.value ? Number(e.target.value) : null;
                        const name = props.artists.find(a => a.id === id)?.name ?? null;
                        setContributors(list => list.map((x, i2) => (i2 === idx ? { ...x, entity_type: "artist", entity_id: id, entity_name: name } : x)));
                      }}>
                      <option value="">{tr("builder.lineup.free_name")}</option>
                      {props.artists.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
                    </select>
                    <input className="flex-1 rounded-md border px-2 py-1.5 text-xs bg-[var(--bg-primary)] outline-none" style={borderStyle}
                      value={c.entity_id != null ? "" : (c.name ?? "")} placeholder={tr("builder.lineup.name_placeholder")}
                      disabled={props.busy || c.entity_id != null}
                      onChange={e => setContributors(list => list.map((x, i2) => (i2 === idx ? { ...x, name: e.target.value } : x)))} />
                    <button className="btn-ghost !px-2 !py-1" disabled={props.busy} onClick={() => setContributors(list => list.filter((_, i2) => i2 !== idx))}>
                      <Trash2 size={12} />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="flex justify-between pt-1">
            <button className="btn-ghost" disabled={props.busy} onClick={() => void props.onDelete()}>
              <Trash2 size={13} /> {tr("builder.lineup.delete")}
            </button>
            <button className="btn-primary" disabled={props.busy} onClick={() => void (async () => {
              await props.onPatch({ title: title.trim(), language: language || null, genre_code: genre || null, ai_declaration: aiDeclaration });
              await props.onContributors(contributors);
            })()}>
              {props.busy ? <Loader2 size={14} className="animate-spin" /> : null} {tr("builder.save")}
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

// ===== Step 3: 预检 =====
function ReviewStep(props: {
  draft: ReleaseDraftDto; tr: Tr; busy: boolean; qc: QcGuardResultDto | null; estimate: ReleaseQuotaEstimateDto | null;
  onRun: () => Promise<void>;
}): React.ReactElement {
  const { qc, estimate, tr } = props;
  return (
    <section className="panel">
      <div className="flex items-center justify-between border-b px-6 py-4" style={{ borderColor: "var(--border-primary)" }}>
        <span className="label-mono">{tr("builder.review.heading")}</span>
        <button className="btn-ghost" disabled={props.busy} onClick={() => void props.onRun()}>
          {props.busy ? <Loader2 size={14} className="animate-spin" /> : null} {tr("builder.review.run")}
        </button>
      </div>

      <div className="p-6 space-y-5">
        {qc ? (
          <div>
            <div className="flex items-center gap-2">
              {qc.ok ? <CheckCircle2 size={16} style={{ color: "var(--success)" }} /> : <XCircle size={16} style={{ color: "#ef4444" }} />}
              <span className="text-sm" style={{ color: "var(--fg-primary)" }}>{qc.ok ? tr("builder.review.qc_ok") : tr("builder.review.qc_fail")}</span>
            </div>
            <div className="mt-3 space-y-2">
              {qc.checks.map(c => (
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

        {estimate ? (
          <div className="rounded-md border p-5" style={{ borderColor: "var(--border-primary)", backgroundColor: "var(--bg-tertiary)" }}>
            <span className="label-mono">{tr("builder.review.quota")}</span>
            <div className="mt-3 grid grid-cols-2 gap-4 sm:grid-cols-4">
              <Metric label={tr("builder.review.track_count")} value={String(estimate.track_count)} />
              <Metric label={tr("builder.review.missing_isrc")} value={String(estimate.missing_isrc_count)} />
              <Metric label={tr("builder.review.cost")} value={estimate.total_points.toLocaleString()} accent />
              <Metric label={tr("builder.review.balance")} value={estimate.balance != null ? estimate.balance.toLocaleString() : "—"} />
            </div>
            {estimate.sufficient === false ? (
              <div className="mt-3 flex items-center gap-2 text-xs" style={{ color: "#ef4444" }}>
                <AlertCircle size={13} /> {tr("builder.review.insufficient")}
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
    </section>
  );
}

// ===== Step 4: 提交 =====
function SubmitStep(props: {
  draft: ReleaseDraftDto; tr: Tr; busy: boolean; result: ReleaseSubmitResultDto | null; onSubmit: () => Promise<void>;
}): React.ReactElement {
  const { result, tr } = props;
  if (result) {
    return (
      <section className="panel p-8 text-center">
        <CheckCircle2 size={36} style={{ color: "var(--success)" }} className="mx-auto" />
        <h2 className="mt-4 text-xl" style={{ color: "var(--fg-primary)" }}>{tr("builder.submit_success_title")}</h2>
        <p className="mt-2 text-sm" style={{ color: "var(--fg-secondary)" }}>{result.message}</p>
        <div className="mt-4 flex flex-wrap justify-center gap-4 text-xs" style={{ color: "var(--fg-muted)" }}>
          <span>{tr("builder.submit_status")}: <b style={{ color: "var(--fg-primary)" }}>{tr(`status.${props.draft.status.toLowerCase()}`)}</b></span>
          {result.upc_assigned ? <span>UPC: <b className="font-mono" style={{ color: "var(--fg-primary)" }}>{props.draft.upc ?? "—"}</b></span> : null}
          {result.remaining_quota != null ? <span>{tr("builder.review.balance")}: <b className="font-mono" style={{ color: "var(--fg-primary)" }}>{result.remaining_quota.toLocaleString()}</b></span> : null}
        </div>
      </section>
    );
  }
  return (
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
        <button className="btn-primary" disabled={props.busy} onClick={() => void props.onSubmit()}>
          {props.busy ? <Loader2 size={14} className="animate-spin" /> : <Rocket size={14} />} {tr("builder.submit_button")}
        </button>
      </div>
    </section>
  );
}

// ===== 通用小组件 =====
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
          <Plus size={12} className="inline" /> {props.tr("builder.details.new_entity")}
        </button>
      </div>
      <select className={INPUT + " mt-1.5"} style={borderStyle} value={props.value} disabled={props.disabled} onChange={e => props.onChange(e.target.value)}>
        <option value="">—</option>
        {props.items.map(e => <option key={e.id} value={e.id}>{e.name}</option>)}
      </select>
      {adding ? (
        <div className="mt-2 flex gap-2">
          <input className={INPUT} style={borderStyle} value={name} placeholder={props.tr("builder.details.entity_name")} onChange={e => setName(e.target.value)} />
          <button className="btn-ghost" disabled={busy} onClick={() => void create()}>
            {busy ? <Loader2 size={13} className="animate-spin" /> : props.tr("builder.details.entity_add")}
          </button>
        </div>
      ) : null}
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

function genreLabel(g: GenreDto, lang: string): string {
  if (lang.startsWith("zh")) return g.name_zh ?? g.name_en ?? g.code;
  return g.name_en ?? g.name_zh ?? g.code;
}
