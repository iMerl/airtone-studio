import React, { createContext, useCallback, useContext, useState } from "react";

interface CtxShape {
  apiKey: string;
  setApiKey: (k: string) => void;
  needKey: boolean;
  setNeedKey: (b: boolean) => void;
  fetchWithAuth: (url: string, init?: RequestInit) => Promise<Response>;
  promptOpen: boolean;
  setPromptOpen: (b: boolean) => void;
}

const Ctx = createContext<CtxShape | null>(null);
const LS_KEY = "airtone:api_key";

export function ApiKeyProvider({ children }: { children: React.ReactNode }): React.ReactElement {
  const [apiKey, setApiKeySt] = useState<string>(() => (typeof localStorage !== "undefined" ? localStorage.getItem(LS_KEY) ?? "" : ""));
  const [needKey, setNeedKey] = useState(false);
  const [promptOpen, setPromptOpen] = useState(false);

  const setApiKey = useCallback((k: string) => {
    setApiKeySt(k);
    try { if (!k) localStorage.removeItem(LS_KEY); else localStorage.setItem(LS_KEY, k); } catch {}
  }, []);

  const fetchWithAuth = useCallback(async (url: string, init: RequestInit = {}): Promise<Response> => {
    const h = new Headers(init.headers as any ?? {});
    if (!h.has("X-API-KEY") && apiKey) h.set("X-API-KEY", apiKey);
    const r = await fetch(url, { ...init, headers: h });
    if (r.status === 401 || r.status === 403) {
      setNeedKey(true); setPromptOpen(true);
    }
    return r;
  }, [apiKey]);

  return <Ctx.Provider value={{ apiKey, setApiKey, needKey, setNeedKey, fetchWithAuth, promptOpen, setPromptOpen }}>{children}</Ctx.Provider>;
}

export function useApiKey(): CtxShape {
  const v = useContext(Ctx); if (!v) throw new Error("ApiKeyProvider missing");
  return v;
}
