import React, { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  AlertCircle, Globe, Loader2, Lock, Pencil, Plus, RefreshCw, Search, Trash2, Upload, Users, X,
} from "lucide-react";
import type { EntityDetailDto, WorkplaceEntityType } from "@airtone/shared";
import { useDistribution, useDistributionErrorMessage } from "@/contexts/DistributionContext";
import { useToast } from "@/components/ui/toast";

type Tr = (k: string, o?: any) => string;

const TYPES: WorkplaceEntityType[] = ["artist", "label", "publisher", "contributor"];
const LIST_LIMIT = 200;
const AVATAR_ACCEPT = ["image/png", "image/jpeg", "image/webp"];
const AVATAR_MAX_BYTES = 5 * 1024 * 1024;

/** 上游「我的实体」DSP PROFILES 平台清单，key 与实体 `notes.dsp` 的大写键一一对应。 */
const DSP_PLATFORMS = [
  { key: "SPOTIFY", idPlaceholder: "spotify artist/label id", urlPlaceholder: "https://open.spotify.com/..." },
  { key: "APPLE_MUSIC", idPlaceholder: "apple music artist/label id", urlPlaceholder: "https://music.apple.com/..." },
  { key: "YOUTUBE_MUSIC", idPlaceholder: "youtube music artist/label id", urlPlaceholder: "https://music.youtube.com/..." },
  { key: "AMAZON_MUSIC", idPlaceholder: "amazon music artist/label id", urlPlaceholder: "https://music.amazon.com/..." },
  { key: "DEEZER", idPlaceholder: "deezer artist/label id", urlPlaceholder: "https://www.deezer.com/..." },
] as const;

type DspKey = (typeof DSP_PLATFORMS)[number]["key"];
type DspEntry = { id: string; url: string };
type DspState = Record<DspKey, DspEntry>;

function emptyDsp(): DspState {
  return {
    SPOTIFY: { id: "", url: "" },
    APPLE_MUSIC: { id: "", url: "" },
    YOUTUBE_MUSIC: { id: "", url: "" },
    AMAZON_MUSIC: { id: "", url: "" },
    DEEZER: { id: "", url: "" },
  };
}

function toText(value: unknown): string {
  if (typeof value === "string") return value;
  if (value === null || value === undefined) return "";
  return String(value);
}

/** 从实体 `notes.dsp` 回填 DSP 表单。 */
function dspFromNotes(notes: Record<string, unknown> | null | undefined): DspState {
  const out = emptyDsp();
  const dsp = notes ? notes.dsp : null;
  if (!dsp || typeof dsp !== "object" || Array.isArray(dsp)) return out;
  for (const p of DSP_PLATFORMS) {
    const entry = (dsp as Record<string, unknown>)[p.key];
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) continue;
    const e = entry as Record<string, unknown>;
    out[p.key] = { id: toText(e.id), url: toText(e.url) };
  }
  return out;
}

/** 把 DSP 表单合并进 notes：仅非空平台写入，全部为空则移除 `notes.dsp`（对齐上游）。 */
function mergeDspIntoNotes(notes: Record<string, unknown> | null, dsp: DspState): Record<string, unknown> | null {
  const next: Record<string, unknown> = notes ? { ...notes } : {};
  const out: Record<string, { id: string | null; url: string | null }> = {};
  for (const p of DSP_PLATFORMS) {
    const id = dsp[p.key].id.trim();
    const url = dsp[p.key].url.trim();
    if (id || url) out[p.key] = { id: id || null, url: url || null };
  }
  if (Object.keys(out).length > 0) next.dsp = out;
  else delete next.dsp;
  return Object.keys(next).length > 0 ? next : null;
}

interface FormState { name: string; country: string; notes: Record<string, unknown> | null; dsp: DspState }
type ModalMode = "create" | "edit" | "view";

