/**
 * 纯 TS Mastering 链（EQ → deesser → compressor → loudnorm(EBU R128) → limiter）。
 * 输入/输出均为交错 PCM Float32Array。有状态算子按声道独立处理。
 * loudnorm 用真实 integrated LUFS 归一化，最终以 measureLoudness 回填真实响度。
 */
import { Biquad } from "./biquad";
import { applyBiquad } from "./biquad";
import { applyCompressor } from "./compressor";
import { applyDeesser } from "./deesser";
import { applyLimiterLinked } from "./limiter";
import { measureLoudness, measureIntegratedLufs, type LoudnessMeasurement } from "./lufs";
import { MASTERING_PRESET_EQ, UNIVERSAL_MASTER_SPEC, type SmartMasteringPayload } from "@airtone/shared";

export interface MasteringChainInput {
  samples: Float32Array;
  sampleRate: number;
  numChannels: number;
  payload: SmartMasteringPayload;
  /** 阶段级进度回调（stage: eq/deesser/compressor/loudnorm/limiter，pct: 0..100） */
  onStage?: (stage: string, pct: number) => void;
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
  const bands = MASTERING_PRESET_EQ[preset] ?? MASTERING_PRESET_EQ["default"];
  for (const band of bands) {
    switch (band.type) {
      case "peaking":
        if (band.gain_db !== 0) filters.push(new Biquad("peaking", sampleRate, band.freq_hz, band.q ?? 1, band.gain_db ?? 0));
        break;
      case "lowpass":
        filters.push(new Biquad("lowpass", sampleRate, band.freq_hz, band.q ?? 0.707));
        break;
      case "highpass":
        filters.push(new Biquad("highpass", sampleRate, band.freq_hz, band.q ?? 0.707));
        break;
      case "lowshelf":
        filters.push(new Biquad("lowshelf", sampleRate, band.freq_hz, band.q ?? 0.5, band.gain_db ?? 0));
        break;
      case "highshelf":
        filters.push(new Biquad("highshelf", sampleRate, band.freq_hz, band.q ?? 0.5, band.gain_db ?? 0));
        break;
    }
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
  input.onStage?.("eq", 0);
  const filters = buildEqFilters(p, input.sampleRate);
  if (filters.length) s = perChannel(s, input.numChannels, (ch) => applyBiquad(ch, filters));
  input.onStage?.("eq", 100);

  // 1.5. deesser（齿音消除，在 EQ 后、compressor 前）
  if (p.enable_deesser) {
    input.onStage?.("deesser", 0);
    s = perChannel(s, input.numChannels, (ch) => applyDeesser(ch, input.sampleRate, {
      crossoverHz: 6000, thresholdDb: -30, ratio: 3, attackMs: 1, releaseMs: 40,
    }));
    input.onStage?.("deesser", 100);
  }

  // 2. compressor（近似 compand）
  input.onStage?.("compressor", 0);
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
  input.onStage?.("compressor", 100);

  // 3-4. 归一化 + 联动限幅闭环：目标 LUFS 与真峰值同时收敛
  // 单版交付固定使用通用规格：平台只会对更响的文件做衰减，不会提升；
  // 真峰值必须按实测 dBTP 收敛（采样峰值限幅后仍会因 intersample 过冲超标）。
  const targetLufs = p.target_lufs ?? UNIVERSAL_MASTER_SPEC.target_lufs;
  const ceilingDb = Math.min(p.ceiling_db ?? UNIVERSAL_MASTER_SPEC.ceiling_db, UNIVERSAL_MASTER_SPEC.ceiling_db);
  const base = s;
  const baseLufs = measureIntegratedLufs(base, input.numChannels, input.sampleRate);
  let normTarget = targetLufs;
  let limiterCeiling = ceilingDb;
  let m: LoudnessMeasurement = { integratedLufs: baseLufs, lraLu: 0, truePeakDb: -180 };
  input.onStage?.("loudnorm", 0);

  for (let iter = 0; iter < 6; iter++) {
    s = applyLimiterLinked(scale(base, dbToLinear(normTarget - baseLufs)), input.numChannels, input.sampleRate, {
      ceilingDb: limiterCeiling,
      attackMs: 5,
      // 释放 60ms：250ms 会长时间压住增益，导致高波峰因子素材达不到 -14 LUFS
      releaseMs: 60,
      lookaheadMs: 5,
    });
    m = measureLoudness(s, input.numChannels, input.sampleRate);
    input.onStage?.("loudnorm", Math.round(((iter + 1) / 6) * 100));
    const lufsErr = targetLufs - m.integratedLufs;
    const peakOver = m.truePeakDb - ceilingDb;
    if (Math.abs(lufsErr) <= 0.2 && peakOver <= 0.02) break;
    // 真峰值优先：超标时只收紧限幅上限；否则只调归一目标，避免两个回路互相拉扯
    if (peakOver > 0.02) limiterCeiling -= Math.min(1.0, peakOver + 0.05);
    else normTarget += Math.max(-6, Math.min(6, lufsErr));
  }

  // 兜底：闭环后真峰值仍越限时整体衰减（恒定增益，对 LUFS 与 dBTP 均为精确平移）
  input.onStage?.("limiter", 0);
  const finalPeakOver = m.truePeakDb - ceilingDb;
  if (finalPeakOver > 0) {
    const trimDb = -(finalPeakOver + 0.05);
    s = scale(s, dbToLinear(trimDb));
    m = { ...m, integratedLufs: m.integratedLufs + trimDb, truePeakDb: m.truePeakDb + trimDb };
  }
  input.onStage?.("limiter", 100);

  return { samples: s, integratedLufs: m.integratedLufs, lraLu: m.lraLu, truePeakDb: m.truePeakDb };
}

function dbToLinear(db: number): number {
  return Math.pow(10, db / 20);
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
