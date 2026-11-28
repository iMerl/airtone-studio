/**
 * 计算进程客户端（主进程侧）。
 * 通过 fork 独立子进程执行 DSP / ONNX 重计算，主进程事件循环保持空闲，
 * 从而使 HTTP 轮询与 WebSocket 进度推送在处理期间仍可正常响应。
 *
 * 按负载类型分组使用独立子进程，避免分轨/转录这类长任务把母带任务堵在队列里：
 * - dsp:    mastering / aerotone（纯 TS DSP 链）
 * - demucs: 音乐分轨（onnxruntime + htdemucs）
 * - asr:    歌词转录（transformers.js + whisper）
 */
import { fork, type ChildProcess } from "child_process";
import * as fs from "fs";
import * as path from "path";

type ComputeKind = "mastering" | "aerotone" | "demucs" | "asr";
type ComputeGroup = "dsp" | "demucs" | "asr";
type ProgressCb = (pct: number, stage?: string) => void;

interface PendingJob {
  group: ComputeGroup;
  resolve: (value: any) => void;
  reject: (err: Error) => void;
  onProgress?: ProgressCb;
}

function groupOf(kind: ComputeKind): ComputeGroup {
  if (kind === "demucs") return "demucs";
  if (kind === "asr") return "asr";
  return "dsp";
}

class ComputeClient {
  private readonly children = new Map<ComputeGroup, ChildProcess>();
  private seq = 0;
  private readonly pending = new Map<number, PendingJob>();

  /**
   * 计算进程入口解析：
   * - 开发 / 普通 node 运行：dist/workers/worker-bootstrap.js
   * - 桌面 runtime（ncc 单文件打包）：改 fork 打包后的 main.js，并带 AIRTONE_COMPUTE_WORKER=1
   *   由 main.ts 在启动时分支到计算循环，避免依赖未被打包的独立入口文件。
   */
  private resolveWorkerSpawn(): { entry: string; env: NodeJS.ProcessEnv } {
    const localEntry = path.join(__dirname, "worker-bootstrap.js");
    if (fs.existsSync(localEntry)) {
      return { entry: localEntry, env: { ...process.env } };
    }
    const candidates = [path.join(__dirname, "main.js"), path.join(__dirname, "..", "main.js")];
    const entry = candidates.find(p => fs.existsSync(p)) ?? candidates[1]!;
    return { entry, env: { ...process.env, AIRTONE_COMPUTE_WORKER: "1" } };
  }

  private ensureChild(group: ComputeGroup): ChildProcess {
    const existing = this.children.get(group);
    if (existing && existing.connected) return existing;

    const { entry, env } = this.resolveWorkerSpawn();
    const child = fork(entry, [], {
      env,
      // advanced 序列化支持 Float32Array 等类型化数组，避免 JSON 序列化大数组
      serialization: "advanced",
      stdio: ["ignore", "inherit", "inherit", "ipc"],
    });
    child.on("message", (msg: any) => this.onMessage(msg));
    child.on("error", (err) => {
      this.failGroup(group, err instanceof Error ? err : new Error(String(err)));
      this.children.delete(group);
    });
    child.on("exit", (code, signal) => {
      this.failGroup(group, new Error(`compute worker (${group}) exited (code=${code ?? "null"} signal=${signal ?? "null"})`));
      this.children.delete(group);
    });
    this.children.set(group, child);
    return child;
  }

  private onMessage(msg: any) {
    if (!msg || typeof msg.id !== "number") return;
    const job = this.pending.get(msg.id);
    if (!job) return;
    if (msg.type === "progress") {
      job.onProgress?.(Number(msg.pct) || 0, typeof msg.stage === "string" ? msg.stage : undefined);
      return;
    }
    this.pending.delete(msg.id);
    if (msg.type === "result") job.resolve(msg.result);
    else job.reject(new Error(msg.message ?? "compute failed"));
  }

  private failGroup(group: ComputeGroup, err: Error) {
    for (const [id, job] of this.pending) {
      if (job.group !== group) continue;
      job.reject(err);
      this.pending.delete(id);
    }
  }

  run<T>(kind: ComputeKind, payload: unknown, onProgress?: ProgressCb): Promise<T> {
    const group = groupOf(kind);
    const child = this.ensureChild(group);
    const id = ++this.seq;
    return new Promise<T>((resolve, reject) => {
      this.pending.set(id, { group, resolve, reject, onProgress });
      try {
        child.send({ id, kind, payload });
      } catch (e: any) {
        this.pending.delete(id);
        reject(e instanceof Error ? e : new Error(String(e)));
      }
    });
  }

  shutdown() {
    for (const child of this.children.values()) {
      try { child.kill("SIGTERM"); } catch { /* noop */ }
    }
    this.children.clear();
  }
}

export const compute = new ComputeClient();
