import React, { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ChevronDown, CheckCircle2 } from "lucide-react";
import { cn } from "@/lib/utils";

export function CollapsibleSection({
  step, title_en, title_zh, defaultOpen = false, className, children, accent = false, ok = false,
}: {
  step?: number;
  title_en: string;
  title_zh: string;
  defaultOpen?: boolean;
  className?: string;
  children: React.ReactNode;
  accent?: boolean;
  ok?: boolean;
}): React.ReactElement {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <section className={cn("panel overflow-hidden", className)}>
      <button
        onClick={() => setOpen(v => !v)}
        className="flex w-full items-center gap-3 px-5 py-4 text-left"
      >
        {typeof step === "number" && (
          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border text-xs font-semibold"
            style={{
              borderColor: open || accent || ok ? "var(--accent)" : "var(--border-primary)",
              backgroundColor: open || accent || ok ? "var(--accent-weak)" : "transparent",
              color: open || accent || ok ? "var(--accent)" : "var(--fg-muted)",
            }}>
            {ok ? <CheckCircle2 size={14} /> : String(step)}
          </div>
        )}
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="font-mono text-[10px] uppercase tracking-[0.22em]" style={{ color: "var(--fg-muted)" }}>{title_en}</span>
            {accent && !ok && <span className="chip chip-accent">REQUIRED</span>}
            {ok && <span className="chip" style={{ borderColor: "var(--success)", color: "var(--success)" }}>OK</span>}
          </div>
          <div className="mt-0.5 text-base font-medium" style={{ color: "var(--fg-primary)" }}>{title_zh}</div>
        </div>
        <ChevronDown size={16} style={{ color: "var(--fg-muted)" }} className={cn("transition-transform", open && "rotate-180")} />
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.2 }}>
            <div className="px-5 pb-5">{children}</div>
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
}
