import React from "react";
import { motion } from "framer-motion";
import { CheckCircle2, Sparkles } from "lucide-react";
import { useTranslation } from "react-i18next";
import { cn } from "@/lib/utils";

export interface PresetKind {
  key: string;
  label_en: string;
  label_zh: string;
  description?: string;
  accent?: boolean;
}

export function PresetCard({ kind, active, onClick, className, presetKey, presetId }: {
  kind: PresetKind;
  active: boolean;
  onClick: () => void;
  className?: string;
  presetKey?: "mastering" | "aerotone";
  presetId?: string;
}): React.ReactElement {
  const { t } = useTranslation(["presets", "common"]);
  const labelEn = presetKey && presetId ? t(`presets:${presetKey}.${presetId}.label_en`, kind.label_en) : kind.label_en;
  const labelZh = presetKey && presetId ? t(`presets:${presetKey}.${presetId}.label_zh`, kind.label_zh) : kind.label_zh;
  const description = presetKey && presetId ? t(`presets:${presetKey}.${presetId}.description`, kind.description ?? "") : kind.description;
  return (
    <motion.button
      whileHover={{ y: -2 }}
      onClick={onClick}
      className={cn(
        "group relative w-full rounded-md border p-4 text-left transition-all",
        className
      )}
      style={{
        borderColor: active ? "var(--accent)" : "var(--border-primary)",
        backgroundColor: active ? "var(--accent-weak)" : "var(--bg-secondary)",
        boxShadow: active ? "var(--glow)" : "none",
      }}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="font-mono text-[11px] uppercase tracking-[0.2em]" style={{ color: active ? "var(--accent)" : "var(--fg-muted)" }}>
              {labelEn}
            </span>
            {kind.accent && !active && <span className="chip chip-accent">{t("common:chip.recommended")}</span>}
          </div>
          <div className="mt-1 text-base font-medium" style={{ color: "var(--fg-primary)" }}>{labelZh}</div>
          {description && (
            <p className="mt-1 text-sm leading-relaxed" style={{ color: "var(--fg-secondary)" }}>{description}</p>
          )}
        </div>
        <div className="shrink-0">
          {active ? (
            <CheckCircle2 size={20} style={{ color: "var(--accent)" }} />
          ) : (
            <Sparkles size={18} style={{ color: "var(--fg-muted)" }} className="opacity-0 transition-opacity group-hover:opacity-100" />
          )}
        </div>
      </div>
    </motion.button>
  );
}
