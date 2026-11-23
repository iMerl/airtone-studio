/**
 * 上传前置校验（本地，避免把不合规文件送到上游）。
 *
 * 上游约束：音频仅 WAV、44.1kHz / 16-bit / 未压缩 PCM（audioFormat=1）；
 * 封面 JPG/PNG/WEBP。此处只读文件头，不做整文件解码（大文件可达上百 MB）。
 */

export interface WavHeader {
  audioFormat: number;
  numChannels: number;
  sampleRate: number;
  bitsPerSample: number;
}

export function readWavHeader(buf: Buffer): WavHeader | null {
  if (buf.length < 12 || buf.toString("ascii", 0, 4) !== "RIFF" || buf.toString("ascii", 8, 12) !== "WAVE") {
    return null;
  }
  let offset = 12;
  while (offset + 8 <= buf.length) {
    const chunkId = buf.toString("ascii", offset, offset + 4);
    const chunkSize = buf.readUInt32LE(offset + 4);
    const bodyStart = offset + 8;
    if (chunkId === "fmt " && chunkSize >= 16 && bodyStart + 16 <= buf.length) {
      let audioFormat = buf.readUInt16LE(bodyStart);
      if (audioFormat === 0xfffe && chunkSize >= 40 && bodyStart + 26 <= buf.length) {
        audioFormat = buf.readUInt16LE(bodyStart + 24);
      }
      return {
        audioFormat,
        numChannels: buf.readUInt16LE(bodyStart + 2),
        sampleRate: buf.readUInt32LE(bodyStart + 4),
        bitsPerSample: buf.readUInt16LE(bodyStart + 14),
      };
    }
    offset = bodyStart + chunkSize + (chunkSize & 1);
  }
  return null;
}

/** 返回 null 表示合规，否则返回错误码（前端据此做 i18n 文案）。 */
export function checkWavSpec(buf: Buffer): "not_wav" | "bad_sample_rate" | "bad_bit_depth" | "not_pcm" | null {
  const header = readWavHeader(buf);
  if (!header) return "not_wav";
  if (header.audioFormat !== 1) return "not_pcm";
  if (header.sampleRate !== 44100) return "bad_sample_rate";
  if (header.bitsPerSample !== 16) return "bad_bit_depth";
  return null;
}

export type ImageMime = "image/jpeg" | "image/png" | "image/webp";

export function detectImageMime(buf: Buffer): ImageMime | null {
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "image/jpeg";
  if (buf.length >= 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return "image/png";
  if (
    buf.length >= 12 &&
    buf.toString("ascii", 0, 4) === "RIFF" &&
    buf.toString("ascii", 8, 12) === "WEBP"
  ) {
    return "image/webp";
  }
  return null;
}

export function extensionForImageMime(mime: ImageMime): string {
  if (mime === "image/png") return "png";
  if (mime === "image/webp") return "webp";
  return "jpg";
}
