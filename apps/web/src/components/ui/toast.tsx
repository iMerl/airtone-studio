import React, { createContext, useCallback, useContext, useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { CheckCircle2, XCircle, Info, AlertTriangle, X } from "lucide-react";
import { cn } from "@/lib/utils";

type ToastKind = "success" | "error" | "info" | "warn";
interface ToastItem { id: number; kind: ToastKind; title: string; description?: string; }

interface CtxShape {
  success: (opts: { title: string; description?: string }) => void;
  error: (opts: { title: string; description?: string }) => void;
  info: (opts: { title: string; description?: string }) => void;
  warn: (opts: { title: string; description?: string }) => void;
}

const Ctx = createContext<CtxShape | null>(null);

let _id = 0;

export function ToastProvider({ children }: { children: React.ReactNode }): React.ReactElement {
  const [items, setItems] = useState<ToastItem[]>([]);

  const push = useCallback((kind: ToastKind, title: string, description?: string) => {
    const id = ++_id;
    setItems(list => [...list, { id, kind, title, description }]);
    setTimeout(() => setItems(list => list.filter(x => x.id !== id)), 4200);
  }, []);

  const value = useMemo<CtxShape>(() => ({
    success: (o) => push("success", o.title, o.description),
    error:   (o) => push("error", o.title, o.description),
    info:    (o) => push("info", o.title, o.description),
    warn:    (o) => push("warn", o.title, o.description),
  }), [push]);

  const kindStyle: Record<ToastKind, { icon: any; border: string; bg: string; fg: string }> = {
    success: { icon: CheckCircle2, border: "var(--success)", bg: "rgba(16,185,129,0.1)", fg: "var(--success)" },
    error:   { icon: XCircle,     border: "var(--error)",   bg: "rgba(239,68,68,0.1)", fg: "var(--error)" },
    info:    { icon: Info,        border: "var(--info)",    bg: "rgba(59,130,246,0.1)", fg: "var(--info)" },
    warn:    { icon: AlertTriangle, border: "var(--warning)", bg: "rgba(245,158,11,0.1)", fg: "var(--warning)" },
  };

  return (
    <Ctx.Provider value={value}>
      {children}
      <div className="pointer-events-none fixed right-4 top-4 z-[100] flex w-[340px] flex-col gap-2">
        <AnimatePresence>
          {items.map(t => {
            const s = kindStyle[t.kind];
            const Icon = s.icon;
            return (
              <motion.div
                key={t.id}
                initial={{ opacity: 0, x: 20, scale: 0.96 }}
                animate={{ opacity: 1, x: 0, scale: 1 }}
                exit={{ opacity: 0, x: 20, scale: 0.96 }}
                transition={{ type: "spring", stiffness: 350, damping: 28 }}
                className={cn("pointer-events-auto flex items-start gap-3 rounded-md border px-4 py-3 shadow-lg backdrop-blur")}
                style={{ borderColor: s.border, backgroundColor: s.bg }}
              >
                <Icon size={18} className="mt-0.5 shrink-0" style={{ color: s.fg }} />
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-medium" style={{ color: "var(--fg-primary)" }}>{t.title}</div>
                  {t.description && <div className="mt-0.5 text-xs" style={{ color: "var(--fg-secondary)" }}>{t.description}</div>}
                </div>
                <button className="shrink-0" onClick={() => setItems(list => list.filter(x => x.id !== t.id))}>
                  <X size={14} style={{ color: "var(--fg-muted)" }} />
                </button>
              </motion.div>
            );
          })}
        </AnimatePresence>
      </div>
    </Ctx.Provider>
  );
}

export const toast: CtxShape = {
  success: () => {}, error: () => {}, info: () => {}, warn: () => {},
};

export function useToast(): CtxShape {
  const v = useContext(Ctx);
  if (!v) return toast;
  return v;
}
