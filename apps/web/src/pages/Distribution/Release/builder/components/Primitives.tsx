import type { ReactElement } from "react";
import { AlertCircle } from "lucide-react";

export function Summary({ label, value }: { label: string; value: string }): ReactElement {
  return (
    <div>
      <div className="label-mono">{label}</div>
      <div className="mt-1 truncate text-sm" style={{ color: "var(--fg-primary)" }}>{value}</div>
    </div>
  );
}

export function ErrorBanner({ text }: { text: string }): ReactElement {
  return (
    <div className="flex items-start gap-3 rounded-md border px-4 py-3" style={{ borderColor: "rgba(239,68,68,0.45)", backgroundColor: "rgba(239,68,68,0.07)" }}>
      <AlertCircle size={15} style={{ color: "#ef4444" }} className="mt-0.5 shrink-0" />
      <div className="text-sm" style={{ color: "var(--fg-secondary)" }}>{text}</div>
    </div>
  );
}

export function Metric({ label, value, accent }: { label: string; value: string; accent?: boolean }): ReactElement {
  return (
    <div>
      <div className="label-mono">{label}</div>
      <div className="mt-1 font-mono text-xl" style={{ color: accent ? "var(--accent)" : "var(--fg-primary)" }}>{value}</div>
    </div>
  );
}
