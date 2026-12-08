import { useMemo, useState, type Dispatch, type ReactElement, type SetStateAction } from "react";
import { AlertCircle, ChevronDown } from "lucide-react";
import type {
  DspRuleDto, EntityDetailDto, GenreDto, LanguageDto, ReleaseAcrViewDto, ReleaseSyncStatusDto,
  TerritoryGroupDto, WorkplaceEntityType,
} from "@airtone/shared";
import {
  WORKPLACE_CONTENT_DECLARATION_VALUES, WORKPLACE_TERRITORY_MODE, WORKPLACE_YOUTUBE_CID_STRATEGY,
} from "@airtone/shared";
import { AcrPanel, hasAcrContent } from "../../../AcrPanel";
import { FREQUENT_LANGUAGE_CODES, INPUT, borderStyle } from "../constants";
import { cidStrategyKey, genreLabel, languageLabel, todayIso } from "../helpers";
import type { ReleaseForm, Tr } from "../types";
import { useAcrSync } from "../hooks/useAcrSync";
import { ContributorsPanel } from "./ContributorsPanel";
import { EntitySelect, EntitySyncBadge } from "./EntityFields";
import { EvidenceUpload } from "./EvidenceUpload";
import { StoresPanel } from "./StoresPanel";

export function MetadataStep(props: {
  form: ReleaseForm; setForm: Dispatch<SetStateAction<ReleaseForm | null>>; tr: Tr; lang: string; disabled: boolean;
  genres: GenreDto[]; languages: LanguageDto[]; territories: TerritoryGroupDto[]; dspRules: DspRuleDto[];
  artists: EntityDetailDto[]; labels: EntityDetailDto[]; publishers: EntityDetailDto[]; contributorEntities: EntityDetailDto[];
  entityMap: Map<number, EntityDetailDto>; syncConfigured: boolean;
  evidence: Record<string, unknown> | null;
  onLoadAcr: () => Promise<ReleaseAcrViewDto | null>;
  onLoadSync: () => Promise<ReleaseSyncStatusDto>;
  onNewEntity: (entityType: WorkplaceEntityType, name: string) => Promise<EntityDetailDto>;
  onUploadEvidence: (type: "license" | "proof_of_purchase", file: File) => Promise<void>;
  onSyncEntity: (id: number) => Promise<void>;
}): ReactElement {
  const { form, setForm, tr, disabled } = props;
  const topGenres = useMemo(() => props.genres.filter(g => g.depth === 0), [props.genres]);
  const [territoryOpen, setTerritoryOpen] = useState(false);
  const allCountryCodes = useMemo(
    () => props.territories.flatMap(g => g.countries.map(c => c.code)),
    [props.territories],
  );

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

  const [countryQuery, setCountryQuery] = useState("");
  const evidence = props.evidence ?? {};

  // ACR 告警详情来自独立接口（全量命中明细）。
  const acr = useAcrSync(props.onLoadAcr, props.onLoadSync);

  const langOptions = useMemo(() => {
    const freq: LanguageDto[] = [];
    const other: LanguageDto[] = [];
    for (const l of props.languages) {
      if (FREQUENT_LANGUAGE_CODES.includes(l.code.toLowerCase())) freq.push(l);
      else other.push(l);
    }
    return { freq, other };
  }, [props.languages]);

  return (
    <div className="space-y-6">
      {/* 主体 */}
      <section className="panel">
        <div className="border-b px-6 py-4" style={{ borderColor: "var(--border-primary)" }}>
          <span className="label-mono">{tr("builder.metadata.entities_heading")}</span>
        </div>
        <div className="grid grid-cols-1 gap-5 p-6 md:grid-cols-2">
          <div>
            <EntitySelect label={tr("builder.metadata.artist")} value={form.primary_artist_id} disabled={disabled}
              onChange={v => setForm(f => f && { ...f, primary_artist_id: v })} items={props.artists} tr={tr}
              onCreate={n => props.onNewEntity("artist", n)} />
            <EntitySyncBadge tr={tr} entity={props.entityMap.get(Number(form.primary_artist_id))} disabled={disabled}
              syncConfigured={props.syncConfigured} onSync={props.onSyncEntity} />
          </div>
          <div>
            <EntitySelect label={tr("builder.metadata.label")} value={form.label_id} disabled={disabled}
              onChange={v => setForm(f => f && { ...f, label_id: v })} items={props.labels} tr={tr}
              onCreate={n => props.onNewEntity("label", n)} />
            <EntitySyncBadge tr={tr} entity={props.entityMap.get(Number(form.label_id))} disabled={disabled}
              syncConfigured={props.syncConfigured} onSync={props.onSyncEntity} />
          </div>
          <div>
            <EntitySelect label={tr("builder.metadata.publisher_entity")} value={form.publisher_id} disabled={disabled}
              onChange={v => setForm(f => f && { ...f, publisher_id: v })} items={props.publishers} tr={tr}
              onCreate={n => props.onNewEntity("publisher", n)} />
            <EntitySyncBadge tr={tr} entity={props.entityMap.get(Number(form.publisher_id))} disabled={disabled}
              syncConfigured={props.syncConfigured} onSync={props.onSyncEntity} />
          </div>
          <label className="block">
            <span className="label-mono">{tr("builder.metadata.publisher_name")}</span>
            <input className={INPUT + " mt-1.5"} style={borderStyle} value={form.publisher} disabled={disabled}
              onChange={e => setForm(f => f && { ...f, publisher: e.target.value })} />
          </label>
        </div>
        {form.release_type === "COMPILATION" ? (
          <div className="mx-6 mb-6 rounded-md border px-4 py-3 text-xs" style={{ borderColor: "var(--border-primary)", backgroundColor: "var(--bg-tertiary)", color: "var(--fg-secondary)" }}>
            {tr("builder.metadata.compilation_hint")}
          </div>
        ) : null}
      </section>

      {/* 发行信息 */}
      <section className="panel">
        <div className="border-b px-6 py-4" style={{ borderColor: "var(--border-primary)" }}>
          <span className="label-mono">{tr("builder.metadata.release_heading")}</span>
        </div>
        <div className="grid grid-cols-1 gap-5 p-6 md:grid-cols-2">
          <label className="block">
            <span className="label-mono">{tr("builder.metadata.release_date")}</span>
            <input type="date" className={INPUT + " mt-1.5"} style={borderStyle} value={form.release_date} disabled={disabled}
              min={todayIso()} onChange={e => setForm(f => f && { ...f, release_date: e.target.value })} />
            <span className="mt-1 block text-xs" style={{ color: "var(--fg-muted)" }}>{tr("builder.metadata.release_date_hint")}</span>
          </label>
          <label className="block">
            <span className="label-mono">{tr("builder.metadata.original_date")}</span>
            <input type="date" className={INPUT + " mt-1.5"} style={borderStyle} value={form.original_date} disabled={disabled}
              onChange={e => setForm(f => f && { ...f, original_date: e.target.value })} />
          </label>
          <label className="block">
            <span className="label-mono">{tr("builder.metadata.language")}</span>
            <select className={INPUT + " mt-1.5"} style={borderStyle} value={form.language} disabled={disabled}
              onChange={e => setForm(f => f && { ...f, language: e.target.value })}>
              <option value="">—</option>
              <optgroup label={tr("builder.metadata.language_frequent")}>
                {langOptions.freq.map(l => <option key={l.code} value={l.code}>{languageLabel(l, props.lang)}</option>)}
              </optgroup>
              <optgroup label={tr("builder.metadata.language_all")}>
                {langOptions.other.map(l => <option key={l.code} value={l.code}>{languageLabel(l, props.lang)}</option>)}
              </optgroup>
            </select>
          </label>
          <label className="block">
            <span className="label-mono">{tr("builder.metadata.catalogue_number")}</span>
            <input className={INPUT + " mt-1.5"} style={borderStyle} value={form.catalogue_number} disabled={disabled}
              onChange={e => setForm(f => f && { ...f, catalogue_number: e.target.value })} />
          </label>
          <label className="block">
            <span className="label-mono">{tr("builder.metadata.genre")}</span>
            <select className={INPUT + " mt-1.5"} style={borderStyle} value={form.primary_genre} disabled={disabled}
              onChange={e => setForm(f => f && { ...f, primary_genre: e.target.value })}>
              <option value="">{tr("builder.metadata.genre_none")}</option>
              {topGenres.map(g => <option key={g.code} value={g.code}>{genreLabel(g, props.lang)}</option>)}
            </select>
          </label>
          <label className="block">
            <span className="label-mono">{tr("builder.metadata.subgenre")}</span>
            <select className={INPUT + " mt-1.5"} style={borderStyle} value={form.move_music_subgenre} disabled={disabled}
              onChange={e => setForm(f => f && { ...f, move_music_subgenre: e.target.value })}>
              <option value="">{tr("builder.metadata.subgenre_none")}</option>
              {subgenreGroups.map(grp => (
                <optgroup key={grp.label} label={grp.label}>
                  {grp.items.map(g => <option key={g.code} value={g.code}>{genreLabel(g, props.lang)}</option>)}
                </optgroup>
              ))}
            </select>
          </label>
          <label className="flex items-start gap-2 pt-6">
            <input type="checkbox" className="mt-1" checked={form.explicit} disabled={disabled} onChange={e => setForm(f => f && { ...f, explicit: e.target.checked })} />
            <span>
              <span className="text-sm" style={{ color: "var(--fg-secondary)" }}>{tr("builder.metadata.explicit")}</span>
              <span className="mt-0.5 block text-xs" style={{ color: "var(--fg-muted)" }}>{tr("builder.metadata.explicit_hint")}</span>
            </span>
          </label>
          <label className="flex items-start gap-2 pt-6 opacity-70">
            <input type="checkbox" className="mt-1" checked={form.dolby_atmos} disabled onChange={() => {}} />
            <span>
              <span className="flex items-center gap-2 text-sm" style={{ color: "var(--fg-secondary)" }}>
                {tr("builder.metadata.dolby_atmos")}
                <span className="rounded border px-1.5 py-0.5 font-mono text-[10px]" style={{ borderColor: "var(--border-primary)", color: "var(--fg-muted)" }}>{tr("builder.metadata.coming_soon")}</span>
              </span>
              <span className="mt-0.5 block text-xs" style={{ color: "var(--fg-muted)" }}>{tr("builder.metadata.dolby_atmos_disabled")}</span>
            </span>
          </label>
        </div>
      </section>

      {/* 版权与声明 */}
      <section className="panel">
        <div className="border-b px-6 py-4" style={{ borderColor: "var(--border-primary)" }}>
          <span className="label-mono">{tr("builder.metadata.rights_heading")}</span>
        </div>
        <div className="grid grid-cols-1 gap-5 p-6 md:grid-cols-2">
          <label className="block">
            <span className="label-mono">{tr("builder.metadata.publisher_year")}</span>
            <input className={INPUT + " mt-1.5"} style={borderStyle} value={form.publisher_year} disabled={disabled}
              onChange={e => setForm(f => f && { ...f, publisher_year: e.target.value })} placeholder="2026" />
          </label>
          <label className="block">
            <span className="label-mono">{tr("builder.metadata.copyright_holder")}</span>
            <input className={INPUT + " mt-1.5"} style={borderStyle} value={form.copyright_holder} disabled={disabled}
              onChange={e => setForm(f => f && { ...f, copyright_holder: e.target.value })} />
          </label>
          <label className="block">
            <span className="label-mono">{tr("builder.metadata.copyright_holder_year")}</span>
            <input className={INPUT + " mt-1.5"} style={borderStyle} value={form.copyright_holder_year} disabled={disabled}
              onChange={e => setForm(f => f && { ...f, copyright_holder_year: e.target.value })} placeholder="2026" />
          </label>
        </div>
      </section>

      {/* 贡献者（发行级） */}
      <ContributorsPanel
        tr={tr} disabled={disabled} contributors={form.contributors}
        entities={props.artists}
        releaseType={form.release_type}
        syncConfigured={props.syncConfigured}
        onSyncEntity={props.onSyncEntity}
        onChange={c => setForm(f => f && { ...f, contributors: c })}
        heading={tr("builder.metadata.contributors_heading")}
        hint={tr("builder.metadata.contributors_hint")}
      />

      {/* 区域 */}
      <section className="panel">
        <button type="button" className="flex w-full items-center justify-between border-b px-6 py-4 text-left"
          style={{ borderColor: "var(--border-primary)" }} onClick={() => setTerritoryOpen(o => !o)}>
          <span>
            <span className="label-mono">{tr("builder.metadata.territory_heading")}</span>
            <span className="mt-1 block text-xs" style={{ color: "var(--fg-muted)" }}>
              {tr(`builder.metadata.territory_${form.territory || "worldwide"}`)}
            </span>
          </span>
          <ChevronDown size={16} style={{ color: "var(--fg-muted)", transform: territoryOpen ? "rotate(180deg)" : "none" }} />
        </button>
        {territoryOpen ? (
          <div className="space-y-4 p-6">
            <label className="block max-w-xs">
              <span className="label-mono">{tr("builder.metadata.territory_mode")}</span>
              <select className={INPUT + " mt-1.5"} style={borderStyle} value={form.territory} disabled={disabled}
                onChange={e => setForm(f => f && { ...f, territory: e.target.value })}>
                {WORKPLACE_TERRITORY_MODE.map(m => <option key={m} value={m}>{tr(`builder.metadata.territory_${m}`)}</option>)}
              </select>
            </label>
            {form.territory !== "worldwide" ? (
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <input className={INPUT + " max-w-xs"} style={borderStyle} value={countryQuery} disabled={disabled}
                    onChange={e => setCountryQuery(e.target.value)} placeholder={tr("builder.metadata.country_search")} />
                  <button type="button" className="text-xs underline underline-offset-2" style={{ color: "var(--accent)" }}
                    disabled={disabled}
                    onClick={() => setForm(f => f && ({ ...f, countries: f.territory === "select" ? allCountryCodes : [] }))}>
                    {form.territory === "select" ? tr("builder.metadata.select_all") : tr("builder.metadata.clear_all")}
                  </button>
                </div>
                <div className="mt-3 max-h-72 space-y-3 overflow-y-auto rounded-md border p-3" style={{ borderColor: "var(--border-primary)" }}>
                {props.territories.map(grp => {
                  const q = countryQuery.trim().toLowerCase();
                  const items = q ? grp.countries.filter(c => c.name.toLowerCase().includes(q) || c.code.toLowerCase().includes(q)) : grp.countries;
                  if (items.length === 0) return null;
                  return (
                    <div key={grp.continent}>
                      <div className="label-mono">{grp.continent}</div>
                      <div className="mt-1 grid grid-cols-2 gap-1 sm:grid-cols-3">
                        {items.map(c => {
                          const checked = form.countries.includes(c.code);
                          return (
                            <label key={c.code} className="flex items-center gap-2 text-xs" style={{ color: "var(--fg-secondary)" }}>
                              <input type="checkbox" checked={checked} disabled={disabled} onChange={e => {
                                setForm(f => {
                                  if (!f) return f;
                                  const next = e.target.checked ? [...f.countries, c.code] : f.countries.filter(x => x !== c.code);
                                  return { ...f, countries: next };
                                });
                              }} />
                              <span className="truncate">{c.name} · {c.code}</span>
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
              <p className="mt-2 text-xs" style={{ color: "var(--fg-muted)" }}>
                {tr("builder.metadata.countries_selected", { n: form.countries.length })}
              </p>
            </div>
          ) : null}
          </div>
        ) : null}
      </section>

      {/* YouTube CID 声明（对齐上游 DISTRIBUTION 区块） */}
      <section className="panel">
        <div className="border-b px-6 py-4" style={{ borderColor: "var(--border-primary)" }}>
          <span className="label-mono">{tr("builder.metadata.cid_heading")}</span>
        </div>
        <div className="space-y-4 p-6">
          <label className="flex items-start gap-3">
            <input type="checkbox" className="mt-1" checked={form.youtube_declaration} disabled={disabled}
              onChange={e => setForm(f => f && { ...f, youtube_declaration: e.target.checked })} />
            <span>
              <span className="text-sm" style={{ color: "var(--fg-secondary)" }}>{tr("builder.metadata.youtube_declaration")}</span>
              <span className="mt-0.5 block text-xs" style={{ color: "var(--fg-muted)" }}>{tr("builder.metadata.youtube_declaration_hint")}</span>
            </span>
          </label>
          <label className="block max-w-md">
            <span className="label-mono">{tr("builder.metadata.cid_strategy")}</span>
            <select className={INPUT + " mt-1.5"} style={borderStyle} value={form.youtube_cid_strategy} disabled={disabled || !form.youtube_declaration}
              onChange={e => setForm(f => f && { ...f, youtube_cid_strategy: e.target.value })}>
              {WORKPLACE_YOUTUBE_CID_STRATEGY.map(s => {
                const k = cidStrategyKey(s);
                return <option key={s} value={s}>{k ? tr(`builder.metadata.${k}`) : s}</option>;
              })}
            </select>
            {cidStrategyKey(form.youtube_cid_strategy) ? (
              <span className="mt-1 block text-xs" style={{ color: "var(--fg-muted)" }}>
                {tr(`builder.metadata.${cidStrategyKey(form.youtube_cid_strategy)}_desc`)}
              </span>
            ) : null}
          </label>
        </div>
      </section>

      {/* 内容版权声明 */}
      <section className="panel">
        <div className="flex items-center justify-between border-b px-6 py-4" style={{ borderColor: "var(--border-primary)" }}>
          <span className="label-mono">{tr("builder.metadata.declaration_heading")}</span>
          <span className="rounded border px-2 py-0.5 font-mono text-[10px]" style={{ borderColor: "var(--accent)", color: "var(--accent)" }}>
            {tr("builder.metadata.declaration_required")}
          </span>
        </div>
        <div className="space-y-3 p-6">
          <p className="text-xs" style={{ color: "var(--fg-muted)" }}>{tr("builder.metadata.declaration_hint")}</p>
          <select className={INPUT + " max-w-xl"} style={borderStyle}
            value={form.content_declaration != null ? String(form.content_declaration) : ""}
            disabled={disabled}
            onChange={e => setForm(f => f && { ...f, content_declaration: e.target.value ? Number(e.target.value) : null })}>
            <option value="">{tr("builder.metadata.declaration_placeholder")}</option>
            {WORKPLACE_CONTENT_DECLARATION_VALUES.map(v => (
              <option key={v} value={v}>{tr(`builder.metadata.declaration_${v}`)}</option>
            ))}
          </select>

          {form.content_declaration === 4 || form.content_declaration === 5 ? (
            <div className="mt-3 rounded-md border p-4" style={{ borderColor: "var(--border-primary)", backgroundColor: "var(--bg-tertiary)" }}>
              <span className="label-mono">
                {form.content_declaration === 4 ? tr("builder.metadata.evidence_license") : tr("builder.metadata.evidence_proof")}
              </span>
              <p className="mt-1 text-xs" style={{ color: "var(--fg-muted)" }}>
                {form.content_declaration === 4 ? tr("builder.metadata.evidence_license_hint") : tr("builder.metadata.evidence_proof_hint")}
              </p>
              <EvidenceUpload
                tr={tr} disabled={disabled}
                type={form.content_declaration === 4 ? "license" : "proof_of_purchase"}
                uploaded={!!(evidence[form.content_declaration === 4 ? "license" : "proof_of_purchase"])}
                onUpload={props.onUploadEvidence}
              />
            </div>
          ) : null}

          {acr.view && hasAcrContent(acr.view) ? (
            <AcrPanel
              acr={acr.view} tr={tr}
              declarationFallback={form.content_declaration}
              reason={acr.reason}
            />
          ) : (
            <div className="mt-3 flex items-start gap-3 rounded-md border px-4 py-3" style={{ borderColor: "rgba(245,158,11,0.4)", backgroundColor: "rgba(245,158,11,0.06)" }}>
              <AlertCircle size={15} className="mt-0.5 shrink-0" style={{ color: "#f59e0b" }} />
              <span className="text-xs leading-relaxed" style={{ color: "var(--fg-secondary)" }}>{tr("builder.metadata.acr_guidance")}</span>
            </div>
          )}
        </div>
      </section>

      {/* 上架门店 */}
      <StoresPanel
        tr={tr} disabled={disabled} rules={props.dspRules}
        youtubeDeclaration={form.youtube_declaration}
        selected={form.move_music_stores}
        onChange={ids => setForm(f => f && { ...f, move_music_stores: ids })}
      />
    </div>
  );
}
