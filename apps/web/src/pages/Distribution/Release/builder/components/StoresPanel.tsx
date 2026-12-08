import { useCallback, useEffect, useMemo, useState, type ReactElement, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import type { DspRuleDto } from "@airtone/shared";
import {
  CONDITIONAL_STORE_IDS, SLA_ENABLED, YOUTUBE_CID_BUNDLE_STORE_ID,
  YOUTUBE_FALSE_EXCLUDED_STORE_IDS, YOUTUBE_PREMIUM_ONLY_STORE_ID,
} from "../constants";
import { youtubeExcludedStoreIds } from "../helpers";
import type { Tr } from "../types";

export function StoresPanel(props: {
  tr: Tr; disabled: boolean; rules: DspRuleDto[]; youtubeDeclaration: boolean;
  selected: string[]; onChange: (ids: string[]) => void;
}): ReactElement {
  const { tr, rules, youtubeDeclaration } = props;
  const selectedSet = useMemo(() => new Set(props.selected), [props.selected]);
  const [open, setOpen] = useState(false);

  const isDisabled = useCallback((r: DspRuleDto): boolean => {
    if (r.is_sla_plan && !SLA_ENABLED) return true;
    const sid = r.store_id;
    if (youtubeDeclaration) return sid === YOUTUBE_PREMIUM_ONLY_STORE_ID;
    return YOUTUBE_FALSE_EXCLUDED_STORE_IDS.includes(sid);
  }, [youtubeDeclaration]);

  const isLocked = useCallback((r: DspRuleDto): boolean => {
    if (isDisabled(r)) return false;
    if (youtubeDeclaration && r.store_id === YOUTUBE_CID_BUNDLE_STORE_ID) return true;
    return r.is_mandatory;
  }, [youtubeDeclaration, isDisabled]);

  const groups = useMemo(() => {
    const g = { mandatory: [] as DspRuleDto[], sla: [] as DspRuleDto[], optional: [] as DspRuleDto[] };
    for (const r of rules) {
      if (r.is_mandatory) g.mandatory.push(r);
      else if (r.is_sla_plan) g.sla.push(r);
      else g.optional.push(r);
    }
    return g;
  }, [rules]);

  // 必选清单需排除与 YouTube 声明互斥的门店（对齐上游 mandatoryStoreIds）
  const excludedIdSet = useMemo(
    () => new Set(youtubeExcludedStoreIds(youtubeDeclaration)),
    [youtubeDeclaration],
  );
  const mandatoryStores = useMemo(
    () => groups.mandatory.filter(r => !excludedIdSet.has(r.store_id)),
    [groups.mandatory, excludedIdSet],
  );

  const mandatorySelectedCount = useMemo(
    () => mandatoryStores.filter(r => selectedSet.has(r.store_id)).length,
    [mandatoryStores, selectedSet],
  );
  const missingMandatory = useMemo(
    () => mandatoryStores.filter(r => !selectedSet.has(r.store_id)),
    [mandatoryStores, selectedSet],
  );

  const ruleBadge = useCallback((r: DspRuleDto): string | null => {
    if (r.is_mandatory) return tr("builder.metadata.rule_mandatory");
    if (r.is_sla_plan) return tr("builder.metadata.rule_sla");
    if (CONDITIONAL_STORE_IDS.includes(r.store_id)) return tr("builder.metadata.rule_conditional");
    return null;
  }, [tr]);

  // 锁定项必须始终选中；失效项必须移除
  useEffect(() => {
    const next = new Set(props.selected);
    let changed = false;
    for (const r of rules) {
      if (isDisabled(r) && next.has(r.store_id)) { next.delete(r.store_id); changed = true; }
      if (isLocked(r) && !next.has(r.store_id)) { next.add(r.store_id); changed = true; }
    }
    if (changed) props.onChange(Array.from(next));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rules, youtubeDeclaration]);

  function toggle(r: DspRuleDto, on: boolean): void {
    const next = new Set(props.selected);
    if (on) next.add(r.store_id); else next.delete(r.store_id);
    props.onChange(Array.from(next));
  }

  function toggleAllOptional(on: boolean): void {
    const next = new Set(props.selected);
    for (const r of groups.optional) {
      if (isDisabled(r) || isLocked(r)) continue;
      if (on) next.add(r.store_id); else next.delete(r.store_id);
    }
    props.onChange(Array.from(next));
  }

  const renderGroup = (label: string, items: DspRuleDto[]): ReactNode => {
    if (items.length === 0) return null;
    return (
      <div>
        <div className="label-mono">{label} · {items.length}</div>
        <div className="mt-2 grid grid-cols-1 gap-1 sm:grid-cols-2">
          {items.map(r => {
            const disabled = isDisabled(r);
            const locked = isLocked(r);
            const checked = locked || selectedSet.has(r.store_id);
            const badge = ruleBadge(r);
            const youtubePremiumHint = youtubeDeclaration && r.store_id === YOUTUBE_PREMIUM_ONLY_STORE_ID;
            return (
              <label key={r.store_id} className="flex items-start gap-2 text-xs" style={{ color: disabled ? "var(--fg-muted)" : "var(--fg-secondary)", opacity: disabled ? 0.5 : 1 }}>
                <input type="checkbox" className="mt-0.5" checked={checked} disabled={props.disabled || disabled || locked}
                  onChange={e => toggle(r, e.target.checked)} />
                <span className="min-w-0">
                  <span className="flex items-center gap-2">
                    <span className="truncate">{r.dsp_name}</span>
                    {badge ? <span className="shrink-0 rounded border px-1 py-0.5 font-mono text-[9px]" style={{ borderColor: "rgba(245,158,11,0.4)", color: "#f59e0b" }}>{badge}</span> : null}
                  </span>
                  {youtubePremiumHint ? <span className="mt-0.5 block text-[10px]" style={{ color: "var(--fg-muted)" }}>{tr("builder.metadata.youtube_premium_disabled")}</span> : null}
                </span>
              </label>
            );
          })}
        </div>
      </div>
    );
  };

  return (
    <section className="panel">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b px-6 py-4" style={{ borderColor: "var(--border-primary)" }}>
        <button type="button" className="flex items-center gap-2 text-left" onClick={() => setOpen(o => !o)}>
          <span className="label-mono">{tr("builder.metadata.stores_heading")}</span>
          <span className="font-mono text-[11px]" style={{ color: "var(--fg-muted)" }}>
            {tr("builder.metadata.mandatory_selected")} <b style={{ color: "var(--fg-primary)" }}>{mandatorySelectedCount}</b>/{mandatoryStores.length}
          </span>
          <ChevronDown size={15} style={{ color: "var(--fg-muted)", transform: open ? "rotate(180deg)" : "none" }} />
        </button>
        {open ? (
          <label className="flex items-center gap-2 text-xs" style={{ color: "var(--fg-secondary)" }}>
            <input type="checkbox" disabled={props.disabled}
              checked={groups.optional.length > 0 && groups.optional.filter(r => !isDisabled(r) && !isLocked(r)).every(r => selectedSet.has(r.store_id))}
              onChange={e => toggleAllOptional(e.target.checked)} />
            {tr("builder.metadata.stores_select_all")}
          </label>
        ) : null}
      </div>
      {open ? (
      <div className="space-y-4 p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs" style={{ color: "var(--fg-muted)" }}>{tr("builder.metadata.stores_hint")}</p>
          <div className="font-mono text-[11px]" style={{ color: "var(--fg-muted)" }}>
            <span>{tr("builder.metadata.mandatory_selected")} <b style={{ color: "var(--fg-primary)" }}>{mandatorySelectedCount}</b>/{mandatoryStores.length}</span>
            {missingMandatory.length > 0 ? (
              <span className="ml-2" style={{ color: "#f59e0b" }}>{tr("builder.metadata.missing")} {missingMandatory.map(r => r.dsp_name).join(", ")}</span>
            ) : null}
          </div>
        </div>
        {rules.length === 0 ? (
          <p className="text-xs" style={{ color: "var(--fg-muted)" }}>{tr("builder.metadata.stores_empty")}</p>
        ) : (
          <>
            {renderGroup(tr("builder.metadata.stores_mandatory"), groups.mandatory)}
            {renderGroup(tr("builder.metadata.stores_sla"), groups.sla)}
            {renderGroup(tr("builder.metadata.stores_optional"), groups.optional)}
            <div className="space-y-1 rounded-md border px-4 py-3 text-[11px] leading-relaxed" style={{ borderColor: "var(--border-primary)", backgroundColor: "var(--bg-tertiary)", color: "var(--fg-muted)" }}>
              <div>{tr("builder.metadata.stores_legend_1")}</div>
              <div>{tr("builder.metadata.stores_legend_2")}</div>
              <div>{tr("builder.metadata.stores_legend_3")}</div>
            </div>
          </>
        )}
      </div>
      ) : null}
    </section>
  );
}
