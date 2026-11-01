import React from "react";
import { useTranslation } from "react-i18next";
import { FileText, Fingerprint, Info, Music2 } from "lucide-react";

const CODE_PARTS = ["country", "registrant", "year", "designation"] as const;
const STEPS = ["step1", "step2", "step3"] as const;

export function IsrcPage(): React.ReactElement {
  const { t } = useTranslation(["distribution", "common"]);

  return (
    <div className="mx-auto max-w-5xl px-6 py-8 space-y-6">
      {/* HERO */}
      <section className="panel relative overflow-hidden p-8">
        <div className="pointer-events-none absolute inset-0" style={{ background: "radial-gradient(600px 280px at 90% -20%, var(--accent-weak), transparent 60%)" }} />
        <div className="relative">
          <span className="chip chip-accent">{t("isrc.title_en")}</span>
          <h1 className="mt-3 text-3xl font-light tracking-tight" style={{ color: "var(--fg-primary)" }}>
            {t("isrc.title_zh")}
          </h1>
          <p className="mt-2 max-w-2xl text-base leading-relaxed" style={{ color: "var(--fg-secondary)" }}>
            {t("isrc.subtitle")}
          </p>
        </div>
      </section>

      {/* CODE FORMAT */}
      <section className="panel p-6">
        <div className="flex items-center gap-2 mb-1">
          <Fingerprint size={16} style={{ color: "var(--accent)" }} />
          <span className="label-mono">{t("isrc.format.label")}</span>
        </div>
        <p className="text-sm mb-4" style={{ color: "var(--fg-secondary)" }}>{t("isrc.format.desc")}</p>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {CODE_PARTS.map(k => (
            <div key={k} className="rounded-md border p-4" style={{ borderColor: "var(--border-primary)", backgroundColor: "var(--bg-tertiary)" }}>
              <div className="font-mono text-xl tracking-widest" style={{ color: "var(--accent)" }}>{t(`isrc.format.parts.${k}.code`)}</div>
              <div className="label-mono mt-2">{t(`isrc.format.parts.${k}.mono`)}</div>
              <div className="text-sm mt-0.5" style={{ color: "var(--fg-secondary)" }}>{t(`isrc.format.parts.${k}.title`)}</div>
              <div className="text-xs mt-2 leading-relaxed" style={{ color: "var(--fg-muted)" }}>{t(`isrc.format.parts.${k}.desc`)}</div>
            </div>
          ))}
        </div>
      </section>

      {/* WORKFLOW */}
      <section className="panel">
        <div className="flex items-center gap-2 border-b px-6 py-4" style={{ borderColor: "var(--border-primary)" }}>
          <FileText size={16} style={{ color: "var(--accent)" }} />
          <span className="label-mono">{t("isrc.workflow.label")}</span>
        </div>
        <div className="grid grid-cols-1 gap-4 p-6 md:grid-cols-3">
          {STEPS.map((k, i) => (
            <div key={k} className="rounded-md border p-5" style={{ borderColor: "var(--border-primary)", backgroundColor: "var(--bg-tertiary)" }}>
              <div className="flex items-center gap-2">
                <div className="flex h-7 w-7 items-center justify-center rounded-full border text-xs font-semibold" style={{ borderColor: "var(--accent)", color: "var(--accent)", backgroundColor: "var(--accent-weak)" }}>
                  {i + 1}
                </div>
                <span className="label-mono">{t(`isrc.steps.${k}.mono`)}</span>
              </div>
              <div className="text-base font-medium mt-3" style={{ color: "var(--fg-primary)" }}>{t(`isrc.steps.${k}.title`)}</div>
              <p className="text-sm mt-1 leading-relaxed" style={{ color: "var(--fg-secondary)" }}>{t(`isrc.steps.${k}.desc`)}</p>
            </div>
          ))}
        </div>
      </section>

      {/* NOTICE */}
      <section className="panel p-6 flex gap-4">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md border" style={{ borderColor: "var(--accent)", color: "var(--accent)", backgroundColor: "var(--accent-weak)" }}>
          <Info size={18} />
        </div>
        <div>
          <div className="flex items-center gap-2">
            <Music2 size={14} style={{ color: "var(--accent)" }} />
            <span className="label-mono">{t("isrc.notice.label")}</span>
          </div>
          <p className="text-sm mt-1 leading-relaxed" style={{ color: "var(--fg-secondary)" }}>
            {t("isrc.notice.desc")}
          </p>
        </div>
      </section>
    </div>
  );
}
