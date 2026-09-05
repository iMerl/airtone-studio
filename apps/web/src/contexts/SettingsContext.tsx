import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import type { FactorySettings, SettingsPatchDTO } from "@airtone/shared";
import { FACTORY_SETTINGS_SCHEMA, FACTORY_SETTINGS } from "@airtone/shared";
import { useApiKey } from "./ApiKeyContext";

interface CtxShape {
  settings: FactorySettings;
  loading: boolean;
  error: string | null;
  reload: () => Promise<FactorySettings>;
  patch: (p: Partial<FactorySettings>) => Promise<FactorySettings>;
  reset: () => Promise<FactorySettings>;
}

const Ctx = createContext<CtxShape | null>(null);

export function SettingsProvider({ children }: { children: React.ReactNode }): React.ReactElement {
  const { fetchWithAuth } = useApiKey();
  const [settings, setSettings] = useState<FactorySettings>(FACTORY_SETTINGS);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const parsePayload = useCallback((data: any): FactorySettings | null => {
    const parsed = FACTORY_SETTINGS_SCHEMA.safeParse(data);
    return parsed.success ? parsed.data : null;
  }, []);

  const reload = useCallback(async (): Promise<FactorySettings> => {
    setLoading(true); setError(null);
    try {
      const r = await fetchWithAuth("/api/settings");
      let data: any = null;
      if (r.ok) {
        try { data = await r.json(); } catch { data = null; }
      }
      const next = parsePayload(data);
      if (next) {
        setSettings(next);
        return next;
      }
      setSettings(FACTORY_SETTINGS);
      if (!r.ok) setError(`GET /api/settings -> ${r.status}`);
      return FACTORY_SETTINGS;
    } catch (e: any) {
      setError(e?.message ?? "load settings failed");
      setSettings(FACTORY_SETTINGS);
      return FACTORY_SETTINGS;
    } finally {
      setLoading(false);
    }
  }, [fetchWithAuth, parsePayload]);

  const patch = useCallback(async (p: Partial<FactorySettings>): Promise<FactorySettings> => {
    try {
      const r = await fetchWithAuth("/api/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(p as SettingsPatchDTO),
      });
      let body: any = null;
      if (r.ok) try { body = await r.json(); } catch { /* ignore */ }
      const next = parsePayload(body);
      if (next) { setSettings(next); return next; }
      setSettings(prev => FACTORY_SETTINGS_SCHEMA.parse({ ...prev, ...p }));
      return settings;
    } catch (e: any) {
      setError(e?.message ?? "patch failed");
      try {
        setSettings(prev => FACTORY_SETTINGS_SCHEMA.parse({ ...prev, ...p }));
      } catch { /* ignore */ }
      return settings;
    }
  }, [fetchWithAuth, parsePayload, settings]);

  const reset = useCallback(async (): Promise<FactorySettings> => {
    try {
      const r = await fetchWithAuth("/api/settings/reset", { method: "DELETE" });
      let body: any = null;
      if (r.ok) try { body = await r.json(); } catch { /* ignore */ }
      const next = parsePayload(body);
      if (next) { setSettings(next); return next; }
      setSettings(FACTORY_SETTINGS);
      return FACTORY_SETTINGS;
    } catch {
      setSettings(FACTORY_SETTINGS);
      return FACTORY_SETTINGS;
    }
  }, [fetchWithAuth, parsePayload]);

  useEffect(() => { reload(); }, [reload]);

  return <Ctx.Provider value={{ settings, loading, error, reload, patch, reset }}>{children}</Ctx.Provider>;
}

export function useSettings(): CtxShape {
  const v = useContext(Ctx); if (!v) throw new Error("SettingsProvider missing");
  return v;
}
