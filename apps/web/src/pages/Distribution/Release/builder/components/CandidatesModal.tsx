import { useCallback, useEffect, useRef, useState, type ReactElement } from "react";
import { Loader2, Search, XCircle } from "lucide-react";
import type { WorkAssetDto, WorkAssetPageDto } from "@airtone/shared";
import { INPUT, borderStyle } from "../constants";
import type { Tr } from "../types";

export function CandidatesModal(props: {
  tr: Tr; existingCount: number;
  onClose: () => void;
  onLoad: (p: { page?: number; page_size?: number; keyword?: string; status?: string; has_content?: boolean }) => Promise<WorkAssetPageDto>;
  onAdd: (ids: number[]) => Promise<void>;
}): ReactElement {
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
