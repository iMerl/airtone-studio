import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Zap, AlertTriangle, CheckCircle2, X } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useEula } from "@/hooks/useEula";
import { EULA_VERSION } from "@/constants/eula";

interface Props {
  forceOpen?: boolean;
  onCloseAfterAccept?: () => void;
  allowDismiss?: boolean;
  onDismiss?: () => void;
}

export function EulaModal({
  forceOpen = false,
  onCloseAfterAccept,
  allowDismiss = false,
  onDismiss,
}: Props): React.ReactElement | null {
  const { t } = useTranslation(["eula", "common"]);
  const { accept, accepted, reset } = useEula();
  const scrollerRef = useRef<HTMLDivElement>(null);

  const eulaSections = useMemo(() => {
    const ids = ["s1", "s2", "s3", "s4", "s5", "s6", "s7", "s8"] as const;
    return ids.map((id) => ({
      id,
      title_en: t(`eula:${id}.title_en`),
      title_zh: t(`eula:${id}.title_zh`),
      body: t(`eula:${id}.body`),
      warning: id === "s5",
    }));
  }, [t]);

  const publisherLines = useMemo(() => {
    const lines = t("eula:publisher_lines", { returnObjects: true } as any);
    return Array.isArray(lines) ? (lines as string[]) : [];
  }, [t]);

  const [scrolledToBottom, setScrolledToBottom] = useState(false);
  const [agreed, setAgreed] = useState(false);

  const needShow = forceOpen || !accepted;

  useEffect(() => {
    if (!needShow) return;
    setAgreed(false);
    setScrolledToBottom(false);
    const el = scrollerRef.current;
    if (!el) return;
    const onScroll = () => {
      const { scrollHeight, scrollTop, clientHeight } = el;
      setScrolledToBottom(scrollHeight - scrollTop - clientHeight < 4);
    };
    onScroll();
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => el.removeEventListener("scroll", onScroll);
  }, [needShow]);

  useEffect(() => {
    if (!needShow) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") e.stopPropagation();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [needShow]);

  const canAccept = scrolledToBottom && agreed;

  const onAccept = useCallback(() => {
    if (!canAccept) return;
    accept();
    onCloseAfterAccept?.();
  }, [canAccept, accept, onCloseAfterAccept]);

  const onRefuse = useCallback(() => {
    if (!allowDismiss) return;
    reset();
    onDismiss?.();
  }, [allowDismiss, reset, onDismiss]);

  if (!needShow) return null;

  return (
    <div
      className="fixed inset-0 z-[9999] flex items-center justify-center p-4 md:p-8"
      style={{ backgroundColor: "rgba(0,0,0,0.7)", backdropFilter: "blur(8px)" }}
      onMouseDown={(e) => e.stopPropagation()}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="eula-title"
        className="relative flex w-full max-w-3xl max-h-[92vh] flex-col rounded-lg border shadow-2xl"
        style={{ borderColor: "var(--border-accent)", backgroundColor: "var(--bg-primary)", color: "var(--fg-primary)" }}
      >
        {/* HEADER */}
        <div className="flex items-start gap-4 border-b px-6 py-5" style={{ borderColor: "var(--border-primary)" }}>
          <div
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-md border"
            style={{ borderColor: "var(--accent)", backgroundColor: "var(--accent-weak)", color: "var(--accent)", boxShadow: "var(--glow)" }}
          >
            <Zap size={22} />
          </div>
          <div className="min-w-0 flex-1">
            <div className="label-mono" style={{ color: "var(--fg-muted)" }}>
              {t("eula:subtitle")}
            </div>
            <h2 id="eula-title" className="mt-1 text-xl font-light tracking-tight">
              AirTone Studio
              <span className="ml-2 text-lg" style={{ color: "var(--accent)" }}>
                EULA v{EULA_VERSION}
              </span>
            </h2>
            <div className="mt-2 space-y-0.5 text-xs leading-relaxed" style={{ color: "var(--fg-secondary)" }}>
              {publisherLines.map((l: string, i: number) => (
                <div key={i}>{l}</div>
              ))}
            </div>
          </div>
          {allowDismiss && (
            <button
              aria-label="关闭"
              onClick={() => onDismiss?.()}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border transition-colors"
              style={{ borderColor: "var(--border-primary)", color: "var(--fg-muted)" }}
            >
              <X size={16} />
            </button>
          )}
        </div>

        {/* SCROLLER */}
        <div
          ref={scrollerRef}
          className="min-h-0 flex-1 overflow-y-auto border-y"
          style={{
            borderColor: "var(--border-primary)",
            maxHeight: "52vh",
          }}
        >
          <div className="space-y-4 px-6 py-6">
            {eulaSections.map((s) => (
              <section
                key={s.id}
                className={["rounded-md border p-5", s.warning ? "" : ""].join(" ")}
                style={{
                  borderColor: s.warning ? "var(--accent)" : "var(--border-primary)",
                  backgroundColor: s.warning ? "rgba(245,158,11,0.08)" : "var(--bg-secondary)",
                }}
              >
                <div className="flex items-center gap-2 mb-2">
                  {s.warning && (
                    <AlertTriangle size={16} style={{ color: "var(--accent)" }} />
                  )}
                  <span className="label-mono" style={{ color: s.warning ? "var(--accent)" : "var(--fg-muted)" }}>
                    {s.title_en}
                  </span>
                </div>
                <div className="text-base font-medium mb-2" style={{ color: "var(--fg-primary)" }}>
                  {s.title_zh}
                </div>
                <p className="text-sm leading-relaxed whitespace-pre-line" style={{ color: "var(--fg-secondary)" }}>
                  {s.body}
                </p>
              </section>
            ))}
          </div>
        </div>

        {/* CHECKBOX + ACTIONS */}
        <div className="border-t px-6 py-5" style={{ borderColor: "var(--border-primary)" }}>
          {!canAccept && (
            <div className="mb-3 flex items-start gap-2 text-xs" style={{ color: "var(--accent)" }}>
              <AlertTriangle size={14} className="mt-0.5 shrink-0" />
              <div className="space-y-0.5">
                <div>{t("eula:required_read.zh")}</div>
                <div className="font-mono uppercase tracking-wider opacity-80">{t("eula:required_read.en")}</div>
              </div>
            </div>
          )}
          <label className="flex items-start gap-3 rounded-md border p-4 cursor-pointer transition-colors"
            style={{
              borderColor: agreed ? "var(--accent)" : "var(--border-primary)",
              backgroundColor: agreed ? "var(--accent-weak)" : "var(--bg-secondary)",
            }}
          >
            <input
              type="checkbox"
              disabled={!scrolledToBottom}
              checked={agreed}
              onChange={(e) => setAgreed(e.target.checked)}
              className="mt-1 h-4 w-4 accent-[var(--accent)]"
            />
            <div className="min-w-0 flex-1">
              <div className="text-sm font-medium" style={{ color: "var(--fg-primary)" }}>
                {t("eula:checkbox.zh")}
              </div>
              <div className="mt-0.5 font-mono text-[10px] uppercase tracking-widest" style={{ color: "var(--fg-muted)" }}>
                {t("eula:checkbox.en")}
              </div>
            </div>
            {agreed && <CheckCircle2 size={18} style={{ color: "var(--accent)" }} className="mt-0.5 shrink-0" />}
          </label>

          <div className="mt-5 flex flex-col-reverse gap-3 md:flex-row md:justify-end">
            {allowDismiss ? (
              <button onClick={onRefuse} className="btn-ghost">
                {t("common:btn.revoke_eula")}
              </button>
            ) : (
              <button disabled={true} className="btn-ghost opacity-40 cursor-not-allowed" onClick={onRefuse}>
                {t("common:btn.revoke_eula")}
              </button>
            )}
            <button
              disabled={!canAccept}
              onClick={onAccept}
              className={["btn-primary", !canAccept ? "opacity-60 cursor-not-allowed" : ""].join(" ")}
            >
              {t("eula:checkbox.zh")}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
