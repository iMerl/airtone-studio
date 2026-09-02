import React from "react";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

export function CtaBar({
  primary, secondary, sticky = true, className,
}: {
  primary: { label_en: string; label_zh: string; disabled?: boolean; onClick: () => void | Promise<void>; icon?: LucideIcon };
  secondary?: { label_en: string; label_zh: string; disabled?: boolean; onClick?: () => void | Promise<void>; icon?: LucideIcon };
  sticky?: boolean;
  className?: string;
}): React.ReactElement {
  return (
    <div className={cn(
      "z-30 border-t px-6 py-4",
      sticky ? "sticky bottom-0" : "",
      className
    )}
    style={{
      borderColor: "var(--border-primary)",
      backgroundColor: "rgba(11,11,13,0.82)",
      backdropFilter: "blur(10px)",
    }}>
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-4">
        <div>
          <div className="label-mono">READY TO PROCESS</div>
          <div className="text-sm mt-0.5" style={{ color: "var(--fg-secondary)" }}>点击 CTA 后任务入队，可在左侧任务列表中查看进度。</div>
        </div>
        <div className="flex items-center gap-3">
          {secondary && (
            <button disabled={secondary.disabled} onClick={secondary.onClick} className={cn("btn-ghost", secondary.disabled && "opacity-40 pointer-events-none")}>
              {secondary.icon && <secondary.icon size={16} />}
              <span className="hidden sm:inline font-mono text-[10px] uppercase tracking-widest mr-1">{secondary.label_en}</span>
              <span>{secondary.label_zh}</span>
            </button>
          )}
          <button disabled={primary.disabled} onClick={primary.onClick} className="btn-primary min-w-[180px]">
            {primary.icon && <primary.icon size={16} />}
            <span className="hidden sm:inline font-mono text-[10px] uppercase tracking-widest mr-1 opacity-80">{primary.label_en}</span>
            <span>{primary.label_zh}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
