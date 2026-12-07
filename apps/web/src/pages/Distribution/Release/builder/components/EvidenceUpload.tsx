import { useRef, type ReactElement } from "react";
import { CheckCircle2, Upload } from "lucide-react";
import type { Tr } from "../types";

export function EvidenceUpload(props: {
  tr: Tr; disabled: boolean; type: "license" | "proof_of_purchase"; uploaded: boolean;
  onUpload: (type: "license" | "proof_of_purchase", file: File) => Promise<void>;
}): ReactElement {
  const ref = useRef<HTMLInputElement>(null);
  const accept = props.type === "license" ? "application/pdf" : "application/pdf,image/jpeg,image/png";
  return (
    <div className="mt-3 flex items-center gap-3">
      <input ref={ref} type="file" accept={accept} className="hidden"
        onChange={e => { const f = e.target.files?.[0]; if (f) void props.onUpload(props.type, f); e.target.value = ""; }} />
      <button className="btn-ghost" disabled={props.disabled} onClick={() => ref.current?.click()}>
        <Upload size={14} /> {props.tr("builder.metadata.evidence_upload")}
      </button>
      {props.uploaded ? (
        <span className="flex items-center gap-1 text-xs" style={{ color: "var(--success)" }}>
          <CheckCircle2 size={13} /> {props.tr("builder.metadata.evidence_attached")}
        </span>
      ) : (
        <span className="text-xs" style={{ color: "var(--fg-muted)" }}>{props.tr("builder.metadata.evidence_missing")}</span>
      )}
    </div>
  );
}
