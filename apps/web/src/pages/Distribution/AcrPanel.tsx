import React from "react";
import { AlertCircle, FileText } from "lucide-react";
import type { ReleaseProgressAcrDto, ReleaseProgressAcrMatchDto, ReleaseProgressAcrTrackDto } from "@airtone/shared";

type Tr = (k: string, o?: any) => string;

const REJECTED_STATUS = ["rejected", "denied", "reject"];

interface AcrPanelProps {
  acr: ReleaseProgressAcrDto;
  tr: Tr;
  /** 本地表单里的版权声明值（上游 sync-status 不含 content_declaration 时兜底）。 */
  declarationFallback?: number | null;
  /** 上游 review_notes.reason（如存在）。 */
  reason?: string | null;
}

/** ACR 有扫描结果、告警或命中时展示。 */
export function hasAcrContent(acr: ReleaseProgressAcrDto | null | undefined): boolean {
  return !!acr && (acr.alert || acr.scan_id != null || acr.tracks.length > 0);
}

/** ACR（音频内容识别）告警/声明详情，展示口径对齐 Workplace 的 release builder / admin 详情。 */
export function AcrPanel({ acr, tr, declarationFallback, reason }: AcrPanelProps): React.ReactElement {
  const declaration = acr.declaration ?? declarationFallback ?? null;
  const status = (acr.declaration_status ?? "").toLowerCase();
  const rejected = REJECTED_STATUS.includes(status);
  const declared = !rejected && declaration != null && declaration >= 1 && declaration <= 6;
  const alerting = acr.alert || acr.tracks.some(t => t.alert);
  // 仍有告警时保持红色告警态；告警已解除且存在声明时才显示「已声明」。
  const resolved = declared && !alerting;
  const tone = resolved ? "#f59e0b" : alerting ? "#ef4444" : "#22d3ee";
  const alertTracks = acr.tracks.filter(t => t.alert);
  const title = rejected
    ? tr("acr.rejected")
    : resolved
      ? tr("acr.declared")
      : alerting
        ? tr("acr.title")
        : tr("acr.scan_title");

  return (
    <div
      className="space-y-3 rounded-md border px-4 py-3"
      style={{
        borderColor: `${tone}66`,
        backgroundColor: resolved ? "rgba(245,158,11,0.06)" : alerting ? "rgba(239,68,68,0.06)" : "rgba(34,211,238,0.05)",
      }}
    >
      <div className="flex flex-wrap items-center gap-2">
        <AlertCircle size={14} style={{ color: tone }} className="shrink-0" />
        <span className="font-mono text-[10px] uppercase tracking-widest" style={{ color: tone }}>{title}</span>
        {alertTracks.length > 0 ? (
          <span className="chip font-mono" style={{ color: "#f87171", borderColor: "rgba(248,113,113,0.5)" }}>
            {tr("acr.alert_tracks", { count: alertTracks.length })}
          </span>
        ) : null}
        {acr.scan_id != null ? (
          <span className="ml-auto font-mono text-[10px]" style={{ color: "var(--fg-muted)" }}>
            {tr("acr.scan", { id: acr.scan_id })}
          </span>
        ) : null}
      </div>

      {acr.scan_created || acr.scan_modified ? (
        <div className="flex flex-wrap gap-x-4 gap-y-0.5 font-mono text-[10px]" style={{ color: "var(--fg-muted)" }}>
          {acr.scan_created ? <span>{tr("acr.scan_created")} <span style={{ color: "var(--fg-secondary)" }}>{formatDateTime(acr.scan_created)}</span></span> : null}
          {acr.scan_modified ? <span>{tr("acr.scan_modified")} <span style={{ color: "var(--fg-secondary)" }}>{formatDateTime(acr.scan_modified)}</span></span> : null}
        </div>
      ) : null}

      {reason ? (
        <div className="text-xs leading-relaxed" style={{ color: "#fca5a5" }}>{reason}</div>
      ) : null}

      {declaration != null && declaration >= 1 && declaration <= 6 ? (
        <div className="space-y-1 rounded border px-2.5 py-2" style={{ borderColor: "var(--border-primary)", backgroundColor: "var(--bg-tertiary)" }}>
          <div className="flex flex-wrap items-center gap-2">
            <span className="label-mono">{tr("acr.declaration")}</span>
            <span className="chip font-mono" style={{ color: "#f59e0b", borderColor: "rgba(245,158,11,0.5)" }}>
              {declarationLabel(tr, declaration)}
            </span>
            <span className="chip font-mono" style={statusChipStyle(status || (resolved ? "pending" : status))}>
              {declarationStatusLabel(tr, status || (resolved ? "pending" : status))}
            </span>
            {resolved ? (
              <span className="text-xs" style={{ color: "var(--fg-secondary)" }}>{tr("acr.under_review")}</span>
            ) : null}
          </div>
          <DeclarationMessage acr={acr} tr={tr} />
        </div>
      ) : null}

      <div className="space-y-2">
        <div className="label-mono">{tr("acr.matches_heading")}</div>
        {acr.tracks.length === 0 ? (
          <div className="text-xs" style={{ color: "var(--fg-muted)" }}>{tr("acr.no_tracks")}</div>
        ) : acr.tracks.map((track, i) => <TrackRow key={`${track.source}:${track.track_id ?? i}`} track={track} tr={tr} />)}
      </div>

      {alerting ? (
        <div className="text-xs leading-relaxed" style={{ color: "#f59e0b" }}>{tr("builder.metadata.acr_guidance")}</div>
      ) : null}
    </div>
  );
}