export function EntitiesPage(): React.ReactElement {
  const { api, account } = useDistribution();
  const errText = useDistributionErrorMessage();
  const toast = useToast();
  const { t } = useTranslation(["distribution", "common"]);
  const tr = t as unknown as Tr;

  const [type, setType] = useState<WorkplaceEntityType>("artist");
  const [qInput, setQInput] = useState("");
  const [q, setQ] = useState("");
  const [items, setItems] = useState<EntityDetailDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);

  const [modal, setModal] = useState<{ mode: ModalMode; entity: EntityDetailDto | null; type: WorkplaceEntityType } | null>(null);
  const [form, setForm] = useState<FormState>({ name: "", country: "", notes: null, dsp: emptyDsp() });
  const [busy, setBusy] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [pendingDelete, setPendingDelete] = useState<{ entity: EntityDetailDto | null; busy: boolean }>({ entity: null, busy: false });

  useEffect(() => {
    const id = setTimeout(() => setQ(qInput.trim()), 300);
    return () => clearTimeout(id);
  }, [qInput]);

  const load = useCallback(async (): Promise<void> => {
    setLoading(true);
    setErr(null);
    try {
      const res = await api.entities({ entity_type: type, q: q || undefined, limit: LIST_LIMIT });
      setItems(res.items);
    } catch (e) {
      setErr(errText(e));
    } finally {
      setLoading(false);
    }
  }, [api, type, q, errText]);

  useEffect(() => { void load(); }, [load]);

  const openCreate = (): void => {
    setForm({ name: "", country: "", notes: null, dsp: emptyDsp() });
    setAvatarFile(null);
    setModal({ mode: "create", entity: null, type });
  };

  const openEdit = (entity: EntityDetailDto): void => {
    // notes 中除 dsp 外的键原样保留，保存时回写，不做展示。
    setForm({
      name: entity.name,
      country: entity.country ?? "",
      notes: entity.notes ?? null,
      dsp: dspFromNotes(entity.notes),
    });
    setAvatarFile(null);
    setModal({ mode: "edit", entity, type: entity.entity_type as WorkplaceEntityType });
  };

  const openView = (entity: EntityDetailDto): void => {
    setModal({ mode: "view", entity, type: entity.entity_type as WorkplaceEntityType });
  };

  const isSynced = (entity: EntityDetailDto | null | undefined): boolean =>
    Boolean(entity?.move_music?.external_id)
    || entity?.move_music?.sync_status === "synced"
    || entity?.move_music?.sync_status === "mapped";

  const save = async (): Promise<void> => {
    if (!modal || modal.mode === "view") return;
    if (!form.name.trim()) return;
    const isLabelCreate = modal.mode === "create" && modal.type === "label";
    if (isLabelCreate && !avatarFile) {
      toast.error({ title: tr("entities.form.avatar_required") });
      return;
    }
    const notes = mergeDspIntoNotes(form.notes, form.dsp);
    setBusy(true);
    try {
      if (modal.mode === "create") {
        const created = await api.createEntity({
          name: form.name.trim(),
          entity_type: modal.type,
          country: form.country.trim() || null,
          notes,
        });
        if (isLabelCreate && avatarFile) {
          // 厂牌：先创建，再上传 Logo；后端上传成功后会立即自动同步至 MMD
          try {
            const withAvatar = await api.uploadEntityAvatar(created.id, avatarFile);
            toast.success({
              title: isSynced(withAvatar) ? tr("entities.created_synced") : tr("entities.avatar_sync_pending"),
            });
          } catch (e) {
            toast.error({ title: errText(e), description: tr("entities.created_sync_pending") });
            setAvatarFile(null);
            setModal({ mode: "edit", entity: created, type: modal.type });
            await load();
            return;
          }
        } else {
          toast.success({
            title: isSynced(created) ? tr("entities.created_synced") : tr("entities.created_sync_pending"),
          });
        }
        setAvatarFile(null);
      } else if (modal.entity) {
        await api.updateEntity(modal.entity.id, {
          name: form.name.trim(),
          country: form.country.trim() || null,
          notes,
        });
        toast.success({ title: tr("entities.updated") });
      }
      setModal(null);
      await load();
    } catch (e) {
      toast.error({ title: errText(e) });
    } finally {
      setBusy(false);
    }
  };

  const setDsp = (key: DspKey, patch: Partial<DspEntry>): void => {
    setForm((f) => ({ ...f, dsp: { ...f.dsp, [key]: { ...f.dsp[key], ...patch } } }));
  };

  const onSync = async (): Promise<void> => {
    if (!modal?.entity) return;
    setSyncing(true);
    try {
      const updated = await api.syncEntity(modal.entity.id);
      setModal((m) => (m ? { ...m, entity: updated } : m));
      toast.success({ title: tr("entities.form.dist_synced") });
      await load();
    } catch (e) {
      toast.error({ title: errText(e) });
    } finally {
      setSyncing(false);
    }
  };

  const onAvatarSelected = async (file: File | undefined): Promise<void> => {
    if (!file || !modal?.entity) return;
    if (!AVATAR_ACCEPT.includes(file.type) || file.size > AVATAR_MAX_BYTES) {
      toast.error({ title: tr("entities.form.avatar_invalid") });
      return;
    }
    setBusy(true);
    try {
      const updated = await api.uploadEntityAvatar(modal.entity.id, file);
      setModal((m) => (m ? { ...m, entity: updated } : m));
      toast.success({
        title: isSynced(updated) ? tr("entities.avatar_synced") : tr("entities.avatar_sync_pending"),
      });
      await load();
    } catch (e) {
      toast.error({ title: errText(e) });
    } finally {
      setBusy(false);
    }
  };

  const confirmDelete = async (): Promise<void> => {
    const target = pendingDelete.entity;
    if (!target) return;
    setPendingDelete((d) => ({ ...d, busy: true }));
    try {
      await api.deleteEntity(target.id);
      toast.success({ title: tr("entities.deleted") });
      setPendingDelete({ entity: null, busy: false });
      await load();
    } catch (e) {
      toast.error({ title: errText(e) });
      setPendingDelete((d) => ({ ...d, busy: false }));
    }
  };

  return (
    <div className="mx-auto max-w-5xl px-6 py-8 space-y-6">
      <section className="panel relative overflow-hidden p-8">
        <div className="pointer-events-none absolute inset-0" style={{ background: "radial-gradient(600px 280px at 90% -20%, var(--accent-weak), transparent 60%)" }} />
        <div className="relative flex flex-wrap items-end justify-between gap-4">
          <div>
            <span className="chip chip-accent">{tr("entities.title_en")}</span>
            <h1 className="mt-3 text-3xl font-light tracking-tight" style={{ color: "var(--fg-primary)" }}>{tr("entities.title_zh")}</h1>
            <p className="mt-2 max-w-2xl text-sm leading-relaxed" style={{ color: "var(--fg-secondary)" }}>{tr("entities.subtitle")}</p>
          </div>
          <div className="flex gap-2">
            <button className="btn-ghost" disabled={loading} onClick={() => void load()}>
              {loading ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />} {tr("entities.refresh")}
            </button>
            <button className="btn-primary" disabled={!account} onClick={openCreate}>
              <Plus size={14} /> {tr("entities.new")}
            </button>
          </div>
        </div>
      </section>

      <section className="panel">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b px-6 py-4" style={{ borderColor: "var(--border-primary)" }}>
          <div className="flex flex-wrap gap-1.5">
            {TYPES.map((tp) => (
              <button
                key={tp}
                className={`chip ${type === tp ? "chip-accent" : ""}`}
                onClick={() => setType(tp)}
              >
                {tr(`entities.type.${tp}`)}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-2 rounded-md border px-3 py-1.5" style={{ borderColor: "var(--border-primary)", backgroundColor: "var(--bg-secondary)" }}>
            <Search size={14} style={{ color: "var(--fg-muted)" }} />
            <input
              value={qInput}
              onChange={(e) => setQInput(e.target.value)}
              placeholder={tr("entities.search_placeholder")}
              className="w-48 bg-transparent text-sm outline-none"
              style={{ color: "var(--fg-primary)" }}
            />
          </div>
        </div>

        {err ? (
          <div className="m-6 flex items-start gap-3 rounded-md border px-4 py-3" style={{ borderColor: "rgba(239,68,68,0.45)", backgroundColor: "rgba(239,68,68,0.07)" }}>
            <AlertCircle size={15} style={{ color: "#ef4444" }} className="mt-0.5 shrink-0" />
            <div className="text-sm" style={{ color: "var(--fg-secondary)" }}>{err}</div>
          </div>
        ) : loading ? (
          <div className="flex items-center gap-2 p-8 text-sm" style={{ color: "var(--fg-muted)" }}>
            <Loader2 size={16} className="animate-spin" /> {tr("common:status.loading")}
          </div>
        ) : items.length === 0 ? (
          <div className="p-8 text-center text-sm" style={{ color: "var(--fg-muted)" }}>{tr("entities.empty")}</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b" style={{ borderColor: "var(--border-primary)" }}>
                  <Th>{tr("entities.col.name")}</Th>
                  <Th>{tr("entities.col.country")}</Th>
                  <Th>{tr("entities.col.scope")}</Th>
                  <Th>{tr("entities.col.canonical")}</Th>
                  <Th>{tr("entities.col.sync")}</Th>
                  <Th right>{tr("entities.col.actions")}</Th>
                </tr>
              </thead>
              <tbody>
                {items.map((entity) => (
                  <tr key={entity.id} className="border-b last:border-0" style={{ borderColor: "var(--border-primary)" }}>
                    <Td>
                      <div className="flex items-center gap-3">
                        <Avatar item={entity} />
                        <div className="min-w-0">
                          <div className="truncate" style={{ color: "var(--fg-primary)" }}>{entity.name}</div>
                          <div className="font-mono text-[10px] uppercase tracking-widest" style={{ color: "var(--fg-muted)" }}>{tr(`entities.type.${entity.entity_type}` as string)}</div>
                        </div>
                      </div>
                    </Td>
                    <Td mono>{entity.country || "—"}</Td>
                    <Td>
                      <span className="chip" style={entity.is_global ? undefined : { borderColor: "var(--border-accent)", color: "var(--accent)" }}>
                        {entity.is_global ? <Globe size={11} /> : <Lock size={11} />}
                        {entity.is_global ? tr("entities.global") : tr("entities.private")}
                      </span>
                    </Td>
                    <Td>{entity.canonical_name || (entity.canonical_id != null ? `#${entity.canonical_id}` : "—")}</Td>
                    <Td>{entity.move_music ? syncLabel(entity.move_music.sync_status, tr) : tr("entities.sync.none")}</Td>
                    <Td right>
                      <div className="flex justify-end gap-2">
                        {entity.is_global ? (
                          <button className="btn-ghost" onClick={() => openView(entity)}>{tr("entities.view")}</button>
                        ) : (
                          <>
                            <button className="btn-ghost" onClick={() => openEdit(entity)} title={tr("entities.edit")}><Pencil size={13} /></button>
                            <button className="btn-ghost" onClick={() => setPendingDelete({ entity, busy: false })} title={tr("entities.delete.action")}><Trash2 size={13} /></button>
                          </>
                        )}
                      </div>
                    </Td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {modal ? (
        <Overlay onClose={() => (busy ? undefined : setModal(null))}>
          <div className="panel w-full max-w-2xl p-6" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-start justify-between gap-4">
              <div>
                <div className="label-mono" style={{ color: "var(--fg-muted)" }}>
                  {modal.mode === "create" ? tr("entities.form.create_title") : modal.mode === "edit" ? tr("entities.form.edit_title") : tr("entities.form.view_title")}
                </div>
                <div className="mt-1 text-lg" style={{ color: "var(--fg-primary)" }}>{tr(`entities.type.${modal.type}` as string)}</div>
              </div>
              <button className="btn-ghost" disabled={busy} onClick={() => setModal(null)}><X size={14} /></button>
            </div>

            {modal.mode === "view" ? (
              <div className="mt-4 space-y-3 text-sm">
                <div className="flex items-center gap-3">
                  {modal.entity ? <Avatar item={modal.entity} size={48} /> : null}
                  <div style={{ color: "var(--fg-primary)" }}>{modal.entity?.name}</div>
                </div>
                <ReadonlyRow label={tr("entities.form.country")} value={modal.entity?.country || "—"} />
                <ReadonlyRow label={tr("entities.col.canonical")} value={modal.entity?.canonical_name || (modal.entity?.canonical_id != null ? `#${modal.entity.canonical_id}` : "—")} />
                <ReadonlyRow label={tr("entities.col.sync")} value={modal.entity?.move_music ? syncLabel(modal.entity.move_music.sync_status, tr) : tr("entities.sync.none")} />
                <ExternalProfiles entity={modal.entity} tr={tr} />
                <p className="text-xs" style={{ color: "var(--fg-muted)" }}>{tr("entities.readonly_hint")}</p>
              </div>
            ) : (
              <div className="mt-4 space-y-4">
                <Field label={tr("entities.form.name")}>
                  <input
                    value={form.name}
                    onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                    placeholder={tr("entities.form.name_placeholder")}
                    className="w-full rounded-md border px-3 py-2 text-sm outline-none"
                    style={{ borderColor: "var(--border-primary)", backgroundColor: "var(--bg-tertiary)", color: "var(--fg-primary)" }}
                  />
                </Field>
                <Field label={tr("entities.form.country")}>
                  <input
                    value={form.country}
                    onChange={(e) => setForm((f) => ({ ...f, country: e.target.value }))}
                    placeholder={tr("entities.form.country_placeholder")}
                    className="w-full rounded-md border px-3 py-2 text-sm outline-none"
                    style={{ borderColor: "var(--border-primary)", backgroundColor: "var(--bg-tertiary)", color: "var(--fg-primary)" }}
                  />
                </Field>

                {modal.mode === "create" && modal.type === "label" ? (
                  <Field label={tr("entities.form.avatar_required")}>
                    <div className="flex flex-wrap items-center gap-3">
                      <label className="btn-ghost cursor-pointer">
                        {busy ? <Loader2 size={13} className="animate-spin" /> : <Upload size={13} />} {tr("entities.form.avatar_upload")}
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp"
                          className="hidden"
                          disabled={busy}
                          onChange={(e) => { setAvatarFile(e.target.files?.[0] ?? null); e.target.value = ""; }}
                        />
                      </label>
                      <span className="min-w-0 truncate text-xs" style={{ color: "var(--fg-muted)" }}>
                        {avatarFile
                          ? tr("entities.form.avatar_selected", { name: avatarFile.name })
                          : tr("entities.form.avatar_required_hint")}
                      </span>
                    </div>
                  </Field>
                ) : null}

                {modal.mode === "edit" && modal.entity ? (
                  <Field label={tr("entities.form.avatar")}>
                    <div className="flex items-center gap-3">
                      <Avatar item={modal.entity} size={48} />
                      <label className="btn-ghost cursor-pointer">
                        {busy ? <Loader2 size={13} className="animate-spin" /> : <Upload size={13} />} {tr("entities.form.avatar_upload")}
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp"
                          className="hidden"
                          disabled={busy}
                          onChange={(e) => { void onAvatarSelected(e.target.files?.[0]); e.target.value = ""; }}
                        />
                      </label>
                    </div>
                    <div className="mt-1 text-xs" style={{ color: "var(--fg-muted)" }}>{tr("entities.form.avatar_hint")}</div>
                  </Field>
                ) : null}

                <Field label={tr("entities.form.dsp_profiles")}>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    {DSP_PLATFORMS.map((p) => (
                      <div key={p.key} className="rounded-md border p-3" style={{ borderColor: "var(--border-primary)", backgroundColor: "var(--bg-tertiary)" }}>
                        <div className="font-mono text-[10px] uppercase tracking-widest" style={{ color: "var(--accent)" }}>{p.key}</div>
                        <div className="mt-2 space-y-2">
                          <input
                            value={form.dsp[p.key].id}
                            onChange={(e) => setDsp(p.key, { id: e.target.value })}
                            placeholder={p.idPlaceholder}
                            className="w-full rounded-md border px-3 py-1.5 text-xs outline-none"
                            style={{ borderColor: "var(--border-primary)", backgroundColor: "var(--bg-secondary)", color: "var(--fg-primary)" }}
                          />
                          <input
                            value={form.dsp[p.key].url}
                            onChange={(e) => setDsp(p.key, { url: e.target.value })}
                            placeholder={p.urlPlaceholder}
                            className="w-full rounded-md border px-3 py-1.5 text-xs outline-none"
                            style={{ borderColor: "var(--border-primary)", backgroundColor: "var(--bg-secondary)", color: "var(--fg-primary)" }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </Field>

                {modal.mode === "edit" && modal.entity ? (
                  <Field label={tr("entities.form.dist_title")}>
                    <div className="rounded-md border p-3" style={{ borderColor: "var(--border-primary)", backgroundColor: "var(--bg-tertiary)" }}>
                      <div className="flex items-start justify-between gap-3">
                        <div className="text-xs" style={{ color: "var(--fg-muted)" }}>{tr("entities.form.dist_desc")}</div>
                        <button className="btn-ghost shrink-0" disabled={syncing || busy} onClick={() => void onSync()}>
                          {syncing ? <Loader2 size={13} className="animate-spin" /> : <RefreshCw size={13} />} {syncing ? tr("entities.form.dist_syncing") : tr("entities.form.dist_sync")}
                        </button>
                      </div>
                      <div className="mt-3 space-y-1 text-xs">
                        <div className="flex items-center justify-between gap-3">
                          <span className="font-mono uppercase tracking-widest" style={{ color: "var(--fg-muted)" }}>{tr("entities.form.dist_id")}</span>
                          <span className="font-mono" style={{ color: "var(--fg-secondary)" }}>{modal.entity.move_music?.external_id || "—"}</span>
                        </div>
                        <div className="flex items-center justify-between gap-3">
                          <span className="font-mono uppercase tracking-widest" style={{ color: "var(--fg-muted)" }}>{tr("entities.col.sync")}</span>
                          <span style={{ color: "var(--fg-secondary)" }}>{modal.entity.move_music ? syncLabel(modal.entity.move_music.sync_status, tr) : tr("entities.sync.none")}</span>
                        </div>
                      </div>
                    </div>
                  </Field>
                ) : null}

                {modal.mode === "edit" ? <ExternalProfiles entity={modal.entity} tr={tr} /> : null}

                <div className="flex justify-end gap-2 pt-1">
                  <button className="btn-ghost" disabled={busy} onClick={() => setModal(null)}>{tr("entities.form.cancel")}</button>
                  <button className="btn-primary" disabled={busy || !form.name.trim() || (modal.mode === "create" && modal.type === "label" && !avatarFile)} onClick={() => void save()}>
                    {busy ? <Loader2 size={14} className="animate-spin" /> : null} {tr("entities.form.save")}
                  </button>
                </div>
              </div>
            )}
          </div>
        </Overlay>
      ) : null}

      {pendingDelete.entity ? (
        <Overlay onClose={() => (pendingDelete.busy ? undefined : setPendingDelete({ entity: null, busy: false }))}>
          <div className="panel w-full max-w-sm p-6" onClick={(e) => e.stopPropagation()}>
            <div className="text-lg" style={{ color: "var(--fg-primary)" }}>{tr("entities.delete.title")}</div>
            <p className="mt-2 text-sm" style={{ color: "var(--fg-secondary)" }}>{tr("entities.delete.confirm", { name: pendingDelete.entity.name })}</p>
            <div className="mt-5 flex justify-end gap-2">
              <button className="btn-ghost" disabled={pendingDelete.busy} onClick={() => setPendingDelete({ entity: null, busy: false })}>{tr("entities.form.cancel")}</button>
              <button
                className="btn-primary"
                disabled={pendingDelete.busy}
                style={{ backgroundColor: "rgba(239,68,68,0.9)", borderColor: "rgba(239,68,68,0.9)" }}
                onClick={() => void confirmDelete()}
              >
                {pendingDelete.busy ? <Loader2 size={14} className="animate-spin" /> : <Trash2 size={14} />} {tr("entities.delete.confirm_btn")}
              </button>
            </div>
          </div>
        </Overlay>
      ) : null}
    </div>
  );
}

function syncLabel(status: string | null, tr: Tr): string {
  if (status === "synced" || status === "mapped") return tr("entities.sync.synced");
  if (status === "pending") return tr("entities.sync.pending");
  if (status === "failed") return tr("entities.sync.failed");
  return tr("entities.sync.none");
}

function Avatar({ item, size = 32 }: { item: EntityDetailDto; size?: number }): React.ReactElement {
  const [failed, setFailed] = useState(false);
  if (item.avatar_url && !failed) {
    return (
      <img
        src={item.avatar_url}
        alt=""
        onError={() => setFailed(true)}
        className="shrink-0 rounded-full border object-cover"
        style={{ borderColor: "var(--border-primary)", width: size, height: size }}
      />
    );
  }
  return (
    <div
      className="flex shrink-0 items-center justify-center rounded-full border"
      style={{ borderColor: "var(--border-primary)", backgroundColor: "var(--bg-tertiary)", color: "var(--fg-muted)", width: size, height: size }}
    >
      <Users size={Math.round(size * 0.5)} />
    </div>
  );
}

function ExternalProfiles({ entity, tr }: { entity: EntityDetailDto | null; tr: Tr }): React.ReactElement | null {
  if (!entity || entity.external_profiles.length === 0) return null;
  return (
    <div>
      <div className="label-mono" style={{ color: "var(--fg-muted)" }}>{tr("entities.form.platforms")}</div>
      <ul className="mt-2 space-y-1">
        {entity.external_profiles.map((p) => (
          <li key={`${p.platform}-${p.external_id ?? ""}`} className="flex items-center justify-between gap-3 text-xs" style={{ color: "var(--fg-secondary)" }}>
            <span className="font-mono uppercase">{p.platform}</span>
            <span className="truncate font-mono" style={{ color: "var(--fg-muted)" }}>{p.external_id || p.url || "—"}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Overlay({ children, onClose }: { children: React.ReactNode; onClose: () => void }): React.ReactElement {
  return (
    <div className="fixed inset-0 z-[90] flex items-center justify-center bg-black/60 p-4" onClick={onClose}>
      {children}
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }): React.ReactElement {
  return (
    <div>
      <div className="label-mono mb-1.5" style={{ color: "var(--fg-muted)" }}>{label}</div>
      {children}
    </div>
  );
}

function ReadonlyRow({ label, value }: { label: string; value: string }): React.ReactElement {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="label-mono" style={{ color: "var(--fg-muted)" }}>{label}</span>
      <span style={{ color: "var(--fg-secondary)" }}>{value}</span>
    </div>
  );
}

function Th({ children, right }: { children: React.ReactNode; right?: boolean }): React.ReactElement {
  return <th className={`px-6 py-3 font-mono text-[10px] uppercase tracking-widest ${right ? "text-right" : "text-left"}`} style={{ color: "var(--fg-muted)" }}>{children}</th>;
}

function Td({ children, right, mono }: { children: React.ReactNode; right?: boolean; mono?: boolean }): React.ReactElement {
  return (
    <td className={`px-6 py-3 ${right ? "text-right" : ""} ${mono ? "font-mono" : ""}`} style={{ color: "var(--fg-secondary)" }}>
      {children}
    </td>
  );
}
