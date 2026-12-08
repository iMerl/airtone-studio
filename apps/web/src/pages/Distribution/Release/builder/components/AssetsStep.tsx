import { useRef, useState, type ReactElement } from "react";
import { ImageIcon, Loader2, Plus, Tags, Upload, X } from "lucide-react";
import type {
  ContributorDto, EntityDetailDto, GenreDto, LanguageDto, ReleaseDraftDto, ReleaseDraftTrackDto,
} from "@airtone/shared";
import { WORKPLACE_AI_DECLARATION } from "@airtone/shared";
import { DistributionApiError } from "@/contexts/DistributionContext";
import { COVER_MIME, COVER_UPLOAD_MAX_BYTES, MAX_COVER_BYTES, SMALL, borderStyle } from "../constants";
import { compressCoverImage, creditIssuesFor, genreLabel, readImageSize } from "../helpers";
import type { Tr, UploadQueueItem } from "../types";
import { TrackCreditsModal } from "./TrackCreditsModal";
import { TrackRow } from "./TrackRow";

export function AssetsStep(props: {
  draft: ReleaseDraftDto; tr: Tr; lang: string; busy: boolean; editable: boolean;
  genres: GenreDto[]; languages: LanguageDto[];
  entityMap: Map<number, EntityDetailDto>; syncConfigured: boolean;
  releaseGenre: string; releaseSubgenre: string;
  onApplyGenreToAll: (genre: string, subgenre: string) => Promise<void>;
  onGoToMetadata: () => void;
  onUploadCover: (file: File) => Promise<void>;
  /** 逐文件上传，回调该文件的下标与真实进度，返回失败文件的下标。 */
  onUploadTracks: (files: File[], onFileProgress: (index: number, pct: number) => void) => Promise<number[]>;
  onUploadTrackAudio: (trackId: number, file: File, onProgress?: (pct: number) => void) => Promise<void>;
  onPatchTrack: (trackId: number, patch: Record<string, unknown>) => Promise<void>;
  onContributors: (trackId: number, contributors: ContributorDto[]) => Promise<void>;
  onApplyContributorsToAll: (contributors: ContributorDto[]) => Promise<void>;
  onSearchEntities: (type: "artist" | "publisher" | "contributor", q: string) => Promise<EntityDetailDto[]>;
  onSyncEntity: (id: number) => Promise<void>;
  onDeleteTrack: (trackId: number) => Promise<void>;
  onReorder: (tracks: ReleaseDraftTrackDto[]) => Promise<void>;
  onOpenCandidates: () => void;
  onResolvePreview: (key: string) => Promise<string | null>;
}): ReactElement {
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
    // 每个文件单独一个请求，回调该文件真实的发送进度
    const failed = await props.onUploadTracks(files, (index, pct) => {
      setQueue(q => q.map((it, i) => (i === index ? { ...it, statusText: "UPLOADING...", progress: pct } : it)));
    });
    setQueue(q => q.map((it, i) => (failed.includes(i)
      ? { ...it, statusText: "FAILED", progress: 100 }
      : { ...it, statusText: "DONE", progress: 100 })));
    // 完成后自动清理队列：成功项移除，失败项保留供重试；仅清理本批次，避免误删新队列。
    const batch = new Set(items.map(it => it.id));
    window.setTimeout(() => setQueue(q => q.filter(it => !batch.has(it.id) || it.statusText === "FAILED")), 1500);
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
      try {
        await props.onUploadCover(file);
      } catch (e) {
        // 上游未启用 OSS 直传时会回退普通上传并受网关 ~1MB 限制：压缩后自动重试一次。
        if (e instanceof DistributionApiError && e.code === "PAYLOAD_TOO_LARGE") {
          await props.onUploadCover(await compressCoverImage(file, COVER_UPLOAD_MAX_BYTES));
        } else {
          throw e;
        }
      }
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
          onSyncEntity={props.onSyncEntity}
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
