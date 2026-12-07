import type { ReactElement } from "react";
import type { Tr } from "../types";

export function NamingRulesPanel({ tr }: { tr: Tr }): ReactElement {
  return (
    <div className="rounded-md border px-4 py-4"
      style={{ borderColor: "rgba(245,158,11,0.35)", backgroundColor: "rgba(245,158,11,0.05)" }}>
      <div className="label-mono" style={{ color: "var(--accent)" }}>{tr("builder.core.naming_eyebrow")}</div>
      <h3 className="mt-1 text-sm font-semibold" style={{ color: "var(--fg-primary)" }}>{tr("builder.core.naming_title")}</h3>
      <p className="mt-2 text-xs leading-relaxed" style={{ color: "var(--fg-secondary)" }}>{tr("builder.core.naming_desc")}</p>
      <ol className="mt-3 space-y-1.5 text-[11px] leading-relaxed" style={{ color: "var(--fg-secondary)" }}>
        {[1, 2, 3, 4, 5, 6].map(n => (
          <li key={n} className="flex gap-2">
            <span className="shrink-0 font-mono" style={{ color: "var(--accent)" }}>{String(n).padStart(2, "0")}</span>
            <span>{tr(`builder.core.naming_rule_${n}`)}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}
