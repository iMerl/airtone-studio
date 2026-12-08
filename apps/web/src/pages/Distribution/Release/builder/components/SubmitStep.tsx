import { useCallback, useEffect, useMemo, useRef, useState, type ReactElement } from "react";
import { AlertCircle, CheckCircle2, Loader2, Rocket, XCircle } from "lucide-react";
import type {
  ContributorDto, DspRuleDto, EntityDetailDto, EntitySummaryDto, GenreDto, QcGuardResultDto,
  ReleaseDraftDto, ReleaseDraftTrackDto, ReleaseQuotaEstimateDto, ReleaseSubmitResultDto, ReleaseSyncStatusDto,
} from "@airtone/shared";
import { creditIssuesFor, formatDuration, genreName, releaseTypeLabel, roleLabelKey, youtubeExcludedStoreIds } from "../helpers";
import type { CreditIssue, ReleaseForm, Step, Tr } from "../types";
import { Metric, Summary } from "./Primitives";

export function SubmitStep(props: {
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
}): ReactElement {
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
    // 必选清单排除与 YouTube 声明互斥的门店（对齐上游 mandatoryStoreIds）
    const excluded = new Set(youtubeExcludedStoreIds(form.youtube_declaration));
    return props.dspRules
      .filter(r => r.is_mandatory && !excluded.has(r.store_id) && !selected.has(r.store_id))
      .map(r => r.dsp_name);
  }, [props.dspRules, form.move_music_stores, form.youtube_declaration]);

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

    const excludedStoreIdSet = new Set(youtubeExcludedStoreIds(form.youtube_declaration));
    const conflictingStores = form.move_music_stores.filter(id => excludedStoreIdSet.has(String(id)));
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
