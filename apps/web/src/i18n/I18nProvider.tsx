import React, { useEffect } from "react";
import { useSettings } from "@/contexts/SettingsContext";
import i18n, { DEFAULT_LANGUAGE, type UiLanguage, loadBundleLanguage } from "@/i18n";
import type { FactorySettings } from "@airtone/shared";

const SUPPORTED: readonly UiLanguage[] = ["zh", "en", "ja"] as const;

function normalize(value: unknown): UiLanguage {
  if (typeof value === "string" && (SUPPORTED as readonly string[]).includes(value)) {
    return value as UiLanguage;
  }
  return DEFAULT_LANGUAGE;
}

export function I18nProvider({ children }: { children: React.ReactNode }): React.ReactElement {
  const { settings, loading } = useSettings();

  useEffect(() => {
    if (loading) return;
    const target = normalize((settings as FactorySettings)?.language) ;
    if (target === i18n.language) return;
    let cancelled = false;
    void (async () => {
      await loadBundleLanguage(target);
      if (cancelled) return;
      await i18n.changeLanguage(target);
      try {
        if (typeof document !== "undefined" && document?.documentElement) {
          document.documentElement.setAttribute("lang", target);
        }
      } catch {}
    })();
    return () => {
      cancelled = true;
    };
  }, [settings, loading]);

  return <>{children}</>;
}

export function useUiLanguage(): UiLanguage {
  const { settings } = useSettings();
  return normalize((settings as FactorySettings)?.language);
}
