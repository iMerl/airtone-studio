/**
 * 计算子进程入口：承接 DSP / ONNX 重计算，避免阻塞 API 主进程的事件循环。
 * 该进程只做纯计算，不访问数据库、不启动 HTTP/WS；进度通过 IPC 回传主进程。
 * 主进程由 compute-client.ts fork 本文件（worker-bootstrap.ts）。
 */
import * as fs from "fs";
import * as path from "path";
import { readWav } from "../dsp/wav";
import { applyMasteringChain } from "../dsp/mastering-chain";
import { applyAeroToneChain } from "../dsp/aerotone-chain";
import { separateStems } from "../dsp/demucs";
import type { AeroTonePayload, LyricsResult, SmartMasteringPayload } from "@airtone/shared";

type ComputeKind = "mastering" | "aerotone" | "demucs" | "asr";

interface ComputeRequest {
  id: number;
  kind: ComputeKind;
  payload: any;
}

const send = (msg: unknown) => { try { process.send?.(msg as any); } catch { /* channel closed */ } };

function writeFloat32Raw(file: string, samples: Float32Array) {
  fs.writeFileSync(file, Buffer.from(samples.buffer, samples.byteOffset, samples.byteLength));
}

let asrCache: Map<string, any> | null = null;
function getAsrCache(): Map<string, any> {
  if (!asrCache) asrCache = new Map();
  return asrCache;
}

function makeProgressSender(id: number) {
  const lastAt = new Map<string, number>();
  return (pct: number, stage?: string) => {
    const key = stage ?? "";
    const now = Date.now();
    const prev = lastAt.get(key) ?? 0;
    // 阶段内节流到 200ms，阶段结束（100）必发
    if (pct < 100 && now - prev < 200) return;
    lastAt.set(key, now);
    send({ id, type: "progress", pct, stage });
  };
}

async function handle(req: ComputeRequest): Promise<unknown> {
  const p = req.payload ?? {};
  const progress = makeProgressSender(req.id);

  switch (req.kind) {
    case "mastering": {
      const wav = readWav(fs.readFileSync(p.inputPath));
      const out = applyMasteringChain({
        samples: wav.samples,
        sampleRate: wav.sampleRate,
        numChannels: wav.numChannels,
        payload: p.payload as SmartMasteringPayload,
        onStage: (stage, pct) => progress(pct, stage),
      });
      writeFloat32Raw(p.outRawPath, out.samples);
      return {
        rawPath: p.outRawPath,
        integratedLufs: out.integratedLufs,
        lraLu: out.lraLu,
        truePeakDb: out.truePeakDb,
        sampleRate: wav.sampleRate,
        numChannels: wav.numChannels,
        durationSec: wav.durationSec,
      };
    }

    case "aerotone": {
      const wav = readWav(fs.readFileSync(p.inputPath));
      let irSamples: Float32Array | undefined;
      if (p.irPath && fs.existsSync(p.irPath)) {
        try { irSamples = readWav(fs.readFileSync(p.irPath)).samples; } catch { irSamples = undefined; }
      }
      const processed = applyAeroToneChain({
        samples: wav.samples,
        sampleRate: wav.sampleRate,
        numChannels: wav.numChannels,
        payload: p.payload as AeroTonePayload,
        irSamples,
        onStage: (stage, pct) => progress(pct, stage),
      });
      writeFloat32Raw(p.outRawPath, processed);
      return {
        rawPath: p.outRawPath,
        sampleRate: wav.sampleRate,
        numChannels: wav.numChannels,
        durationSec: wav.durationSec,
        irUsed: !!irSamples,
      };
    }

    case "demucs": {
      const wav = readWav(fs.readFileSync(p.inputPath));
      const stems = await separateStems(wav.samples, undefined, (chunk, total) => {
        progress(Math.round((chunk / Math.max(1, total)) * 100), "separate");
      });
      const requested: string[] = Array.isArray(p.stems) && p.stems.length
        ? p.stems
        : ["drums", "bass", "other", "vocals"];
      const files: Record<string, string> = {};
      for (const name of requested) {
        const arr = (stems as any)[name] as Float32Array | undefined;
        if (!arr) continue;
        const f = path.join(p.outDir, `${name}.f32le`);
        writeFloat32Raw(f, arr);
        files[name] = f;
      }
      return { files, sampleRate: wav.sampleRate, durationSec: wav.durationSec };
    }

    case "asr": {
      progress(0, "asr");
      const mod = await import("../modules/lyrics/engines/asr-transformers.engine");
      const cache = getAsrCache();
      let engine = cache.get(p.resolvedDir);
      if (!engine) {
        mod.initTransformersEnv(path.dirname(p.resolvedDir));
        engine = new mod.TransformersAsrEngine(p.model, p.resolvedDir);
        cache.set(p.resolvedDir, engine);
      }
      const result: LyricsResult = await engine.transcribe({
        wavBuffer: p.pcm,
        startSec: p.startSec,
        endSec: p.endSec,
        language: p.language ?? null,
        granularity: p.granularity,
        enablePunctuation: p.enablePunctuation,
        enableWordTimestamp: p.enableWordTimestamp,
      });
      progress(100, "asr");
      return result;
    }

    default:
      throw new Error(`unknown compute kind: ${String(req.kind)}`);
  }
}

export function runComputeLoop(): void {
  process.on("message", (msg: ComputeRequest) => {
    if (!msg || typeof msg.id !== "number") return;
    handle(msg)
      .then((result) => send({ id: msg.id, type: "result", result }))
      .catch((e: any) => send({
        id: msg.id,
        type: "error",
        message: e instanceof Error ? e.message : String(e),
        stack: e instanceof Error ? e.stack : undefined,
      }));
  });
  process.on("disconnect", () => process.exit(0));
}
