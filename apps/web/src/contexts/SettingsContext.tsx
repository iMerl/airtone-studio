import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import type { FactorySettings, SettingsPatchDTO } from "@airtone/shared";
import { FACTORY_SETTINGS_SCHEMA } from "@airtone/shared";

interface CtxShape {
  settings: FactorySettings | null;
  loading: boolean;
  error: string | null;
  reload: () => Promise<FactorySettings | null>;
  patch: (p: Partial<FactorySettings>) => Promise<FactorySettings | null>;
  reset: () => Promise<FactorySettings | null>;
}

const Ctx = createContext<CtxShape | null>(null);

export function SettingsProvider({ children, fetchFn, fetchPatch, fetchReset }: {
  children: React.ReactNode;
  fetchFn?: () => Promise<FactorySettings | null>;
  fetchPatch?: (p: Partial<FactorySettings>) => Promise<FactorySettings | null>;
  fetchReset?: () => Promise<FactorySettings | null>;
}): React.ReactElement {
  const [settings, setSettings] = useState<FactorySettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async (): Promise<FactorySettings | null> => {
    setLoading(true); setError(null);
    try {
      const data = fetchFn ? await fetchFn() : (await (await fetch("/api/settings/")).json());
      const parsed = FACTORY_SETTINGS_SCHEMA.safeParse(data);
      const next = parsed.success ? parsed.data : null;
      setSettings(next); if (!parsed.success) setError(String(parsed.error));
      return next;
    } catch (e: any) { setError(e?.message ?? "load settings failed"); return null; }
    finally { setLoading(false); }
  }, [fetchFn]);

  const patch = useCallback(async (p: Partial<FactorySettings>): Promise<FactorySettings | null> => {
    try {
      const body = fetchPatch ? await fetchPatch(p) : (await (await fetch("/api/settings/", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(p as SettingsPatchDTO) })).json());
      const next = FACTORY_SETTINGS_SCHEMA.safeParse(body);
      if (next.success) setSettings(next.data); else setError(String(next.error));
      return next.success ? next.data : null;
    } catch (e: any) { setError(e?.message ?? "patch failed"); return null; }
  }, [fetchPatch]);

  const reset = useCallback(async (): Promise<FactorySettings | null> => {
    try {
      const body = fetchReset ? await fetchReset() : (await (await fetch("/api/settings/reset", { method: "DELETE" })).json());
      const next = FACTORY_SETTINGS_SCHEMA.safeParse(body);
      if (next.success) setSettings(next.data);
      return next.success ? next.data : null;
    } catch { return null; }
  }, [fetchReset]);

  useEffect(() => { reload(); }, [reload]);

  return <Ctx.Provider value={{ settings, loading, error, reload, patch, reset }}>{children}</Ctx.Provider>;
}

export function useSettings(): CtxShape {
  const v = useContext(Ctx); if (!v) throw new Error("SettingsProvider missing");
  return v;
}
