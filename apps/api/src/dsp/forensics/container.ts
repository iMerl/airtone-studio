/**
 * 容器与来源凭证探测：编码器标记、C2PA/JUMBF 存在性、可选的 SynthID 线索。
 * 只做“存在性”判断，不做签名校验；也不参与声学加权。
 */
import type { ForensicsProvenance } from "@airtone/shared";
import type { FeatureOutput } from "./common";

export interface ContainerProbe {
  format_name?: string | null;
  format_tags?: Record<string, string> | null;
  bit_rate?: number | null;
}

export interface ContainerAnalysis extends FeatureOutput {
  provenance: ForensicsProvenance;
  lossy: boolean;
}

const LOSSY_HINTS = ["mp3", "aac", "m4a", "ogg", "opus", "wma", "vorbis"];

export function isLossyFormat(formatName: string | null | undefined): boolean {
  const f = (formatName ?? "").toLowerCase();
  return LOSSY_HINTS.some(h => f.includes(h));
}

function hasMarker(buf: Buffer | undefined, needles: string[]): boolean {
  if (!buf || buf.length === 0) return false;
  const lower = buf.toString("latin1").toLowerCase();
  return needles.some(n => lower.includes(n));
}

export function analyzeContainer(head: Buffer | undefined, tail: Buffer | undefined, probe: ContainerProbe | null): ContainerAnalysis {
  const tags: Record<string, string> = {};
  const rawTags = probe?.format_tags ?? {};
  for (const [k, v] of Object.entries(rawTags)) {
    if (v == null) continue;
    tags[k.toLowerCase()] = String(v).slice(0, 200);
  }

  const c2pa = hasMarker(head, ["c2pa", "jumbf", "contentcredentials"])
    || hasMarker(tail, ["c2pa", "jumbf", "contentcredentials"]);

  const synthidHint = hasMarker(head, ["synthid"]) || hasMarker(tail, ["synthid"]);

  const lossy = isLossyFormat(probe?.format_name) || isLossyFormat(tags["encoder"]);
  const encoder = tags["encoder"] ?? tags["encoded_by"] ?? null;

  return {
    score: 0,
    detail: c2pa
      ? "检测到 C2PA / JUMBF 来源凭证标记"
      : `未检测到来源凭证${lossy ? " · 输入为有损编码" : ""}`,
    metrics: {
      c2pa,
      lossy,
      encoder: encoder ?? "—",
      format_name: probe?.format_name ?? "—",
      bit_rate: probe?.bit_rate ?? null,
      tag_count: Object.keys(tags).length,
    },
    provenance: {
      c2pa,
      synthid: synthidHint ? "detected" : "unknown",
      encoder,
      format_name: probe?.format_name ?? null,
      tags,
    },
    lossy,
  };
}
