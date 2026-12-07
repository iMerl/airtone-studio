import { useEffect, useRef, useState } from "react";
import type { ReleaseAcrViewDto, ReleaseSyncStatusDto } from "@airtone/shared";

/** 拉取 ACR 全量明细 + sync-status 中的 review reason（对齐 Workplace builder 告警块）。 */
export function useAcrSync(
  loadAcr: () => Promise<ReleaseAcrViewDto | null>,
  loadSync: () => Promise<ReleaseSyncStatusDto>,
): { view: ReleaseAcrViewDto | null; reason: string | null } {
  const [view, setView] = useState<ReleaseAcrViewDto | null>(null);
  const [reason, setReason] = useState<string | null>(null);
  const acrRef = useRef(loadAcr);
  const syncRef = useRef(loadSync);
  acrRef.current = loadAcr;
  syncRef.current = loadSync;
  useEffect(() => {
    let alive = true;
    void acrRef.current()
      .then(v => { if (alive) setView(v); })
      .catch(() => { if (alive) setView(null); });
    void syncRef.current()
      .then(s => {
        if (!alive) return;
        const r = s.review_notes.reason;
        setReason(typeof r === "string" ? r : null);
      })
      .catch(() => { if (alive) setReason(null); });
    return () => { alive = false; };
  }, []);
  return { view, reason };
}
