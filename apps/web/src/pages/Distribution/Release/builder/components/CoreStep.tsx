import type { ReactElement } from "react";
import { AlertCircle } from "lucide-react";
import { WORKPLACE_RELEASE_TYPE } from "@airtone/shared";
import { INPUT, borderStyle } from "../constants";
import { releaseTypeLabel } from "../helpers";
import type { StepProps } from "../types";
import { NamingRulesPanel } from "./NamingRulesPanel";

export function CoreStep({ form, setForm, tr, disabled }: StepProps): ReactElement {
  return (
    <section className="panel">
      <div className="border-b px-6 py-4" style={{ borderColor: "var(--border-primary)" }}>
        <span className="label-mono">{tr("builder.core.heading")}</span>
      </div>
      <div className="grid grid-cols-1 gap-5 p-6 md:grid-cols-2">
        <div className="md:col-span-2"><NamingRulesPanel tr={tr} /></div>
        <label className="block md:col-span-2">
          <span className="label-mono">{tr("builder.core.title")} <span style={{ color: "var(--accent)" }}>*</span></span>
          <input className={INPUT + " mt-1.5"} style={borderStyle} value={form.title} disabled={disabled}
            onChange={e => setForm(f => f && { ...f, title: e.target.value })} placeholder={tr("builder.core.title_placeholder")} />
        </label>
        <label className="block">
          <span className="label-mono">{tr("builder.core.release_type")} <span style={{ color: "var(--accent)" }}>*</span></span>
          <select className={INPUT + " mt-1.5"} style={borderStyle} value={form.release_type} disabled={disabled}
            onChange={e => setForm(f => f && { ...f, release_type: e.target.value })}>
            {WORKPLACE_RELEASE_TYPE.map(rt => <option key={rt} value={rt}>{releaseTypeLabel(tr, rt)}</option>)}
          </select>
        </label>
        <div className="md:col-span-2 flex items-start gap-3 rounded-md border px-4 py-3"
          style={{ borderColor: "var(--border-primary)", backgroundColor: "var(--bg-tertiary)" }}>
          <AlertCircle size={16} className="mt-0.5 shrink-0" style={{ color: "var(--accent)" }} />
          <div className="text-xs leading-relaxed" style={{ color: "var(--fg-secondary)" }}>
            <strong style={{ color: "var(--fg-primary)" }}>{tr("builder.core.notice_label")}</strong> {tr("builder.core.notice")}
          </div>
        </div>
      </div>
    </section>
  );
}
