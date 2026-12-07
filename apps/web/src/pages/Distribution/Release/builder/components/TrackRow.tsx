import { useEffect, useMemo, useRef, useState, type ReactElement } from "react";
import { GripVertical, Loader2, Music, Pause, Play, Upload } from "lucide-react";
import type { GenreDto, LanguageDto, ReleaseDraftTrackDto } from "@airtone/shared";
import { WORKPLACE_AI_DECLARATION } from "@airtone/shared";
import { FREQUENT_LANGUAGE_CODES, borderStyle } from "../constants";
import { buildTrackPatch, fieldsFromTrack } from "../form";
import { genreLabel, languageLabel, roleLabelKey } from "../helpers";
import type { CreditIssue, TrackFields, Tr } from "../types";

export function TrackRow(props: {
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
}): ReactElement {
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
