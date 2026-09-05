/**
 * 纯 TS Mastering 链（EQ → deesser → compressor → loudnorm(EBU R128) → limiter）。
 * 输入/输出均为交错 PCM Float32Array。有状态算子按声道独立处理。
 * loudnorm 用真实 integrated LUFS 归一化，最终以 measureLoudness 回填真实响度。
 */
import { Biquad } from "./biquad";
import { applyBiquad } from "./biquad";
import { applyCompressor } from "./compressor";
import { applyDeesser } from "./deesser";
import { applyLimiter } from "./limiter";
import { measureLoudness, measureIntegratedLufs } from "./lufs";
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
  lraLu: number;
  truePeakDb: number;
}

function buildEqFilters(p: SmartMasteringPayload, sampleRate: number): Biquad[] {
  const filters: Biquad[] = [];
  const addPeak = (f: number, q: number, g: number) => { if (g !== 0) filters.push(new Biquad("peaking", sampleRate, f, q, g)); };
  const preset = p.preset ?? "default";
  switch (preset) {
    case "pop_bright": addPeak(2800, 1.2, 3.5); addPeak(6500, 1, 2.5); addPeak(12000, 0.7, 4); break;
    case "hiphop_punch": addPeak(60, 0.8, 4); addPeak(120, 0.9, 3); addPeak(3000, 1.2, -2); addPeak(9000, 0.8, 1.5); break;
    case "warm_vintage": filters.push(new Biquad("lowpass", sampleRate, 12000, 0.707)); addPeak(120, 1, 3); addPeak(300, 1, 2); addPeak(2500, 1.2, -2.5); break;
    case "vocal_focus": filters.push(new Biquad("highpass", sampleRate, 90, 0.707)); addPeak(200, 1, -2); addPeak(2500, 1.5, 4); addPeak(5000, 1.2, 3); addPeak(9000, 0.9, 1.5); break;
    case "punch_drums": addPeak(55, 0.8, 5); addPeak(150, 0.9, 3.5); addPeak(3500, 1.2, -2); addPeak(8000, 0.9, 2); break;
    case "cinematic_huge": addPeak(35, 0.7, 4); addPeak(110, 0.9, 3); addPeak(1000, 1.2, -2.5); addPeak(7000, 0.7, 2.5); break;
    case "classical_balance": filters.push(new Biquad("highpass", sampleRate, 28, 0.707)); addPeak(80, 0.9, 1.5); addPeak(2000, 1, 1); addPeak(9000, 0.8, 1); break;
    case "default":
    default: addPeak(110, 1, 1.5); addPeak(2500, 1, 1); addPeak(9500, 0.8, 1.5);
  }
  if (p.eq_low_shelf_db) filters.push(new Biquad("lowshelf", sampleRate, 200, 0.5, p.eq_low_shelf_db));
  if (p.eq_mid_peak_db) addPeak(2000, 1.5, p.eq_mid_peak_db);
  if (p.eq_high_shelf_db) filters.push(new Biquad("highshelf", sampleRate, 8000, 0.5, p.eq_high_shelf_db));
  // air_db：高频空气感（12kHz highshelf）
  if (p.air_db) filters.push(new Biquad("highshelf", sampleRate, 12000, 0.707, p.air_db));
  return filters;
}

export function applyMasteringChain(input: MasteringChainInput): MasteringChainOutput {
  const p = input.payload;
  let s = input.samples;

  // 1. EQ（per-channel）
  const filters = buildEqFilters(p, input.sampleRate);
  if (filters.length) s = perChannel(s, input.numChannels, (ch) => applyBiquad(ch, filters));

  // 1.5. deesser（齿音消除，在 EQ 后、compressor 前）
  if (p.enable_deesser) {
    s = perChannel(s, input.numChannels, (ch) => applyDeesser(ch, input.sampleRate, {
      crossoverHz: 6000, thresholdDb: -30, ratio: 3, attackMs: 1, releaseMs: 40,
    }));
  }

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

  // 3. loudnorm：真实 integrated LUFS 归一化到 target_lufs
  const targetLufs = p.target_lufs ?? -14;
  const integratedBefore = measureIntegratedLufs(s, input.numChannels, input.sampleRate);
  const gain = Math.pow(10, (targetLufs - integratedBefore) / 20);
  s = scale(s, gain);

  // 4. limiter（ceiling）
  s = perChannel(s, input.numChannels, (ch) => applyLimiter(ch, input.sampleRate, {
    ceilingDb: p.ceiling_db ?? -1,
    attackMs: 5,
    releaseMs: 250,
    lookaheadMs: 5,
  }));

  // 5. 真实响度测量（integrated LUFS + LRA + true peak）
  const m = measureLoudness(s, input.numChannels, input.sampleRate);

  return { samples: s, integratedLufs: m.integratedLufs, lraLu: m.lraLu, truePeakDb: m.truePeakDb };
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
