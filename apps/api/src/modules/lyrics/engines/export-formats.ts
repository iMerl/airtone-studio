import * as fs from "fs/promises";
import * as fsSync from "fs";
import * as path from "path";
import {
  LYRICS_OUTPUT_FORMAT,
  type LyricsOutputFormat,
  type LyricsResult,
  type LyricsSegment,
} from "@airtone/shared";

/* ==========================================================
   5 种字幕/歌词格式的纯函数（UTF-8 BOM，避免剪映/QQ音乐/记事本乱码）
   顺序：lrc（百分之一秒）| srt（HH:MM:SS,mmm）| vtt（HH:MM:SS.mmm）| json | txt
========================================================== */

const BOM = "\uFEFF";

export interface ExportOptions {
  outputDir: string;
  taskTitle: string;
  formats: readonly LyricsOutputFormat[];
  /** 用于将 absPath 反推成 /static/ 相对路径（settings 的导出根目录） */
  exportRootAbs: string;
  ws?: string;
  /** 同时写入 lyrics_result_original.json 备份（true=第一次导出才写） */
  backupOriginalAsJson?: boolean;
}

/** 5 种纯文本格式，写磁盘，返回 outputs 对象（相对 /static/ 路径） */
export async function exportLyricsAllFormats(result: LyricsResult, opts: ExportOptions): Promise<Record<string, string>> {
  const { outputDir, taskTitle, formats } = opts;
  await fs.mkdir(outputDir, { recursive: true });
  const cleanName = sanitize(taskTitle || "lyrics");
  const outputs: Record<string, string> = {};
  for (const fmt of formats) {
    if (!(LYRICS_OUTPUT_FORMAT as readonly string[]).includes(fmt)) continue;
    const filename = `${cleanName}_lyrics.${fmt}`;
    const abs = path.join(outputDir, filename);
    const content = BOM + formatBy(fmt, result, cleanName);
    await fs.writeFile(abs, content, "utf8");
    const rel = toStaticRel(abs, opts);
    outputs[`lyrics_${fmt}`] = rel;
  }
  if (opts.backupOriginalAsJson) {
    const abs = path.join(outputDir, "lyrics_result_original.json");
    if (!fsSync.existsSync(abs)) await fs.writeFile(abs, JSON.stringify(result, null, 2), "utf8");
  }
  return outputs;
}

export function formatBy(fmt: LyricsOutputFormat, result: LyricsResult, title = "lyrics"): string {
  switch (fmt) {
    case "lrc":  return renderLrc(result, title);
    case "srt":  return renderSrt(result);
    case "vtt":  return renderVtt(result);
    case "json": return JSON.stringify(result, null, 2);
    case "txt":  return renderTxt(result);
    default:     return "";
  }
}

/* --------- 各格式实现 --------- */

function renderLrc(r: LyricsResult, title: string): string {
  const lines: string[] = [];
  lines.push(`[ti:${title}]`);
  lines.push(`[ar:AirTone Studio Whisper]`);
  lines.push(`[length:${fmtLrcTime(Math.max(0, r.segments.at(-1)?.end ?? 0))}]`);
  for (const s of r.segments) {
    const seg = sanitizeSegForLyrics(s);
    const t = fmtLrcTime(s.start);
    lines.push(`[${t}]${seg.text}`);
  }
  return lines.join("\n") + "\n";
}

function renderSrt(r: LyricsResult): string {
  const lines: string[] = [];
  r.segments.forEach((s, i) => {
    lines.push(String(i + 1));
    lines.push(`${fmtSrtVtt(s.start, ",")} --> ${fmtSrtVtt(s.end, ",")}`);
    lines.push(s.text.trim() || " ");
    lines.push("");
  });
  return lines.join("\n");
}

function renderVtt(r: LyricsResult): string {
  const lines: string[] = ["WEBVTT", ""];
  r.segments.forEach((s, i) => {
    lines.push(String(i + 1));
    lines.push(`${fmtSrtVtt(s.start, ".")} --> ${fmtSrtVtt(s.end, ".")}`);
    lines.push(s.text.trim() || " ");
    lines.push("");
  });
  return lines.join("\n");
}

function renderTxt(r: LyricsResult): string {
  return r.segments.map(s => `${s.text.trim()}`).join("\n") + (r.segments.length ? "\n" : "");
}

/* --------- helpers --------- */

function pad2(n: number) { return n.toString().padStart(2, "0"); }
function pad3(n: number) { return n.toString().padStart(3, "0"); }

/** LRC 时间戳 mm:ss.cc，cc = 百分之一秒 */
function fmtLrcTime(t: number): string {
  const t0 = Math.max(0, Number(t));
  const m = Math.floor(t0 / 60);
  const s = Math.floor(t0 % 60);
  const cs = Math.floor((t0 - Math.floor(t0)) * 100);
  return `${pad2(m)}:${pad2(s)}.${pad2(cs)}`;
}

/** SRT/VTT HH:MM:SS.xxx （SRT 用 "," 作小数点，VTT 用 "."） */
function fmtSrtVtt(t: number, dot: "," | "."): string {
  const t0 = Math.max(0, Number(t));
  const h = Math.floor(t0 / 3600);
  const m = Math.floor((t0 % 3600) / 60);
  const s = Math.floor(t0 % 60);
  const ms = Math.floor((t0 - Math.floor(t0)) * 1000);
  return `${pad2(h)}:${pad2(m)}:${pad2(s)}${dot}${pad3(ms)}`;
}

function sanitizeFilename2(name: string): string {
  return name.replace(/[<>:"/\\|?*\u0000-\u001f]/g, "_").slice(0, 120) || "lyrics";
}
const sanitize = sanitizeFilename2;

function sanitizeSegForLyrics(s: LyricsSegment): LyricsSegment {
  return { ...s, text: String(s.text || "").replace(/[\r\n\t]/g, " ") };
}

/** 将 abs 磁盘路径转换为前端可访问的 /static/<相对路径> URL 段 */
function toStaticRel(abs: string, opts: Pick<ExportOptions, "exportRootAbs" | "ws">): string {
  let root = path.resolve(opts.exportRootAbs || process.cwd());
  const a = path.resolve(abs);
  if (!a.startsWith(root) && opts.ws) {
    const fallback = path.join(opts.ws, "workspace", "exports");
    if (a.startsWith(fallback)) root = fallback;
  }
  let rel = a.startsWith(root) ? a.slice(root.length) : path.basename(a);
  if (rel.startsWith(path.sep)) rel = rel.slice(1);
  const url = rel.split(path.sep).map(encodeURIComponent).join("/");
  return `/static/${url}`;
}
