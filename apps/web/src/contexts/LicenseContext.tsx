import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import {
  CLAIM_BENEFITS_RESPONSE_SCHEMA,
  LICENSE_BENEFITS_DTO_SCHEMA,
  LICENSE_INFO_DTO_SCHEMA,
  type ActivateResponseDto,
  type ClaimBenefitsResponseDto,
  type LicenseBenefitsDto,
  type LicenseInfoDto,
} from "@airtone/shared";
import { useApiKey } from "./ApiKeyContext";

interface CtxShape {
  info: LicenseInfoDto | null;
  benefits: LicenseBenefitsDto | null;
  loading: boolean;
  refresh: () => Promise<LicenseInfoDto | null>;
  refreshBenefits: () => Promise<LicenseBenefitsDto | null>;
  activate: (licenseKey: string) => Promise<{ ok: boolean; error?: string; info?: LicenseInfoDto }>;
  revoke: () => Promise<LicenseInfoDto | null>;
  claimBenefits: () => Promise<{ ok: boolean; error?: string; data?: ClaimBenefitsResponseDto }>;
}

const Ctx = createContext<CtxShape | null>(null);

function fallback(): LicenseInfoDto {
  return LICENSE_INFO_DTO_SCHEMA.parse({
    status: "free",
    machine_id: "000000000000000000000000",
    machine_id_display: "0000-0000-0000-0000-0000-0000",
    activated_at: null,
    license_key_tail: null,
    error: null,
  });
}

const PLACEHOLDER_MACHINE_ID_NORMALIZED = "000000000000000000000000";
const PLACEHOLDER_MACHINE_ID_DISPLAY = "0000-0000-0000-0000-0000-0000";

export function isPlaceholderMachineId(display: string | null | undefined): boolean {
  if (!display) return true;
  return display === PLACEHOLDER_MACHINE_ID_DISPLAY ||
    display.replace(/[^A-F0-9]/g, "") === PLACEHOLDER_MACHINE_ID_NORMALIZED;
}

export function LicenseProvider({ children }: { children: React.ReactNode }): React.ReactElement {
  const { fetchWithAuth } = useApiKey();
  const [info, setInfo] = useState<LicenseInfoDto | null>(null);
  const [benefits, setBenefits] = useState<LicenseBenefitsDto | null>(null);
  const [loading, setLoading] = useState(true);
  const infoRef = useRef<LicenseInfoDto | null>(null);
  infoRef.current = info;

  const refresh = useCallback(async (): Promise<LicenseInfoDto | null> => {
    try {
      const r = await fetchWithAuth("/api/license/info");
      if (!r.ok) return infoRef.current ?? fallback();
      const data = await r.json().catch(() => null);
      const parsed = LICENSE_INFO_DTO_SCHEMA.safeParse(data);
      const next = parsed.success ? parsed.data : infoRef.current ?? fallback();
      setInfo(next);
      return next;
    } catch {
      const next = infoRef.current ?? fallback();
      setInfo(next);
      return next;
    } finally {
      setLoading(false);
    }
  }, [fetchWithAuth]);

  const refreshBenefits = useCallback(async (): Promise<LicenseBenefitsDto | null> => {
    try {
      const r = await fetchWithAuth("/api/license/benefits");
      if (!r.ok) return null;
      const data = await r.json().catch(() => null);
      const parsed = LICENSE_BENEFITS_DTO_SCHEMA.safeParse(data);
      if (parsed.success) {
        setBenefits(parsed.data);
        return parsed.data;
      }
      return null;
    } catch {
      return null;
    }
  }, [fetchWithAuth]);

  const activate = useCallback(
    async (licenseKey: string): Promise<{ ok: boolean; error?: string; info?: LicenseInfoDto }> => {
      try {
        const r = await fetchWithAuth("/api/license/activate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ license_key: licenseKey }),
        });
        const json = await r.json().catch(() => ({})) as ActivateResponseDto;
        if (r.ok && json.ok && json.info) {
          const parsed = LICENSE_INFO_DTO_SCHEMA.safeParse(json.info);
          const next = parsed.success ? parsed.data : json.info as LicenseInfoDto;
          setInfo(next);
          void refreshBenefits();
          return { ok: true, info: next };
        }
        return { ok: false, error: (json as any)?.error ?? "ACTIVATE_FAILED" };
      } catch (e: any) {
        return { ok: false, error: e?.message ?? "ACTIVATE_NETWORK_ERROR" };
      }
    },
    [fetchWithAuth, refreshBenefits],
  );

  const revoke = useCallback(async (): Promise<LicenseInfoDto | null> => {
    try {
      const r = await fetchWithAuth("/api/license/revoke", { method: "POST" });
      if (r.ok) {
        const data = await r.json().catch(() => null);
        const parsed = LICENSE_INFO_DTO_SCHEMA.safeParse((data as any)?.info);
        if (parsed.success) {
          setInfo(parsed.data);
          void refreshBenefits();
          return parsed.data;
        }
      }
    } catch {}
    return refresh();
  }, [fetchWithAuth, refresh, refreshBenefits]);

  const claimBenefits = useCallback(async (): Promise<{ ok: boolean; error?: string; data?: ClaimBenefitsResponseDto }> => {
    try {
      const r = await fetchWithAuth("/api/license/benefits/claim", { method: "POST" });
      const json = await r.json().catch(() => null);
      if (!r.ok) {
        return { ok: false, error: (json as any)?.error ?? "CLAIM_FAILED" };
      }
      const parsed = CLAIM_BENEFITS_RESPONSE_SCHEMA.safeParse(json);
      if (!parsed.success) return { ok: false, error: "CLAIM_BAD_RESPONSE" };
      void refreshBenefits();
      return { ok: true, data: parsed.data };
    } catch (e: any) {
      return { ok: false, error: e?.message ?? "CLAIM_NETWORK_ERROR" };
    }
  }, [fetchWithAuth, refreshBenefits]);

  useEffect(() => {
    void refresh().then(() => { void refreshBenefits(); });
  }, [refresh, refreshBenefits]);

  const value = useMemo<CtxShape>(
    () => ({ info, benefits, loading, refresh, refreshBenefits, activate, revoke, claimBenefits }),
    [info, benefits, loading, refresh, refreshBenefits, activate, revoke, claimBenefits],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useLicense(): CtxShape {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useLicense must be used inside <LicenseProvider>");
  return ctx;
}
