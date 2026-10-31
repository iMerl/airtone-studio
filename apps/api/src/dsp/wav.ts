/**
 * 纯 TS WAV 编解码（PCM s16le / float32，任意声道）。
 * 用于纯 TS DSP 替换：读 WAV → Float32Array(交错) → 处理 → 写 WAV。
 * 仅支持 PCM (audioFormat=1) 与 IEEE float (audioFormat=3)；不支持压缩格式。
 */
export interface WavData {
  sampleRate: number;
  numChannels: number;
  bitsPerSample: number;
  samples: Float32Array;
  durationSec: number;
}

export function readWav(buf: Buffer): WavData {
  if (buf.length < 12 || buf.toString("ascii", 0, 4) !== "RIFF" || buf.toString("ascii", 8, 12) !== "WAVE") {
    throw new Error("not a WAV file");
  }
  let offset = 12;
  let fmt: { audioFormat: number; numChannels: number; sampleRate: number; bitsPerSample: number } | null = null;
  let data: Buffer | null = null;
  while (offset + 8 <= buf.length) {
    const chunkId = buf.toString("ascii", offset, offset + 4);
    const chunkSize = buf.readUInt32LE(offset + 4);
    const bodyStart = offset + 8;
    if (chunkId === "fmt ") {
      const audioFormat = buf.readUInt16LE(bodyStart);
      const numChannels = buf.readUInt16LE(bodyStart + 2);
      const sampleRate = buf.readUInt32LE(bodyStart + 4);
      const bitsPerSample = buf.readUInt16LE(bodyStart + 14);
      fmt = { audioFormat, numChannels, sampleRate, bitsPerSample };
    } else if (chunkId === "data") {
      data = buf.subarray(bodyStart, bodyStart + chunkSize);
    }
    offset = bodyStart + chunkSize + (chunkSize & 1); // chunks are word-aligned
  }
  if (!fmt || !data) throw new Error("WAV missing fmt/data chunk");
  if (fmt.audioFormat !== 1 && fmt.audioFormat !== 3) {
    throw new Error(`unsupported WAV audioFormat ${fmt.audioFormat} (only PCM=1 / float=3)`);
  }

  const bytesPerSample = fmt.bitsPerSample >> 3;
  const totalSamples = Math.floor(data.length / (fmt.numChannels * bytesPerSample));
  const out = new Float32Array(totalSamples * fmt.numChannels);

  if (fmt.audioFormat === 3 && fmt.bitsPerSample === 32) {
    for (let i = 0; i < out.length; i++) out[i] = data.readFloatLE(i * 4);
  } else if (fmt.bitsPerSample === 16) {
    for (let i = 0; i < out.length; i++) {
      out[i] = data.readInt16LE(i * 2) / 32768;
    }
  } else if (fmt.bitsPerSample === 24) {
    for (let i = 0; i < out.length; i++) {
      const o = i * 3;
      let v = data.readUInt8(o) | (data.readUInt8(o + 1) << 8) | (data.readUInt8(o + 2) << 16);
      if (v & 0x800000) v |= ~0xffffff;
      out[i] = v / 8388608;
    }
  } else if (fmt.bitsPerSample === 8) {
    for (let i = 0; i < out.length; i++) out[i] = (data.readUInt8(i) - 128) / 128;
  } else {
    throw new Error(`unsupported bitsPerSample ${fmt.bitsPerSample}`);
  }

  return {
    sampleRate: fmt.sampleRate,
    numChannels: fmt.numChannels,
    bitsPerSample: fmt.bitsPerSample,
    samples: out,
    durationSec: totalSamples / fmt.sampleRate,
  };
}

export function writeWav(
  samples: Float32Array,
  sampleRate: number,
  numChannels: number,
  bitsPerSample: number = 16,
  opts: { dither?: boolean } = {},
): Buffer {
  const bytesPerSample = bitsPerSample >> 3;
  // 16-bit 定点化需要 TPDF 抖动，避免低电平段量化失真；24-bit/float 不需要
  const ditherLsb = opts.dither && bitsPerSample === 16 ? 1 / 32767 : 0;
  const dataSize = samples.length * bytesPerSample;
  const buf = Buffer.alloc(44 + dataSize);
  buf.write("RIFF", 0, "ascii");
  buf.writeUInt32LE(36 + dataSize, 4);
  buf.write("WAVE", 8, "ascii");
  buf.write("fmt ", 12, "ascii");
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(bitsPerSample === 32 ? 3 : 1, 20); // audioFormat
  buf.writeUInt16LE(numChannels, 22);
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * numChannels * bytesPerSample, 28); // byteRate
  buf.writeUInt16LE(numChannels * bytesPerSample, 32); // blockAlign
  buf.writeUInt16LE(bitsPerSample, 34);
  buf.write("data", 36, "ascii");
  buf.writeUInt32LE(dataSize, 40);

  for (let i = 0; i < samples.length; i++) {
    const v = Math.max(-1, Math.min(1, samples[i]!));
    if (bitsPerSample === 16) {
      const d = ditherLsb ? (Math.random() - Math.random()) * ditherLsb : 0;
      buf.writeInt16LE(Math.round(Math.max(-1, Math.min(1, v + d)) * 32767), 44 + i * 2);
    } else if (bitsPerSample === 32) {
      buf.writeFloatLE(v, 44 + i * 4);
    } else if (bitsPerSample === 24) {
      const s = Math.round(v * 8388607);
      const o = 44 + i * 3;
      buf[o] = s & 0xff;
      buf[o + 1] = (s >> 8) & 0xff;
      buf[o + 2] = (s >> 16) & 0xff;
    } else {
      throw new Error(`unsupported write bitsPerSample ${bitsPerSample}`);
    }
  }
  return buf;
}
