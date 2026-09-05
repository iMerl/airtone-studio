/**
 * 纯 TS Mastering 链（EQ → compressor → loudnorm(简化 RMS) → limiter）。
 * 输入/输出均为交错 PCM Float32Array。有状态算子按声道独立处理。
 * loudnorm 当前为 RMS 近似（后续可用 lufs-web 精确替换）。
 */
import { Biquad } from "./biquad";
import { applyBiquad } from "./biquad";
import { applyCompressor } from "./compressor";
import { applyLimiter } from "./limiter";
import type { SmartMasteringPayload } from "@airtone/shared";

export interface MasteringChainInput {
  samples: Float32Array;
  sampleRate: number;
  numChannels: number;
  payload: SmartMasteringPayload;
}

export interface MasteringChainOutput {
  samples: Float32Array;
  integratedLufs: number;
  truePeakDb: number;
}

function buildEqFilters(p: SmartMasteringPayload, sampleRate: number): Biquad[] {
  const filters: Biquad[] = [];
  const addPeak = (f: number, q: number, g: number) => { if (g !== 0) filters.push(new Biquad("peaking", sampleRate, f, q, g)); };
  const preset = p.preset ?? "default";
  switch (preset) {
    case "pop_bright": addPeak(3000, 1, 2); addPeak(10000, 0.8, 3); break;
    case "hiphop_punch": addPeak(80, 1, 3); addPeak(120, 1.2, 2); addPeak(3500, 1, 1); break;
    case "warm_vintage": filters.push(new Biquad("lowpass", sampleRate, 14000, 0.707)); addPeak(150, 1.2, 2); addPeak(2000, 1, -1); break;
    case "vocal_focus": filters.push(new Biquad("highpass", sampleRate, 80, 0.707)); addPeak(2500, 2, 3); addPeak(5000, 1, 1.5); break;
    case "punch_drums": addPeak(60, 1, 4); addPeak(180, 1, 2); addPeak(5000, 0.8, 1); break;
    case "cinematic_huge": addPeak(40, 0.8, 3); addPeak(1000, 1, -1); addPeak(8000, 0.6, 2); break;
    case "classical_balance": filters.push(new Biquad("highpass", sampleRate, 30, 0.707)); addPeak(2000, 1, 0.5); break;
    case "default":
    default: addPeak(120, 1.2, 1); addPeak(2500, 1, 0.5); addPeak(9000, 0.8, 1);
  }
  if (p.eq_low_shelf_db) filters.push(new Biquad("lowshelf", sampleRate, 200, 0.5, p.eq_low_shelf_db));
  if (p.eq_mid_peak_db) addPeak(2000, 1.5, p.eq_mid_peak_db);
  if (p.eq_high_shelf_db) filters.push(new Biquad("highshelf", sampleRate, 8000, 0.5, p.eq_high_shelf_db));
  return filters;
}

export function applyMasteringChain(input: MasteringChainInput): MasteringChainOutput {
  const p = input.payload;
  let s = input.samples;

  // 1. EQ（per-channel）
  const filters = buildEqFilters(p, input.sampleRate);
  if (filters.length) s = perChannel(s, input.numChannels, (ch) => applyBiquad(ch, filters));

  // 2. compressor（近似 compand）
  const strength = Math.max(0, Math.min(1, (p.dynamic_amount ?? 50) / 100));
  const compressorParams = {
    thresholdDb: -15 - (1 - strength) * 5,
    ratio: 1.5 + strength * 3,
    attackMs: Math.max(1, 20 - 15 * strength),
    releaseMs: 150 + 200 * strength,
    kneeDb: 6,
    makeupGainDb: p.makeup_gain_db ?? 1.5,
  };
  s = perChannel(s, input.numChannels, (ch) => applyCompressor(ch, input.sampleRate, compressorParams));

  // 3. loudnorm（简化 RMS 归一化到 target_lufs）
  const targetLufs = p.target_lufs ?? -14;
  const rms = calcRms(s);
  const rmsDb = 20 * Math.log10(rms + 1e-9);
  const gain = Math.pow(10, (targetLufs - rmsDb) / 20);
  s = scale(s, gain);

  // 4. limiter（ceiling）
  s = perChannel(s, input.numChannels, (ch) => applyLimiter(ch, input.sampleRate, {
    ceilingDb: p.ceiling_db ?? -1,
    attackMs: 5,
    releaseMs: 250,
    lookaheadMs: 5,
  }));

  const integratedLufs = targetLufs;
  let peak = 0;
  for (let i = 0; i < s.length; i++) if (Math.abs(s[i]!) > peak) peak = Math.abs(s[i]!);
  const truePeakDb = 20 * Math.log10(peak + 1e-9);

  return { samples: s, integratedLufs, truePeakDb };
}

function calcRms(samples: Float32Array): number {
  let sumSq = 0;
  for (let i = 0; i < samples.length; i++) sumSq += samples[i]! * samples[i]!;
  return Math.sqrt(sumSq / Math.max(1, samples.length));
}

function scale(samples: Float32Array, gain: number): Float32Array {
  const out = new Float32Array(samples.length);
  for (let i = 0; i < samples.length; i++) out[i] = samples[i]! * gain;
  return out;
}

function perChannel(interleaved: Float32Array, channels: number, fn: (ch: Float32Array) => Float32Array): Float32Array {
  if (channels <= 1) return fn(interleaved);
  const frames = Math.floor(interleaved.length / channels);
  const chs: Float32Array[] = [];
  for (let c = 0; c < channels; c++) chs.push(new Float32Array(frames));
  for (let i = 0; i < frames; i++) for (let c = 0; c < channels; c++) chs[c]![i] = interleaved[i * channels + c]!;
  const processed = chs.map(fn);
  const out = new Float32Array(frames * channels);
  for (let i = 0; i < frames; i++) for (let c = 0; c < channels; c++) out[i * channels + c] = processed[c]![i]!;
  return out;
}
