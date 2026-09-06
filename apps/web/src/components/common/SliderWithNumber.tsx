import React, { useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import { cn } from "@/lib/utils";

export function SliderWithNumber({
  label_en, label_zh, value, min, max, step = 1, onCommit, unit, className,
}: {
  label_en: string;
  label_zh: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  onCommit: (v: number) => void;
  unit?: string;
  className?: string;
}): React.ReactElement {
  const [v, setV] = useState(value);
  const [editing, setEditing] = useState(false);
  const rangeRef = useRef<HTMLInputElement>(null);

  // 预设切换等外部 value 变化时，同步内部显示值
  useEffect(() => setV(value), [value]);

  const pct = Math.max(0, Math.min(100, ((v - min) / (max - min)) * 100));

  const commit = (nv: number) => {
    const clamped = Math.max(min, Math.min(max, Math.round(nv / step) * step));
    setV(clamped);
    onCommit(clamped);
  };

  return (
    <div className={cn("panel p-4", className)}>
      <div className="flex items-baseline justify-between gap-3 mb-3">
        <div className="min-w-0 flex-1">
          <div className="label-mono">{label_en}</div>
          <div className="mt-0.5 text-sm" style={{ color: "var(--fg-secondary)" }}>{label_zh}</div>
        </div>
        <div className="shrink-0">
          {editing ? (
            <input
              autoFocus
              type="number"
              step={step}
              min={min}
              max={max}
              value={v}
              onChange={e => setV(Number(e.target.value))}
              onBlur={() => { setEditing(false); commit(v); }}
              onKeyDown={e => { if (e.key === "Enter") { setEditing(false); commit(v); } }}
              className="w-24 rounded-md border px-2 py-1 text-right font-mono text-sm outline-none"
              style={{ borderColor: "var(--accent)", backgroundColor: "var(--accent-weak)", color: "var(--accent)" }}
            />
          ) : (
            <button onClick={() => setEditing(true)} className="rounded-md border px-3 py-1 font-mono text-sm" style={{ borderColor: "var(--border-primary)", backgroundColor: "var(--bg-secondary)", color: "var(--fg-primary)" }}>
              {v.toFixed(Number.isInteger(step) ? 0 : 1)}{unit ? ` ${unit}` : ""}
            </button>
          )}
        </div>
      </div>
      <div className="relative h-6 w-full">
        <div className="absolute left-0 right-0 top-1/2 h-1 -translate-y-1/2 rounded-full" style={{ backgroundColor: "var(--bg-tertiary)" }} />
        <motion.div
          className="absolute left-0 top-1/2 h-1 -translate-y-1/2 rounded-full"
          style={{ backgroundColor: "var(--accent)" }}
          animate={{ width: `${pct}%` }}
          transition={{ type: "spring", stiffness: 380, damping: 30 }}
        />
        <input
          ref={rangeRef}
          type="range"
          min={min}
          max={max}
          step={step}
          value={v}
          onChange={e => commit(Number(e.target.value))}
          className="absolute inset-0 h-full w-full cursor-pointer appearance-none bg-transparent"
          style={{ WebkitAppearance: "none", appearance: "none" }}
        />
        <motion.div
          className="pointer-events-none absolute top-1/2 h-4 w-4 -translate-y-1/2 -translate-x-1/2 rounded-full border"
          style={{ left: `${pct}%`, borderColor: "var(--accent)", backgroundColor: "var(--bg-primary)", boxShadow: "var(--glow)" }}
          animate={{ left: `${pct}%` }}
          transition={{ type: "spring", stiffness: 380, damping: 30 }}
        />
      </div>
      <div className="mt-1 flex justify-between font-mono text-[10px] uppercase tracking-widest" style={{ color: "var(--fg-muted)" }}>
        <span>{min}{unit ?? ""}</span>
        <span>{max}{unit ?? ""}</span>
      </div>
    </div>
  );
}
