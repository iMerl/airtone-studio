import { Fragment, type ReactElement } from "react";
import { CheckCircle2 } from "lucide-react";
import type { Step, Tr } from "../types";

export function StepBar({ step, tr, onJump }: { step: number; tr: Tr; onJump: (n: Step) => void }): ReactElement {
  const steps: Array<{ key: string; n: Step }> = [
    { key: "core", n: 1 },
    { key: "metadata", n: 2 },
    { key: "assets", n: 3 },
    { key: "submit", n: 4 },
  ];
  return (
    <div className="panel flex flex-wrap items-center gap-x-2 gap-y-2 p-4">
      {steps.map((s, i) => {
        const active = s.n === step;
        const done = s.n < step;
        return (
          <Fragment key={s.key}>
            <button
              type="button"
              onClick={() => s.n < step && onJump(s.n)}
              className="flex items-center gap-2 rounded-md px-3 py-1.5"
              style={{ backgroundColor: active ? "var(--accent-weak)" : "transparent", cursor: s.n < step ? "pointer" : "default" }}
            >
              <span className="flex h-6 w-6 items-center justify-center rounded-full border text-xs" style={{ borderColor: active || done ? "var(--accent)" : "var(--border-primary)", color: active || done ? "var(--accent)" : "var(--fg-muted)" }}>
                {done ? <CheckCircle2 size={13} /> : s.n}
              </span>
              <span className="text-sm" style={{ color: active ? "var(--fg-primary)" : "var(--fg-secondary)" }}>{tr(`builder.steps.${s.key}`)}</span>
            </button>
            {i < steps.length - 1 ? <div className="h-px w-4" style={{ backgroundColor: "var(--border-primary)" }} /> : null}
          </Fragment>
        );
      })}
    </div>
  );
}
