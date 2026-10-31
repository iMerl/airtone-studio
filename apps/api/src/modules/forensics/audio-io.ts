/**
 * 取证 / 净化处理器共用的音频 I/O：探测、转码、容器首尾读取、静态 URL 映射。
 */
import * as fs from "fs/promises";
import * as fsSync from "fs";
import * as path from "path";
import ffmpegMaker = require("fluent-ffmpeg");
import type { FfmpegCommand } from "fluent-ffmpeg";
import { readWav } from "../../dsp/wav";
import type { ContainerProbe } from "../../dsp/forensics/container";

export function isWavFile(file: string): boolean {
  try {
    const fd = fsSync.openSync(file, "r");
    const buf = Buffer.alloc(12);
    fsSync.readSync(fd, buf, 0, 12, 0);
    fsSync.closeSync(fd);
    return buf.toString("ascii", 0, 4) === "RIFF" && buf.toString("ascii", 8, 12) === "WAVE";
  } catch {
    return false;
  }
}

export async function ensureWav(file: string, tmpDir: string, ffmpegPath: string): Promise<string> {
  if (isWavFile(file)) return file;
  await fs.mkdir(tmpDir, { recursive: true });
  const out = path.join(tmpDir, "input.wav");
  await new Promise<void>((resolve, reject) => {
    const cmd = ffmpegMaker(file) as FfmpegCommand;
    if (ffmpegPath) cmd.setFfmpegPath(ffmpegPath);
    cmd
      .audioCodec("pcm_s24le")
      .outputOptions(["-map", "0:a"])
      .on("error", (e: any) => reject(new Error(`decode failed: ${e?.message ?? String(e)}`)))
      .on("end", () => resolve())
      .save(out);
  });
  return out;
}

export async function probeMedia(file: string, ffprobePath: string): Promise<ContainerProbe & { duration_sec: number | null }> {
  return new Promise((resolve) => {
    const cmd = ffmpegMaker(file) as FfmpegCommand;
    if (ffprobePath) cmd.setFfprobePath(ffprobePath);
    cmd.ffprobe((err: any, data: any) => {
      if (err) return resolve({ duration_sec: null, format_name: null, format_tags: null, bit_rate: null });
      const format = data?.format ?? {};
      const duration = Number(format.duration);
      resolve({
        duration_sec: Number.isFinite(duration) ? duration : null,
        format_name: format.format_name ?? null,
        format_tags: format.tags ?? null,
        bit_rate: format.bit_rate ? Number(format.bit_rate) : null,
      });
    });
  });
}

/** 读取文件首尾片段，用于 C2PA/JUMBF 标记探测（不加载整个文件） */
export async function readHeadTail(file: string): Promise<{ head: Buffer; tail: Buffer }> {
  const headBytes = 2 * 1024 * 1024;
  const tailBytes = 512 * 1024;
  const fh = await fs.open(file, "r");
  try {
    const { size } = await fh.stat();
    const headLen = Math.min(headBytes, size);
    const head = Buffer.alloc(headLen);
    await fh.read(head, 0, headLen, 0);
    const tailLen = Math.min(tailBytes, Math.max(0, size - headLen));
    const tail = Buffer.alloc(tailLen);
    if (tailLen > 0) await fh.read(tail, 0, tailLen, size - tailLen);
    return { head, tail };
  } finally {
    await fh.close();
  }
}

export function readWavFile(file: string) {
  return readWav(fsSync.readFileSync(file));
}

export function exportRootAbs(defaultExportDir: string): string {
  const ws = process.env.AIRTONE_WORKSPACE_ROOT?.trim() ? path.resolve(process.env.AIRTONE_WORKSPACE_ROOT.trim()) : process.cwd();
  return defaultExportDir.startsWith("{") ? path.join(ws, "workspace", "exports") : defaultExportDir;
}

export function toStaticUrl(exportRoot: string, absPath: string): string {
  const rel = path.relative(exportRoot, absPath).split(path.sep).join("/");
  return `/static/${rel}`;
}
