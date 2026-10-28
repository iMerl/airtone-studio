import React, { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { ArrowUpRight, Download, Sparkles, X } from "lucide-react";
import type { UpdateCheckDto } from "@airtone/shared";
import { useApiKey } from "@/contexts/ApiKeyContext";
import { fetchUpdateCheck, UPDATE_SKIP_VERSION_KEY } from "@/lib/update";

type NoteLang = "zh" | "en" | "ja";

function pickNotes(info: UpdateCheckDto, lang: string): string {
  const key: NoteLang = lang.startsWith("ja") ? "ja" : lang.startsWith("en") ? "en" : "zh";
  return info.notes[key] || info.notes.zh || info.notes.en || info.notes.ja || "";
}

function readSkippedVersion(): string {
  try { return localStorage.getItem(UPDATE_SKIP_VERSION_KEY) ?? ""; } catch { return ""; }
}

export function UpdateDialog({ info, onClose, onSkip }: { info: UpdateCheckDto; onClose: () => void; onSkip?: () => void }): React.ReactElement {
  const { t, i18n } = useTranslation(["update", "common"]);
  const notes = useMemo(
    () => pickNotes(info, i18n.resolvedLanguage ?? i18n.language ?? "zh"),
    [info, i18n.resolvedLanguage, i18n.language],
  );

  const openDownload = () => {
    window.open(info.download_url || info.download_page_url, "_blank", "noopener,noreferrer");
  };

  return (
    <div className="fixed inset-0 z-[120] flex items-center justify-center px-6" style={{ backgroundColor: "rgba(0,0,0,0.62)", backdropFilter: "blur(2px)" }}>
      <div className="panel w-full max-w-xl overflow-hidden" style={{ borderColor: "var(--border-accent)" }}>
        <div className="flex items-start gap-3 border-b px-6 py-5" style={{ borderColor: "var(--border-primary)", background: "linear-gradient(120deg, var(--accent-weak), transparent 70%)" }}>
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md border" style={{ borderColor: "var(--border-accent)", color: "var(--accent)", backgroundColor: "var(--accent-weak)" }}>
            <Sparkles size={18} />
          </div>
          <div className="min-w-0 flex-1">
            <div className="font-mono text-[10px] uppercase tracking-[0.22em]" style={{ color: "var(--fg-muted)" }}>{t("update:eyebrow")}</div>
            <div className="mt-0.5 text-lg font-medium" style={{ color: "var(--fg-primary)" }}>{t("update:title")}</div>
          </div>
          <button type="button" onClick={onClose} className="btn-ghost !p-1.5" aria-label={t("update:later")}>
            <X size={16} />
          </button>
        </div>

        <div className="space-y-4 px-6 py-5">
          <div className="flex flex-wrap items-center gap-2 font-mono text-sm">
            <span className="chip">v{info.current}</span>
            <ArrowUpRight size={14} style={{ color: "var(--accent)" }} />
            <span className="chip chip-accent">v{info.latest}</span>
            {info.released_at ? <span className="text-[11px]" style={{ color: "var(--fg-muted)" }}>{info.released_at.slice(0, 10)}</span> : null}
          </div>

          {notes ? (
            <div className="max-h-48 overflow-y-auto whitespace-pre-wrap rounded-md border px-4 py-3 text-sm leading-relaxed" style={{ borderColor: "var(--border-primary)", backgroundColor: "var(--bg-panel-alt)", color: "var(--fg-secondary)" }}>
              {notes}
            </div>
          ) : null}

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button type="button" onClick={openDownload} className="btn btn-primary inline-flex items-center gap-2">
              <Download size={14} /> {t("update:download")}
            </button>
            <button type="button" onClick={onClose} className="btn btn-ghost">
              {t("update:later")}
            </button>
            {onSkip ? (
              <button type="button" onClick={onSkip} className="btn btn-ghost ml-auto text-xs" style={{ color: "var(--fg-muted)" }}>
                {t("update:skip")}
              </button>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}

export function UpdateChecker(): React.ReactElement | null {
  const { fetchWithAuth } = useApiKey();
  const [info, setInfo] = useState<UpdateCheckDto | null>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      const result = await fetchUpdateCheck(fetchWithAuth);
      if (cancelled || !result || !result.has_update) return;
      if (readSkippedVersion() === result.latest) return;
      setInfo(result);
      setOpen(true);
    }, 2500);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [fetchWithAuth]);

  if (!info || !open) return null;

  const skipVersion = () => {
    try { localStorage.setItem(UPDATE_SKIP_VERSION_KEY, info.latest); } catch {}
    setOpen(false);
  };

  return <UpdateDialog info={info} onClose={() => setOpen(false)} onSkip={skipVersion} />;
}
