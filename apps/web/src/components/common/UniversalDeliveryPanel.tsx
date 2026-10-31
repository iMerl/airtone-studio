import React from "react";
import { MASTERING_PLAYBACK_PROFILES, UNIVERSAL_MASTER_SPEC } from "@airtone/shared";
import { cn } from "@/lib/utils";

/**
 * 通用单版交付面板：一次导出（44.1kHz / 16-bit WAV）同时满足所有主流平台。
 * 不再提供“按平台切换响度”，因为单版无法同时是 -14 和 -16 LUFS。
 */
export function UniversalDeliveryPanel({ className }: { className?: string }): React.ReactElement {
  const spec = UNIVERSAL_MASTER_SPEC;
  const chips = [
    { k: "SAMPLE RATE", v: `${(spec.sample_rate / 1000).toFixed(1)} kHz` },
    { k: "BIT DEPTH", v: `${spec.bit_depth}-bit · TPDF dither` },
    { k: "INTEGRATED", v: `${spec.target_lufs.toFixed(1)} LUFS` },
    { k: "TRUE PEAK", v: `${spec.ceiling_db.toFixed(1)} dBTP` },
    { k: "DYNAMIC RANGE", v: `LRA ≤ ${spec.max_lra_lu} LU` },
  ];

  return (
    <div className={cn("panel p-4", className)}>
      <div className="flex items-end justify-between mb-3">
        <div>
          <div className="label-mono">UNIVERSAL DELIVERY · 通用单版交付</div>
          <div className="text-sm mt-0.5" style={{ color: "var(--fg-secondary)" }}>
            一次导出服务所有主流平台：平台只做衰减归一，不会提升响度
          </div>
        </div>
        <div className="font-mono text-[10px] uppercase tracking-widest" style={{ color: "var(--fg-muted)" }}>
          SINGLE MASTER
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
        {chips.map((c) => (
          <div key={c.k} className="rounded-md border p-3" style={{ borderColor: "var(--border-primary)", backgroundColor: "var(--bg-secondary)" }}>
            <div className="font-mono text-[9px] uppercase tracking-widest" style={{ color: "var(--fg-muted)" }}>{c.k}</div>
            <div className="mt-1 font-mono text-[12px]" style={{ color: "var(--fg-primary)" }}>{c.v}</div>
          </div>
        ))}
      </div>

      <div className="mt-3 overflow-hidden rounded-md border" style={{ borderColor: "var(--border-primary)" }}>
        <div className="grid grid-cols-4 py-1.5 text-center font-mono text-[9px] uppercase tracking-widest"
          style={{ backgroundColor: "var(--bg-tertiary)", color: "var(--fg-muted)" }}>
          <span className="text-left pl-3">PLATFORM</span>
          <span>NORMALIZE</span>
          <span>ON PLAYBACK</span>
          <span>CODEC</span>
        </div>
        {MASTERING_PLAYBACK_PROFILES.map((p) => {
          const delta = p.normalization_lufs - spec.target_lufs;
          return (
            <div key={p.key} className="grid grid-cols-4 items-center py-1.5 font-mono text-[10px]"
              style={{ borderTop: "1px solid var(--border-primary)", color: "var(--fg-secondary)" }}>
              <span className="text-left pl-3" style={{ color: "var(--fg-primary)" }}>{p.name}</span>
              <span className="text-center">{p.normalization_lufs.toFixed(0)} LUFS</span>
              <span className="text-center" style={{ color: "var(--accent)" }}>{delta === 0 ? "±0.0 dB" : `${delta.toFixed(1)} dB`}</span>
              <span className="text-center" style={{ color: "var(--fg-muted)" }}>{p.codec}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
