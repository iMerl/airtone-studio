import React, { createContext, useContext, useEffect, useState, useCallback } from "react";
import type { FactorySettings } from "@airtone/shared";

export type ThemeName = "sony-industrial" | "dark" | "light";
export type AccentName = "amber" | "cobalt" | "emerald" | "rose";

interface ThemeCtx {
  theme: ThemeName;
  accent: AccentName;
  setTheme: (t: ThemeName) => void;
  setAccent: (a: AccentName) => void;
  scale: number;
  setScale: (v: number) => void;
}

const Ctx = createContext<ThemeCtx | null>(null);

const LS_KEY = "airtone:theme";

function readLS(): Partial<{ theme: ThemeName; accent: AccentName; scale: number }> {
  try { return JSON.parse(localStorage.getItem(LS_KEY) ?? "{}"); } catch { return {}; }
}
function writeLS(v: any) { try { localStorage.setItem(LS_KEY, JSON.stringify(v)); } catch {} }

export function ThemeProvider({ children }: { children: React.ReactNode }): React.ReactElement {
  const init = readLS();
  const [theme, setThemeSt] = useState<ThemeName>(init.theme ?? "sony-industrial");
  const [accent, setAccentSt] = useState<AccentName>(init.accent ?? "amber");
  const [scale, setScaleSt] = useState<number>(init.scale ?? 1);

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = theme === "sony-industrial" ? "dark" : theme;
    root.dataset.accent = accent;
    root.style.fontSize = `${14 * scale}px`;
    writeLS({ theme, accent, scale });
  }, [theme, accent, scale]);

  const setTheme = useCallback((t: ThemeName) => setThemeSt(t), []);
  const setAccent = useCallback((a: AccentName) => setAccentSt(a), []);
  const setScale = useCallback((v: number) => setScaleSt(Math.max(0.8, Math.min(1.5, v))), []);

  return <Ctx.Provider value={{ theme, accent, setTheme, setAccent, scale, setScale }}>{children}</Ctx.Provider>;
}

export function useTheme(): ThemeCtx {
  const v = useContext(Ctx); if (!v) throw new Error("ThemeProvider missing");
  return v;
}

export type SettingsCtx = {
  settings: FactorySettings | null;
  loading: boolean;
  reload: () => Promise<FactorySettings | null>;
  patch: (p: Partial<FactorySettings>) => Promise<FactorySettings | null>;
};
