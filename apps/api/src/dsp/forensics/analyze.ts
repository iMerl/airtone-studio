/**
 * 取证分析编排：汇总各特征 → 加权疑似度 → 报告。
 * 刻意不训练黑盒分类器：所有结论必须能回溯到具体特征。
 */
import type {
  ForensicsConfidence,
  ForensicsFeatureKey,
  ForensicsLean,
  ForensicsReport,
  ForensicsSignal,
} from "@airtone/shared";
import { clamp01, toMono } from "./common";
import { analyzeSpectrum } from "./spectral";
import { analyzeStereo } from "./stereo";
import { analyzeTransient } from "./transient";
import { analyzeStructure } from "./structure";
import { analyzeLoudness } from "./loudness";
import { analyzeEdges } from "./edge";
import { analyzeContainer, type ContainerProbe } from "./container";

export interface AnalyzeAudioInput {
  samples: Float32Array;
  sampleRate: number;
  numChannels: number;
  durationSec: number;
  containerHead?: Buffer;
  containerTail?: Buffer;
  probe?: ContainerProbe | null;
  /** 只跑指定特征（quick 模式由调用方决定） */
  features?: ForensicsFeatureKey[];
}

const BASE_WEIGHTS: Record<ForensicsFeatureKey, number> = {
  hf_rolloff: 0.24,
  stereo_coherence: 0.14,
  transient_microtiming: 0.12,
  structure_repetition: 0.14,
  loudness_dynamics: 0.12,
  edge_fade: 0.08,
  container_meta: 0,
};

export function analyzeAudio(input: AnalyzeAudioInput): ForensicsReport {
  const mono = toMono(input.samples, input.numChannels);
  const enabled = new Set<ForensicsFeatureKey>(input.features?.length ? input.features : (Object.keys(BASE_WEIGHTS) as ForensicsFeatureKey[]));

  const signals: ForensicsSignal[] = [];
  let spectrumPreview: number[] = [];

  if (enabled.has("hf_rolloff")) {
    const r = analyzeSpectrum(mono, input.sampleRate);
    spectrumPreview = r.spectrumPreview;
    signals.push({ id: "hf_rolloff", weight: BASE_WEIGHTS.hf_rolloff, score: r.score, detail: r.detail, metrics: r.metrics });
  }
  if (enabled.has("stereo_coherence")) {
    const r = analyzeStereo(input.samples, input.numChannels, input.sampleRate);
    signals.push({ id: "stereo_coherence", weight: BASE_WEIGHTS.stereo_coherence, score: r.score, detail: r.detail, metrics: r.metrics });
  }
  if (enabled.has("transient_microtiming")) {
    const r = analyzeTransient(mono, input.sampleRate);
    signals.push({ id: "transient_microtiming", weight: BASE_WEIGHTS.transient_microtiming, score: r.score, detail: r.detail, metrics: r.metrics });
  }
  if (enabled.has("structure_repetition")) {
    const r = analyzeStructure(mono, input.sampleRate);
    signals.push({ id: "structure_repetition", weight: BASE_WEIGHTS.structure_repetition, score: r.score, detail: r.detail, metrics: r.metrics });
  }
  if (enabled.has("loudness_dynamics")) {
    const r = analyzeLoudness(input.samples, input.numChannels, input.sampleRate);
    signals.push({ id: "loudness_dynamics", weight: BASE_WEIGHTS.loudness_dynamics, score: r.score, detail: r.detail, metrics: r.metrics });
  }
  if (enabled.has("edge_fade")) {
    const r = analyzeEdges(mono, input.sampleRate);
    signals.push({ id: "edge_fade", weight: BASE_WEIGHTS.edge_fade, score: r.score, detail: r.detail, metrics: r.metrics });
  }

  // 容器信息始终采集（不参与声学加权）
  const container = analyzeContainer(input.containerHead, input.containerTail, input.probe ?? null);
  signals.push({ id: "container_meta", weight: 0, score: 0, detail: container.detail, metrics: container.metrics });

  // 有损编码会伪造“高频截止”，必须降权
  const hf = signals.find(s => s.id === "hf_rolloff");
  if (container.lossy && hf) {
    hf.weight = 0.08;
    hf.score = Math.round(hf.score * 0.55 * 100) / 100;
    hf.detail += " · 输入为有损编码，高频截止可能来自编码器";
  }

  const weighted = combine(signals);
  const confidence = confidenceOf(input.durationSec, signals.length, container.lossy);
  const lean = leanOf(weighted, confidence);

  return {
    report_version: 1,
    engine: "dsp_heuristic_v1",
    duration_sec: Math.round(input.durationSec * 100) / 100,
    sample_rate: input.sampleRate,
    num_channels: input.numChannels,
    suspicion: weighted,
    confidence,
    lean,
    signals,
    provenance: container.provenance,
    spectrum_preview: spectrumPreview,
    limitations: buildLimitations(signals, container.lossy, input.numChannels),
    processed_at: new Date().toISOString(),
  };
}

function combine(signals: ForensicsSignal[]): number {
  let sum = 0;
  let weight = 0;
  for (const s of signals) {
    if (s.weight <= 0) continue;
    sum += s.score * s.weight;
    weight += s.weight;
  }
  return weight > 0 ? Math.round(clamp01(sum / weight) * 1000) / 1000 : 0.5;
}

function confidenceOf(durationSec: number, signalCount: number, lossy: boolean): ForensicsConfidence {
  if (durationSec >= 45 && signalCount >= 6 && !lossy) return "high";
  if (durationSec >= 15 && signalCount >= 5) return "medium";
  return "low";
}

function leanOf(suspicion: number, confidence: ForensicsConfidence): ForensicsLean {
  if (confidence === "low") return "inconclusive";
  if (suspicion >= 0.66) return "ai_leaning";
  if (suspicion <= 0.42) return "human_leaning";
  return "inconclusive";
}

function buildLimitations(signals: ForensicsSignal[], lossy: boolean, numChannels: number): string[] {
  const out = [
    "本结果基于声学特征统计，仅供复核参考，不构成创作归属认定。",
    "未检测到来源凭证（C2PA/SynthID）不等于人工创作，反之亦不成立。",
  ];
  if (lossy) out.push("输入为有损编码，高频截止、瞬态锐度可能受编码器影响。");
  if (numChannels < 2) out.push("单声道素材无法评估立体声场。");
  const structure = signals.find(s => s.id === "structure_repetition");
  if (structure && structure.score >= 0.55) out.push("loop / 采样类制作会显著提高结构重复度，易被误判。");
  const transient = signals.find(s => s.id === "transient_microtiming");
  if (transient && transient.score >= 0.55) out.push("量化编曲（电子乐、舞曲）本身抖动极低，易被误判。");
  const hf = signals.find(s => s.id === "hf_rolloff");
  if (hf && hf.score >= 0.7) out.push("老录音转录、重度降噪素材同样可能出现高频截止。");
  return out;
}
