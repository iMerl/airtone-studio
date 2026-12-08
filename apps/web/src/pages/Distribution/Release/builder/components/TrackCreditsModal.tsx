import { useEffect, useRef, useState, type ReactElement } from "react";
import { Loader2, Plus, X } from "lucide-react";
import type { ContributorDto, EntityDetailDto, EntitySummaryDto, ReleaseDraftTrackDto } from "@airtone/shared";
import { SMALL, TRACK_CONTRIBUTOR_ROLES, borderStyle } from "../constants";
import { creditIssuesFor, expectedEntityTypeForRole, isEntitySynced, normalizeContributorRole, roleLabelKey } from "../helpers";
import type { Tr } from "../types";
import { EntitySyncBadge } from "./EntityFields";

export function TrackCreditsModal(props: {
  tr: Tr; track: ReleaseDraftTrackDto;
  entityMap: Map<number, EntityDetailDto>; syncConfigured: boolean;
  onClose: () => void;
  onSave: (c: ContributorDto[]) => Promise<void>;
  onApplyAll: (c: ContributorDto[]) => Promise<void>;
  onSyncEntity: (id: number) => Promise<void>;
  onSearchEntities: (type: "artist" | "publisher" | "contributor", q: string) => Promise<EntityDetailDto[]>;
}): ReactElement {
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
    return expectedEntityTypeForRole(role) as "artist" | "publisher" | "contributor";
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

  function pickEntity(idx: number, role: string, e: EntitySummaryDto): void {
    setList(l => l.map((x, i) => (i === idx
      ? { ...x, entity_id: e.id, entity_name: e.name, entity_type: entityTypeForRole(role), name: e.name }
      : x)));
    setResults(r => ({ ...r, [idx]: [] }));
    setQueries(q => ({ ...q, [idx]: "" }));
  }

  function serialize(items: ContributorDto[]): ContributorDto[] {
    return items
      .filter(c => c.entity_id != null)
      .map(c => ({
        role: normalizeContributorRole(c.role ?? "", TRACK_CONTRIBUTOR_ROLES),
        entity_type: c.entity_id != null ? expectedEntityTypeForRole(c.role ?? "") : null,
        entity_id: c.entity_id ?? null,
        entity_name: c.entity_name ?? null,
        name: (c.name ?? "").trim() || c.entity_name || null,
      }));
  }

  async function submit(): Promise<void> {
    const missingRole = list.some(c => (c.entity_id != null || (c.name ?? "").trim()) && !normalizeContributorRole(c.role ?? "", TRACK_CONTRIBUTOR_ROLES));
    if (missingRole) { setError(tr("builder.lineup.role_required")); return; }
    // 对齐上游：演职员必须来自已有实体，不允许仅填写显示名。
    if (list.some(c => (c.role ?? "").trim() && c.entity_id == null)) { setError(tr("builder.lineup.entity_required")); return; }
    const mismatch = list.some(c => {
      if (c.entity_id == null) return false;
      const actual = (c.entity_type ?? "").trim().toLowerCase();
      return !!actual && actual !== expectedEntityTypeForRole(c.role ?? "");
    });
    if (mismatch) { setError(tr("builder.lineup.entity_type_mismatch")); return; }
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
              const selected = c.entity_id != null ? props.entityMap.get(c.entity_id) ?? null : null;
              const actualType = (c.entity_type ?? "").trim().toLowerCase();
              const typeMismatch = c.entity_id != null && !!actualType && !!role && actualType !== expectedEntityTypeForRole(role);
              return (
                <div key={idx} className="grid grid-cols-12 items-start gap-2">
                  <div className="col-span-3">
                    <select className={SMALL + " w-full"} style={borderStyle} value={role} disabled={saving || applying}
                      onChange={e => {
                        const nextRole = e.target.value;
                        setList(l => l.map((x, i) => (i === idx
                          ? { ...x, role: nextRole, entity_id: null, entity_name: null, entity_type: expectedEntityTypeForRole(nextRole), name: null }
                          : x)));
                        setResults(r => ({ ...r, [idx]: [] }));
                        setQueries(q => ({ ...q, [idx]: "" }));
                      }}>
                      <option value="" disabled>{tr("builder.lineup.select_role")}</option>
                      {TRACK_CONTRIBUTOR_ROLES.map(r => <option key={r} value={r}>{tr(`builder.roles.${roleLabelKey(r)}`)}</option>)}
                      {role && !roleInList ? <option value={role}>{role}</option> : null}
                    </select>
                  </div>
                  <div className="col-span-8">
                    <div className="relative">
                      {c.entity_id != null ? (
                        <div className="flex items-center justify-between gap-2 rounded border px-3 py-1.5"
                          style={{ borderColor: "rgba(245,158,11,0.35)", backgroundColor: "var(--bg-tertiary)" }}>
                          <div className="min-w-0">
                            <div className="truncate text-xs" style={{ color: "var(--fg-primary)" }}>{c.entity_name || selected?.name || `#${c.entity_id}`}</div>
                            <div className="font-mono text-[10px] uppercase" style={{ color: "var(--fg-muted)" }}>{selected?.entity_type || actualType || "—"}</div>
                          </div>
                          <button className="btn-ghost !px-2 !py-0.5 text-[10px]" disabled={saving || applying}
                            onClick={() => setList(l => l.map((x, i) => (i === idx ? { ...x, entity_type: null, entity_id: null, entity_name: null, name: null } : x)))}>
                            {tr("builder.lineup.clear")}
                          </button>
                        </div>
                      ) : (
                        <>
                          <input className={SMALL + " w-full"} style={borderStyle}
                            value={queries[idx] ?? ""} placeholder={role ? tr("builder.lineup.search_entity") : tr("builder.lineup.select_role")}
                            disabled={!role || saving || applying}
                            onChange={e => onQueryChange(idx, role, e.target.value)} />
                          {role && opts.length > 0 ? (
                            <div className="absolute z-20 mt-1 max-h-48 w-full overflow-y-auto rounded-md border"
                              style={{ borderColor: "var(--border-primary)", backgroundColor: "var(--bg-primary)" }}>
                              {opts.map(e => (
                                <button key={e.id} className="flex w-full items-center justify-between gap-2 border-b px-3 py-2 text-left last:border-0"
                                  style={{ borderColor: "var(--border-primary)" }}
                                  onClick={() => pickEntity(idx, role, e)}>
                                  <span className="truncate text-xs" style={{ color: "var(--fg-primary)" }}>{e.name}</span>
                                  <span className="font-mono text-[10px]" style={{ color: isEntitySynced(e) ? "var(--success)" : "var(--fg-muted)" }}>
                                    {isEntitySynced(e) ? tr("builder.lineup.entity_synced_option") : tr("builder.lineup.entity_not_synced_option")}
                                  </span>
                                </button>
                              ))}
                            </div>
                          ) : null}
                        </>
                      )}
                    </div>
                    {typeMismatch ? (
                      <div className="mt-1 text-[10px]" style={{ color: "var(--danger, #ef4444)" }}>{tr("builder.lineup.entity_type_mismatch")}</div>
                    ) : null}
                    {selected ? (
                      <EntitySyncBadge tr={tr} entity={selected} disabled={saving || applying}
                        syncConfigured={props.syncConfigured} onSync={props.onSyncEntity} />
                    ) : null}
                    {c.entity_id == null && (c.name ?? "").trim() ? (
                      <div className="mt-1 text-[10px]" style={{ color: "var(--fg-muted)" }}>{tr("builder.lineup.legacy_name_hint")}</div>
                    ) : null}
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