function DeclarationMessage({ acr, tr }: { acr: ReleaseProgressAcrDto; tr: Tr }): React.ReactElement | null {
  const hasLinks = Boolean(acr.declaration_license || acr.declaration_proof);
  if (!acr.declaration_message && !acr.declaration_description && !hasLinks) return null;
  return (
    <div className="space-y-1">
      {acr.declaration_description ? (
        <div className="text-xs leading-relaxed" style={{ color: "var(--fg-secondary)" }}>{acr.declaration_description}</div>
      ) : null}
      {acr.declaration_message ? (
        <div className="text-xs leading-relaxed" style={{ color: "#fcd34d" }}>
          <span className="label-mono mr-2">{tr("acr.admin_message")}</span>
          {acr.declaration_message}
        </div>
      ) : null}
      {hasLinks ? (
        <div className="flex flex-wrap gap-3">
          {acr.declaration_license ? (
            <a href={acr.declaration_license} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs underline underline-offset-2" style={{ color: "#f59e0b" }}>
              <FileText size={12} /> {tr("acr.license")}
            </a>
          ) : null}
          {acr.declaration_proof ? (
            <a href={acr.declaration_proof} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs underline underline-offset-2" style={{ color: "#f59e0b" }}>
              <FileText size={12} /> {tr("acr.proof")}
            </a>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function TrackRow({ track, tr }: { track: ReleaseProgressAcrTrackDto; tr: Tr }): React.ReactElement {
  return (
    <div className="overflow-hidden rounded border" style={{ borderColor: "var(--border-primary)" }}>
      <div className="flex flex-wrap items-center gap-2 border-b px-2.5 py-1.5" style={{ borderColor: "var(--border-primary)", backgroundColor: "var(--bg-tertiary)" }}>
        <span className="truncate text-xs font-medium" style={{ color: "var(--fg-primary)" }}>
          {track.title || (track.track_id != null ? `#${track.track_id}` : "—")}
        </span>
        <span className="chip font-mono" style={sourceChipStyle(track.source)}>{sourceLabel(tr, track.source)}</span>
        <span className="chip ml-auto font-mono" style={track.alert
          ? { color: "#f87171", borderColor: "rgba(248,113,113,0.5)" }
          : { color: "var(--success)", borderColor: "rgba(34,197,94,0.5)" }}>
          {track.alert ? tr("acr.match") : tr("acr.no_match_badge")}
        </span>
        <span className="font-mono text-[10px]" style={{ color: "var(--fg-muted)" }}>
          {tr("acr.matches", { count: track.match_count })}
        </span>
      </div>
      <div className="space-y-1.5 p-2">
        {track.matches.length === 0 ? (
          <div className="text-xs" style={{ color: "var(--fg-muted)" }}>{tr("acr.no_match")}</div>
        ) : track.matches.map((m, i) => <MatchRow key={i} match={m} tr={tr} />)}
        {track.match_count > track.matches.length ? (
          <div className="font-mono text-[10px]" style={{ color: "var(--fg-muted)" }}>
            {tr("acr.more", { count: track.match_count - track.matches.length })}
          </div>
        ) : null}
      </div>
    </div>
  );
}

function MatchRow({ match, tr }: { match: ReleaseProgressAcrMatchDto; tr: Tr }): React.ReactElement {
  const hasRange = Boolean(match.ref_ms || match.sample_ms || match.type || match.played_ms != null || match.acrid);
  return (
    <div className="flex items-start gap-2.5 rounded border px-2.5 py-2" style={{ borderColor: "var(--border-primary)", backgroundColor: "var(--bg-primary)" }}>
      {match.cover_art ? (
        <img
          src={match.cover_art}
          alt=""
          loading="lazy"
          className="h-12 w-12 shrink-0 rounded border object-cover"
          style={{ borderColor: "var(--border-primary)" }}
          onError={e => { e.currentTarget.style.display = "none"; }}
        />
      ) : null}
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-medium" style={{ color: "var(--fg-primary)" }}>{match.title || "—"}</span>
          {match.artist ? <span className="text-xs" style={{ color: "#22d3ee" }}>— {match.artist}</span> : null}
          <span className="chip font-mono" style={kindChipStyle(match.kind)}>{kindLabel(tr, match.kind)}</span>
          {match.score != null ? (
            <span className="chip font-mono" style={{ color: "#f59e0b", borderColor: "rgba(245,158,11,0.5)" }}>
              {tr("acr.score", { score: match.score })}
            </span>
          ) : null}
        </div>
        <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 font-mono text-[10px]" style={{ color: "var(--fg-muted)" }}>
          {match.isrc ? (
            <span>
              ISRC{" "}
              <a href={spotifySearchUrl(match.isrc)} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2" style={{ color: "#22d3ee" }}>
                {match.isrc}
              </a>
            </span>
          ) : null}
          {match.album ? <span>{tr("acr.album")} <span style={{ color: "var(--fg-secondary)" }}>{match.album}</span></span> : null}
          {match.label ? <span>{tr("acr.label")} <span style={{ color: "var(--fg-secondary)" }}>{match.label}</span></span> : null}
          {match.genre ? <span>{tr("acr.genre")} <span style={{ color: "var(--fg-secondary)" }}>{match.genre}</span></span> : null}
          {match.year ? <span>{tr("acr.year")} <span style={{ color: "var(--fg-secondary)" }}>{match.year}</span></span> : null}
        </div>
        {hasRange ? (
          <div className="mt-0.5 flex flex-wrap gap-x-3 gap-y-0.5 font-mono text-[10px]" style={{ color: "var(--fg-muted)" }}>
            {match.ref_ms ? <span>{tr("acr.ref")} <span style={{ color: "var(--fg-secondary)" }}>{formatRange(match.ref_ms)}</span></span> : null}
            {match.sample_ms ? <span>{tr("acr.sample")} <span style={{ color: "var(--fg-secondary)" }}>{formatRange(match.sample_ms)}</span></span> : null}
            {match.type ? <span>{tr("acr.type")} <span style={{ color: "var(--fg-secondary)" }}>{match.type.toUpperCase()}</span></span> : null}
            {match.played_ms != null ? <span>{tr("acr.played")} <span style={{ color: "var(--fg-secondary)" }}>{formatMs(match.played_ms)}</span></span> : null}
            {match.acrid ? <span>ACRID <span className="select-all" style={{ color: "var(--fg-secondary)" }}>{match.acrid}</span></span> : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}

function declarationLabel(tr: Tr, declaration: number | null): string {
  if (declaration == null || declaration < 1 || declaration > 6) return "—";
  const key = `builder.metadata.declaration_${declaration}`;
  const v = tr(key);
  return v === key ? `#${declaration}` : v;
}

function declarationStatusLabel(tr: Tr, status: string): string {
  if (!status) return tr("acr.status.none");
  const key = `acr.status.${status}`;
  const v = tr(key);
  return v === key ? status : v;
}

function statusChipStyle(status: string): React.CSSProperties {
  if (["accepted", "approved", "accept"].includes(status)) return { color: "var(--success)", borderColor: "rgba(34,197,94,0.5)" };
  if (REJECTED_STATUS.includes(status)) return { color: "#f87171", borderColor: "rgba(248,113,113,0.5)" };
  return { color: "#f59e0b", borderColor: "rgba(245,158,11,0.5)" };
}

function sourceLabel(tr: Tr, source: string): string {
  if (source === "source_1") return tr("acr.source_1");
  if (source === "source_2") return tr("acr.source_2");
  return source || "—";
}

function sourceChipStyle(source: string): React.CSSProperties {
  if (source === "source_2") return { color: "#c084fc", borderColor: "rgba(192,132,252,0.5)" };
  return { color: "#22d3ee", borderColor: "rgba(34,211,238,0.5)" };
}

function kindLabel(tr: Tr, kind: string): string {
  if (kind === "music") return tr("acr.kind_music");
  if (kind === "cover") return tr("acr.kind_cover");
  return tr("acr.kind_match");
}

function kindChipStyle(kind: string): React.CSSProperties {
  if (kind === "music") return { color: "#22d3ee", borderColor: "rgba(34,211,238,0.5)" };
  if (kind === "cover") return { color: "#c084fc", borderColor: "rgba(192,132,252,0.5)" };
  return { color: "var(--fg-secondary)", borderColor: "var(--border-primary)" };
}

function spotifySearchUrl(isrc: string): string {
  return `https://open.spotify.com/search/${encodeURIComponent(isrc.trim())}`;
}

function formatMs(ms: number | null): string {
  if (ms == null || !Number.isFinite(ms)) return "—";
  const total = Math.max(0, Math.round(ms / 1000));
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}

function formatDateTime(value: string | null): string {
  if (!value) return "—";
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? value : d.toLocaleString();
}

function formatRange(range: Array<number | null>): string {
  return `${formatMs(range[0] ?? null)}–${formatMs(range[1] ?? null)}`;
}
