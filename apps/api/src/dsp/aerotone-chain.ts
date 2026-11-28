/**
 * 纯 TS AeroTone 处理链（filter → distortion → chorus → ir → noise → final limiter）。
 * 输入/输出均为交错 PCM Float32Array（-1..1）。有状态算子（biquad/chorus/compressor/limiter）
 * 按声道独立处理，无状态算子（waveshaper/noise）直接处理。
 */
import { Biquad, applyBiquad } from "./biquad";
import { applyWaveshaper, WaveshaperType } from "./waveshaper";
import { applyChorus } from "./chorus";
import { applyConvolver } from "./convolver";
import { applyNoise, NoiseType } from "./noise";
import { applyLimiter } from "./limiter";
import type { AeroTonePayload } from "@airtone/shared";

export interface AeroToneChainInput {
  samples: Float32Array;
  sampleRate: number;
  numChannels: number;
  payload: AeroTonePayload;
  irSamples?: Float32Array; // 交错 IR（与输入同采样率/声道）
  /** 阶段级进度回调（stage: filter/dist/chorus/ir/noise/final，pct: 0..100） */
  onStage?: (stage: string, pct: number) => void;
}

export function applyAeroToneChain(input: AeroToneChainInput): Float32Array {
  const p = input.payload;
  let s = input.samples;

  // 1. filter（有状态，per-channel）
  input.onStage?.("filter", 0);
  const filters: Biquad[] = [];
  if ((p.hp_hz ?? 60) > 0) filters.push(new Biquad("highpass", input.sampleRate, p.hp_hz ?? 60, 0.707));
  if ((p.lp_hz ?? 18000) > 0) filters.push(new Biquad("lowpass", input.sampleRate, p.lp_hz ?? 18000, 0.707));
  if (filters.length) s = perChannel(s, input.numChannels, (ch) => applyBiquad(ch, filters));
  input.onStage?.("filter", 100);

  // 2. distortion（waveshaper 无状态 + limiter）
  input.onStage?.("dist", 0);
  const amount = Math.max(0, Math.min(1, (p.distortion_amount ?? 15) / 100));
  if ((p.distortion_mode ?? "tape") !== "none" && amount > 0.001) {
    let type: WaveshaperType = "tanh";
    let gainDb = 1;
    if (p.distortion_mode === "tube") { type = "algebraic"; gainDb = 1 + amount * 2.5; }
    else if (p.distortion_mode === "diode") { type = "cubic"; gainDb = 1 + amount * 3.5; }
    else { type = "tanh"; gainDb = 1 + amount * 3; }
    const preGain = Math.pow(10, gainDb / 20);
    s = applyWaveshaper(s, type, preGain);
    s = applyLimiter(s, input.sampleRate, { ceilingDb: -0.18, attackMs: 5, releaseMs: 200, lookaheadMs: 3 });
  }
  input.onStage?.("dist", 100);

  // 3. chorus / flanger（有状态，per-channel）
  input.onStage?.("chorus", 0);
  if ((p.chorus_mode ?? "chorus") !== "none") {
    const depth = Math.max(0.02, Math.min(0.5, (p.chorus_depth_pct ?? 25) / 100));
    const rate = Math.max(0.05, Math.min(5, p.chorus_rate_hz ?? 0.5));
    const params = p.chorus_mode === "flanger"
      ? { rateHz: rate, baseDelayMs: 2 + depth * 5, depthMs: 0.5 + depth * 2, wet: 0.7, dry: 0.3 }
      : { rateHz: rate, baseDelayMs: 15 + depth * 30, depthMs: 3 + depth * 8, wet: 0.5, dry: 0.6 };
    s = perChannel(s, input.numChannels, (ch) => applyChorus(ch, input.sampleRate, params));
  }
  input.onStage?.("chorus", 100);

  // 4. IR 卷积（有状态 FFT，per-channel）
  input.onStage?.("ir", 0);
  const wet = Math.max(0, Math.min(1, (p.ir_mix ?? 35) / 100));
  if (input.irSamples && input.irSamples.length > 0 && wet > 0.001) {
    const dry = 1 - wet;
    s = perChannel2(s, input.irSamples, input.numChannels, (ch, irCh) => {
      const conv = applyConvolver(ch, irCh);
      const out = new Float32Array(ch.length);
      for (let i = 0; i < ch.length; i++) out[i] = ch[i]! * dry + conv[i]! * wet;
      return out;
    });
  }
  input.onStage?.("ir", 100);

  // 5. noise（无状态，确定性 seed 基于 noise_type）
  input.onStage?.("noise", 0);
  const noiseType = (p.noise_type ?? "tape_hiss") as string;
  if (noiseType !== "none" && (p.noise_gain_db ?? -38) > -59) {
    const nt: NoiseType = noiseType === "vinyl_crackle" ? "pink" : noiseType === "room_tone_300ms" ? "brown" : "pink";
    const seed = noiseType === "vinyl_crackle" ? 1001 : noiseType === "room_tone_300ms" ? 1002 : 1003;
    s = applyNoise(s, nt, p.noise_gain_db ?? -38, seed);
  }
  input.onStage?.("noise", 100);

  // 6. final limiter（有状态，per-channel）
  input.onStage?.("final", 0);
  s = perChannel(s, input.numChannels, (ch) => applyLimiter(ch, input.sampleRate, {
    ceilingDb: p.alimiter_ceiling_db ?? -0.5,
    attackMs: 5,
    releaseMs: p.alimiter_release_ms ?? 250,
    lookaheadMs: 5,
  }));
  input.onStage?.("final", 100);

  return s;
}

/** 按声道拆分 → 处理 → 合并（单输入） */
function perChannel(interleaved: Float32Array, channels: number, fn: (ch: Float32Array) => Float32Array): Float32Array {
  if (channels <= 1) return fn(interleaved);
  const chs = splitChannels(interleaved, channels).map(fn);
  return mergeChannels(chs);
}

/** 按声道拆分 → 处理（带 IR 声道对应） → 合并 */
function perChannel2(interleaved: Float32Array, ir: Float32Array, channels: number, fn: (ch: Float32Array, irCh: Float32Array) => Float32Array): Float32Array {
  if (channels <= 1) return fn(interleaved, ir);
  const chs = splitChannels(interleaved, channels);
  const irChs = splitChannels(ir, channels);
  return mergeChannels(chs.map((ch, c) => fn(ch, irChs[c] ?? irChs[0]!)));
}

function splitChannels(interleaved: Float32Array, channels: number): Float32Array[] {
  const frames = Math.floor(interleaved.length / channels);
  const out: Float32Array[] = [];
  for (let c = 0; c < channels; c++) out.push(new Float32Array(frames));
  for (let i = 0; i < frames; i++) {
    for (let c = 0; c < channels; c++) out[c]![i] = interleaved[i * channels + c]!;
  }
  return out;
}

function mergeChannels(chs: Float32Array[]): Float32Array {
  const channels = chs.length;
  const frames = chs[0]!.length;
  const out = new Float32Array(frames * channels);
  for (let i = 0; i < frames; i++) {
    for (let c = 0; c < channels; c++) out[i * channels + c] = chs[c]![i]!;
  }
  return out;
}
