import { useState, type ReactElement } from "react";
import { CheckCircle2, Loader2, Plus } from "lucide-react";
import type { EntityDetailDto, EntitySummaryDto } from "@airtone/shared";
import { INPUT, borderStyle } from "../constants";
import { isEntitySynced } from "../helpers";
import type { Tr } from "../types";

export function EntitySyncBadge(props: {
  tr: Tr; entity: EntityDetailDto | null | undefined; disabled: boolean; syncConfigured: boolean;
  onSync: (id: number) => Promise<void>;
}): ReactElement | null {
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

export function EntitySelect(props: {
  label: string; value: string; onChange: (v: string) => void; items: EntitySummaryDto[]; tr: Tr; disabled: boolean;
  onCreate: (name: string) => Promise<EntitySummaryDto>;
}): ReactElement {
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
