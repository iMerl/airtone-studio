import React from "react";
import { motion } from "framer-motion";
import { MASTERING_PLATFORM_TARGETS } from "@airtone/shared";
import { cn } from "@/lib/utils";

export function PlatformTargetSwitcher({
  platform, onChange, className,
}: {
  platform: string;
  onChange: (p: typeof MASTERING_PLATFORM_TARGETS[number]["key"]) => void;
  className?: string;
}): React.ReactElement {
  return (
    <div className={cn("panel p-4", className)}>
      <div className="flex items-end justify-between mb-3">
        <div>
          <div className="label-mono">TARGET PLATFORM · 发布目标响度</div>
          <div className="text-sm mt-0.5" style={{ color: "var(--fg-secondary)" }}>不同平台响度标准不同，选对目标避免发行二次响度压缩</div>
        </div>
        <div className="font-mono text-[10px] uppercase tracking-widest" style={{ color: "var(--fg-muted)" }}>
          {MASTERING_PLATFORM_TARGETS.length} TARGETS
        </div>
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 md:grid-cols-4 lg:grid-cols-7">
        {MASTERING_PLATFORM_TARGETS.map((t, i) => {
          const active = platform === t.key;
          return (
            <button key={t.key} onClick={() => onChange(t.key as any)}
              className={cn("group relative flex flex-col items-start gap-1 rounded-md border p-3 text-left transition-all")}
              style={{
                borderColor: active ? "var(--accent)" : "var(--border-primary)",
                backgroundColor: active ? "var(--accent-weak)" : "var(--bg-secondary)",
                boxShadow: active ? "var(--glow)" : "none",
              }}>
              <div className="flex w-full items-center justify-between">
                <span className="font-mono text-[10px] uppercase tracking-widest" style={{ color: "var(--fg-muted)" }}>0{i + 1}</span>
                {active && <motion.span layoutId="platform-dot" className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: "var(--accent)" }} />}
              </div>
              <div className="text-sm font-medium" style={{ color: active ? "var(--accent)" : "var(--fg-primary)" }}>{t.name}</div>
              <div className="mt-1 space-y-0.5">
                <div className="font-mono text-[10px]" style={{ color: "var(--fg-muted)" }}>LUFS: <span style={{ color: "var(--fg-secondary)" }}>{t.target_lufs}</span></div>
                <div className="font-mono text-[10px]" style={{ color: "var(--fg-muted)" }}>PEAK: <span style={{ color: "var(--fg-secondary)" }}>{t.ceiling.toFixed(1)} dBTP</span></div>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
