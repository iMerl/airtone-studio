import type { ReactElement } from "react";
import { Plus, Trash2 } from "lucide-react";
import type { ContributorDto, EntityDetailDto } from "@airtone/shared";
import { RELEASE_CONTRIBUTOR_ROLES, SMALL, borderStyle } from "../constants";
import { isEntitySynced, normalizeContributorRole, roleLabelKey } from "../helpers";
import type { Tr } from "../types";
import { EntitySyncBadge } from "./EntityFields";

export function ContributorsPanel(props: {
  tr: Tr; disabled: boolean; contributors: ContributorDto[]; entities: EntityDetailDto[];
  releaseType: string; syncConfigured: boolean;
  onChange: (c: ContributorDto[]) => void; onSyncEntity: (id: number) => Promise<void>;
  heading: string; hint?: string;
}): ReactElement {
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
              const entity = c.entity_id != null ? props.entities.find(a => a.id === c.entity_id) ?? null : null;
              return (
                <div key={idx} className="flex items-start gap-2">
                  <select className={SMALL} style={borderStyle} value={role} disabled={disabled}
                    onChange={e => props.onChange(props.contributors.map((x, i) => (i === idx ? { ...x, role: e.target.value } : x)))}>
                    {!roleInList ? <option value="">{tr("builder.metadata.select_role")}</option> : null}
                    {roles.map(r => <option key={r} value={r}>{tr(`builder.roles.${roleLabelKey(r)}`)}</option>)}
                    {role && !roleInList ? <option value={role}>{role}</option> : null}
                  </select>
                  <div className="min-w-0 flex-1">
                    <select className={SMALL + " w-full"} style={borderStyle}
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
                      {props.entities.map(a => (
                        <option key={a.id} value={a.id}>
                          {a.name} — {isEntitySynced(a) ? tr("builder.lineup.entity_synced_option") : tr("builder.lineup.entity_not_synced_option")}
                        </option>
                      ))}
                    </select>
                    {entity ? (
                      <EntitySyncBadge tr={tr} entity={entity} disabled={disabled}
                        syncConfigured={props.syncConfigured} onSync={props.onSyncEntity} />
                    ) : null}
                  </div>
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
