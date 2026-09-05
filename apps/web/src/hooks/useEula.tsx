import React, { useCallback, useEffect, useState } from "react";
import { EULA_LOCAL_KEY, EULA_VERSION } from "../constants/eula";

export interface EulaAcceptance {
  version: string;
  acceptedAt: number;
  signature: string;
}

export function isAcceptanceValid(raw: any): raw is EulaAcceptance {
  return (
    raw &&
    typeof raw === "object" &&
    typeof raw.version === "string" &&
    typeof raw.acceptedAt === "number" &&
    raw.signature === "IMERL"
  );
}

function readAcceptance(): EulaAcceptance | null {
  if (typeof localStorage === "undefined") return null;
  try {
    const raw = JSON.parse(localStorage.getItem(EULA_LOCAL_KEY) ?? "null");
    return isAcceptanceValid(raw) ? raw : null;
  } catch {
    return null;
  }
}

function writeAcceptance(a: EulaAcceptance): void {
  if (typeof localStorage === "undefined") return;
  try {
    localStorage.setItem(EULA_LOCAL_KEY, JSON.stringify(a));
  } catch { /* ignore */ }
}

function clearAcceptance(): void {
  if (typeof localStorage === "undefined") return;
  try {
    localStorage.removeItem(EULA_LOCAL_KEY);
  } catch { /* ignore */ }
}

interface Ctx {
  version: string;
  acceptance: EulaAcceptance | null;
  accepted: boolean;
  accept: () => EulaAcceptance;
  revoke: (reload?: boolean) => void;
  reset: () => void;
}

const Ctx = React.createContext<Ctx | null>(null);

export function EulaProvider({ children }: { children: React.ReactNode }): React.ReactElement {
  const [acceptance, setAcceptance] = useState<EulaAcceptance | null>(() => readAcceptance());

  const accepted = acceptance?.version === EULA_VERSION;

  const accept = useCallback((): EulaAcceptance => {
    const next: EulaAcceptance = {
      version: EULA_VERSION,
      acceptedAt: Date.now(),
      signature: "IMERL",
    };
    writeAcceptance(next);
    setAcceptance(next);
    return next;
  }, []);

  const revoke = useCallback((reload = true): void => {
    clearAcceptance();
    setAcceptance(null);
    if (reload && typeof location !== "undefined") {
      try { location.reload(); } catch { /* ignore */ }
    }
  }, []);

  const reset = useCallback((): void => {
    clearAcceptance();
    setAcceptance(null);
  }, []);

  useEffect(() => {
    setAcceptance(readAcceptance());
  }, []);

  return (
    <Ctx.Provider value={{ version: EULA_VERSION, acceptance, accepted, accept, revoke, reset }}>
      {children}
    </Ctx.Provider>
  );
}

export function useEula(): Ctx {
  const v = React.useContext(Ctx);
  if (!v) throw new Error("EulaProvider missing");
  return v;
}
