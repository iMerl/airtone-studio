import { BadRequestException, Injectable, Logger, OnModuleDestroy } from "@nestjs/common";
import * as fs from "fs/promises";
import * as fsSync from "fs";
import * as path from "path";
import * as os from "os";
import {
  LYRICS_MODEL,
  LYRICS_MODEL_STATUS,
  MODEL_BUILTIN_MASK,
  MODEL_MIRROR_REPO_PREFIX,
  MODEL_OFFICIAL_REPO_PREFIX,
  MODEL_REPO_ID,
  MODEL_SIZE_BYTES,
  type LyricsModel,
  type LyricsModelStatus,
  type LyricsModelStatusRO,
} from "@airtone/shared";
import { TaskProgressGateway } from "../../realtime/task-progress.gateway";

const LOCAL_MODEL_REPO_ID: Record<LyricsModel, string> = {
  "tiny":     "Xenova/whisper-tiny",
  "base":     "Xenova/whisper-base",
  "small":    "Xenova/whisper-small",
  "medium":   "Xenova/whisper-medium",
  "large-v3": "Xenova/whisper-large-v3",
};
void MODEL_REPO_ID;

interface DlProgress {
  downloadedBytes: number;
  speedKbps: number;
  etaSec: number;
}

const HF_REQUIRED_FILES = [
  "config.json",
  "tokenizer.json",
  "preprocessor_config.json",
  "generation_config.json",
  "tokenizer_config.json",
  "special_tokens_map.json",
  "vocab.json",
  "merges.txt",
  "added_tokens.json",
  "normalizer.json",
  "onnx/encoder_model.onnx",
  "onnx/encoder_model_quantized.onnx",
  "onnx/encoder_model_int8.onnx",
  "onnx/encoder_model_fp16.onnx",
  "onnx/decoder_model.onnx",
  "onnx/decoder_model_merged.onnx",
  "onnx/decoder_model_merged_quantized.onnx",
  "onnx/decoder_model_merged_int8.onnx",
  "onnx/decoder_model_merged_fp16.onnx",
  "onnx/decoder_with_past_model.onnx",
  "onnx/decoder_with_past_model_quantized.onnx",
];
const HF_REQUIRED_MIN = [
  "config.json",
  "tokenizer.json",
  "tokenizer_config.json",
  "special_tokens_map.json",
  "preprocessor_config.json",
  "generation_config.json",
  "onnx/encoder_model_quantized.onnx",
  "onnx/decoder_model_merged_quantized.onnx",
];

@Injectable()
export class ModelDownloadManager implements OnModuleDestroy {
  private readonly logger = new Logger(ModelDownloadManager.name);
  private readonly abortCtrls = new Map<LyricsModel, AbortController>();
  private readonly downloadProgress = new Map<LyricsModel, DlProgress>();
  private readonly wsRoomPrefix = "lyrics-model:";

  private wsRoot: string;
  private builtinDir: string;
  private downloadedDir: string;
  private manualImportDir: string;
  private transformersCacheDir: string;
  private bundleBuiltinDir: string | null;

  constructor(
    private readonly gateway: TaskProgressGateway,
  ) {
    const ws = process.env.AIRTONE_WORKSPACE_ROOT?.trim() ? path.resolve(process.env.AIRTONE_WORKSPACE_ROOT.trim()) : process.cwd();
    this.wsRoot = ws;
    const modelsRoot = path.join(ws, "data", "models");
    this.builtinDir = path.join(modelsRoot, "built-in");
    this.downloadedDir = path.join(modelsRoot, "downloaded");
    this.manualImportDir = path.join(modelsRoot, "manual-import");
    this.transformersCacheDir = path.join(modelsRoot, "transformers-cache");
    const bundleEnv = process.env.AIRTONE_BUILTIN_MODELS_DIR?.trim();
    this.bundleBuiltinDir = bundleEnv ? path.resolve(bundleEnv) : null;
    for (const d of [this.builtinDir, this.downloadedDir, this.manualImportDir, this.transformersCacheDir]) {
      fsSync.mkdirSync(d, { recursive: true });
    }
    if (this.bundleBuiltinDir) {
      try { fsSync.mkdirSync(this.bundleBuiltinDir, { recursive: true }); } catch {}
    }
  }

  onModuleDestroy() {
    for (const ctrl of this.abortCtrls.values()) {
      try { ctrl.abort("module_destroy"); } catch {}
    }
    this.abortCtrls.clear();
  }

  get transformersCacheDirAbs(): string { return this.transformersCacheDir; }

  async isModelReady(model: LyricsModel): Promise<boolean> {
    const dirs = this.getSearchDirsFor(model);
    for (const d of dirs) {
      if (HF_REQUIRED_MIN.every(f => fsSync.existsSync(path.join(d, f)))) return true;
    }
    return false;
  }

  async listStatus(): Promise<LyricsModelStatusRO[]> {
    const disk = await this.getDiskFreeBytes(path.dirname(this.downloadedDir));
    return LYRICS_MODEL.map(m => this.computeSingle(m, disk));
  }

  /** 触发后台下载，mirror=false 走官方源，true 走 hf-mirror */
  async triggerDownload(model: LyricsModel, mirror: boolean): Promise<void> {
    if (MODEL_BUILTIN_MASK[model]) throw new BadRequestException("内置模型不可重新下载");
    const st = this.computeSingle(model, 0);
    if (st.status === "downloading") throw new BadRequestException("已在下载中");
    if (st.status === "downloaded") throw new BadRequestException("已下载");
    if (st.disk_free_bytes != null && st.disk_free_bytes < MODEL_SIZE_BYTES[model] * 2) {
      throw new BadRequestException(
        `磁盘空间不足：剩余 ${Math.round(st.disk_free_bytes / 1024 / 1024)} MB，` +
        `模型需要 ${Math.round(MODEL_SIZE_BYTES[model] * 2 / 1024 / 1024)} MB（含临时文件预留）`,
      );
    }
    const ctrl = new AbortController();
    this.abortCtrls.set(model, ctrl);
    const prefix = mirror ? MODEL_MIRROR_REPO_PREFIX : MODEL_OFFICIAL_REPO_PREFIX;
    // 先切换状态到 downloading，广播一次
    this.downloadProgress.set(model, { downloadedBytes: 0, speedKbps: 0, etaSec: 0 });
    this.broadcast(model, this.computeSingle(model, 0));
    void this.runDownload(model, prefix, mirror, ctrl.signal).catch(err => {
      this.logger.error(`[${model}] 下载失败：${err?.message ?? String(err)}`);
      this.setError(model, err?.message ?? String(err));
    });
  }

  cancelDownload(model: LyricsModel): void {
    const ctrl = this.abortCtrls.get(model);
    if (!ctrl) return;
    ctrl.abort("user_cancel");
    this.abortCtrls.delete(model);
    this.downloadProgress.delete(model);
  }

  async deleteDownloaded(model: LyricsModel): Promise<number> {
    if (MODEL_BUILTIN_MASK[model]) throw new BadRequestException("内置模型不可删除");
    const dir = path.join(this.downloadedDir, repoDir(LOCAL_MODEL_REPO_ID[model]));
    if (!fsSync.existsSync(dir)) return 0;
    const size = await this.dirSize(dir);
    await fs.rm(dir, { recursive: true, force: true });
    // 同步刷新状态
    this.broadcastAllSoon();
    return size;
  }

  async rescanManual(): Promise<{ scanned: number; imported: number; skipped: number }> {
    let scanned = 0, imported = 0, skipped = 0;
    const names = await fs.readdir(this.manualImportDir).catch(() => [] as string[]);
    const exactDirs = new Map((Object.entries(LOCAL_MODEL_REPO_ID) as [LyricsModel, string][])
      .map(([m, repo]) => [repoDir(repo).toLowerCase(), m] as const));
    const bareDirs = new Map((Object.keys(LOCAL_MODEL_REPO_ID) as LyricsModel[])
      .map(m => [`whisper-${m}`.toLowerCase(), m] as const));
    for (const name of names) {
      scanned++;
      const full = path.join(this.manualImportDir, name);
      const st = await fs.stat(full).catch(() => null);
      if (!st || !st.isDirectory()) { skipped++; continue; }
      const valid = HF_REQUIRED_MIN.every(f => fsSync.existsSync(path.join(full, f)));
      if (!valid) { skipped++; continue; }
      // 匹配对应 model（精确 Xenova--whisper-<x> 优先，其次裸 whisper-<x>）
      const nk = name.toLowerCase();
      const matched: LyricsModel | undefined = exactDirs.get(nk) ?? bareDirs.get(nk);
      if (!matched) { skipped++; continue; }
      const repo = LOCAL_MODEL_REPO_ID[matched];
      const target = path.join(this.downloadedDir, repoDir(repo));
      if (fsSync.existsSync(target)) await fs.rm(target, { recursive: true, force: true });
      await fs.mkdir(path.dirname(target), { recursive: true });
      try { await fs.rename(full, target); } catch {
        await this.cpR(full, target);
        await fs.rm(full, { recursive: true, force: true });
      }
      imported++;
    }
    this.broadcastAllSoon();
    return { scanned, imported, skipped };
  }

  /** @internal 返回 engine 的模型根，优先 downloaded/manual，再 built-in，找不到抛错 */
  getResolvedModelDir(model: LyricsModel): string {
    for (const d of this.getSearchDirsFor(model)) {
      if (HF_REQUIRED_MIN.every(f => fsSync.existsSync(path.join(d, f)))) {
        return d;
      }
    }
    throw new Error(`[lyrics] 模型 ${model} 未就绪，请先下载或切换到内置 tiny/base`);
  }

  /** 是否允许该模型从远程下载（内置的不允许，避免断网误报） */
  isRemoteAllowedFor(model: LyricsModel): boolean { return !MODEL_BUILTIN_MASK[model]; }

  /** 本地根目录，按优先级：downloaded/manual/built-in/bundle-builtin */
  getSearchRoots(): string[] {
    const r = [this.downloadedDir, this.manualImportDir, this.builtinDir];
    if (this.bundleBuiltinDir) r.push(this.bundleBuiltinDir);
    return r;
  }

  /* ============================================================
     内部实现
  ============================================================ */

  private getSearchDirsFor(model: LyricsModel): string[] {
    const repo = repoDir(LOCAL_MODEL_REPO_ID[model]);
    const r = [
      path.join(this.downloadedDir, repo),
      path.join(this.manualImportDir, repo),
      path.join(this.builtinDir, repo),
    ];
    if (this.bundleBuiltinDir) r.push(path.join(this.bundleBuiltinDir, repo));
    return r;
  }

  private computeSingle(model: LyricsModel, diskFree: number): LyricsModelStatusRO {
    const repo = LOCAL_MODEL_REPO_ID[model];
    const builtin = path.join(this.builtinDir, repoDir(repo));
    const downloaded = path.join(this.downloadedDir, repoDir(repo));
    const manual = path.join(this.manualImportDir, repoDir(repo));
    const bundleBuiltin = this.bundleBuiltinDir ? path.join(this.bundleBuiltinDir, repoDir(repo)) : null;
    let status: LyricsModelStatus = "not_downloaded";
    const builtinWsOk = MODEL_BUILTIN_MASK[model] &&
      HF_REQUIRED_MIN.every(f => fsSync.existsSync(path.join(builtin, f)));
    const builtinBundleOk = MODEL_BUILTIN_MASK[model] && bundleBuiltin &&
      HF_REQUIRED_MIN.every(f => fsSync.existsSync(path.join(bundleBuiltin, f)));
    if (builtinWsOk || builtinBundleOk) status = "builtin";
    else if (HF_REQUIRED_MIN.some(f =>
      fsSync.existsSync(path.join(downloaded, f)) || fsSync.existsSync(path.join(manual, f)))) {
      const downloadedOk = HF_REQUIRED_MIN.every(f => fsSync.existsSync(path.join(downloaded, f)));
      const manualOk = HF_REQUIRED_MIN.every(f => fsSync.existsSync(path.join(manual, f)));
      if (downloadedOk || manualOk) status = "downloaded";
    }
    if (this.abortCtrls.has(model)) status = "downloading";
    if (this.errorMessages.has(model) && !(status === "downloading" || status === "downloaded" || status === "builtin")) {
      status = "error";
    }
    const dl = this.downloadProgress.get(model) || null;
    const sizeExpected = MODEL_SIZE_BYTES[model];
    return {
      model, repo_id: repo,
      status, size_bytes: sizeExpected,
      downloaded_bytes: dl?.downloadedBytes ?? null,
      progress: status === "downloading" && dl ? Math.min(99.9, (dl.downloadedBytes / sizeExpected) * 100) : null,
      speed_kbps: dl?.speedKbps ?? null,
      eta_sec: dl?.etaSec ?? null,
      error_message: (status === "error") ? (this.errorMessages.get(model) ?? null) : null,
      is_builtin: MODEL_BUILTIN_MASK[model],
      disk_free_bytes: diskFree || null,
      target_dir: this.downloadedDir,
      manual_import_available: fsSync.existsSync(this.manualImportDir),
    };
  }

  private readonly errorMessages = new Map<LyricsModel, string>();
  private setError(model: LyricsModel, msg: string) {
    this.errorMessages.set(model, msg);
    this.downloadProgress.delete(model);
    this.abortCtrls.delete(model);
    this.broadcast(model, this.computeSingle(model, 0));
  }

  private async runDownload(model: LyricsModel, prefix: string, mirror: boolean, signal: AbortSignal): Promise<void> {
    const repo = LOCAL_MODEL_REPO_ID[model];
    const apiBase = prefix.replace(/\/$/, "");
    const cdnBase = `${apiBase}/${repo}/resolve/main`;
    const targetDir = path.join(this.downloadedDir, repoDir(repo));
    await fs.mkdir(targetDir, { recursive: true });

    // 1. 拉文件清单（/api/models/<repo>/tree/main?recursive=true）
    const treeUrl = `${apiBase}/api/models/${repo}/tree/main?recursive=true`;
    let files: string[] = HF_REQUIRED_FILES.slice();
    try {
      const r = await fetchWithTimeout(treeUrl, { signal, timeoutMs: 15_000 });
      if (r.ok) {
        const json: any = await r.json();
        const list = Array.isArray(json) ? json : (json as any)?.files || [];
        files = list.filter((f: any) => f?.type === "file" && typeof f.path === "string").map((f: any) => f.path);
        if (!files.length) files = HF_REQUIRED_FILES.slice();
      }
    } catch (e: any) {
      if (!mirror) {
        this.logger.log(`[${model}] 官方源拉清单失败，自动切镜像：${e?.message ?? e}`);
        return this.runDownload(model, MODEL_MIRROR_REPO_PREFIX, true, signal);
      }
      throw e;
    }

    // 2. 按文件顺序下载，支持断点续传（仅已存在的同名且大小<远端 Content-Length）
    let totalDownloaded = 0;
    const filesToFetch = files.filter(p => !p.endsWith(".gitattributes") && !p.endsWith(".gitkeep"));
    const startedAt = Date.now();
    for (let i = 0; i < filesToFetch.length; i++) {
      const file = filesToFetch[i]!;
      const abs = path.join(targetDir, ...file.split("/"));
      await fs.mkdir(path.dirname(abs), { recursive: true });
      let existsBytes = 0;
      try { const st = await fs.stat(abs); existsBytes = st.isFile() ? st.size : 0; } catch {}
      const url = `${cdnBase}/${encodePath(file)}`;
      const headers: Record<string, string> = {};
      let resume = false;
      if (existsBytes > 0) { headers["Range"] = `bytes=${existsBytes}-`; resume = true; }
      this.logger.debug(`[${model}] 下载 ${file} ${resume ? `续传 bytes=${existsBytes}-` : "(新下载)"}`);
      let resp: Response;
      try {
        resp = await fetchWithTimeout(url, { headers, signal, timeoutMs: 10 * 60_000 });
      } catch (e: any) {
        if (!mirror) {
          this.logger.log(`[${model}] 官方源下载失败，自动切镜像：${e?.message ?? e}`);
          return this.runDownload(model, MODEL_MIRROR_REPO_PREFIX, true, signal);
        }
        throw e;
      }
      if (!resp.ok && !(resume && resp.status === 416)) {
        if (resp.status === 404) continue; // 可选文件缺失跳过
        throw new Error(`HTTP ${resp.status} ${resp.statusText} for ${url}`);
      }
      if (resp.status === 416) continue; // Already complete (Range no satisfiable)
      const contentLen = Number(resp.headers.get("Content-Length") || "0") || 0;
      const stream = resp.body as any as NodeJS.ReadableStream;
      const writeStream = fsSync.createWriteStream(abs, { flags: resume ? "r+" : "w", start: resume ? existsBytes : 0 });
      try {
        await this.pipeWithProgress(stream, writeStream, model, contentLen + existsBytes, totalDownloaded + existsBytes, startedAt);
        const st = await fs.stat(abs);
        totalDownloaded += st.size;
      } finally {
        try { writeStream.close(); } catch {}
      }
    }

    // 完成：校验核心文件，写状态
    const ok = HF_REQUIRED_MIN.every(f => fsSync.existsSync(path.join(targetDir, f)));
    if (!ok) throw new Error("下载完成但缺少核心文件，请重试");
    this.downloadProgress.delete(model);
    this.abortCtrls.delete(model);
    this.errorMessages.delete(model);
    this.broadcast(model, this.computeSingle(model, 0));
    this.logger.log(`[${model}] 下载完成`);
  }

  private pipeWithProgress(
    src: NodeJS.ReadableStream, dst: NodeJS.WritableStream,
    model: LyricsModel, expectedTotalBytes: number, startedAtBytes: number, startedAtMs: number,
  ): Promise<void> {
    return new Promise((resolve, reject) => {
      let got = 0;
      let lastTick = Date.now();
      let lastGot = 0;
      src.on("data", (chunk: Buffer) => {
        got += chunk.length;
        dst.write(chunk);
        const now = Date.now();
        if (now - lastTick < 500) return;
        const deltaMs = now - lastTick;
        const deltaB = got - lastGot;
        lastTick = now; lastGot = got;
        const speedKbps = deltaMs > 0 ? Math.round((deltaB / 1.024) / (deltaMs / 1000)) : 0;
        const totalGot = startedAtBytes + got;
        const etaSec = speedKbps > 0 ? Math.max(0, Math.round((Math.max(0, expectedTotalBytes - totalGot) / 1.024) / speedKbps)) : 0;
        const prog: DlProgress = { downloadedBytes: totalGot, speedKbps, etaSec };
        this.downloadProgress.set(model, prog);
        // 广播状态
        this.broadcast(model, this.computeSingle(model, 0));
      });
      src.on("end", () => {
        try { dst.end(); } catch {}
        resolve();
      });
      src.on("error", reject);
      dst.on("error", reject);
    });
  }

  private broadcast(model: LyricsModel, status: LyricsModelStatusRO) {
    try { (this.gateway as any).wss?.server?.to(`${this.wsRoomPrefix}${model}`)?.emit?.("status", status); } catch {}
    try { (this.gateway as any).server?.to(`${this.wsRoomPrefix}${model}`)?.emit?.("status", status); } catch {}
  }

  private broadcastAllSoon() {
    void this.listStatus().then(list => {
      for (const s of list) this.broadcast(s.model, s);
    }).catch(() => {});
  }

  private async getDiskFreeBytes(p: string): Promise<number> {
    try {
      // Node 22 fs.statfs 可用，否则退化返回 0（UI 不展示负数警告）
      const sfs: any = await (fs as any).statfs?.(p).catch(() => null);
      if (!sfs) return 0;
      const bavail = Number(sfs.bavail ?? sfs.f_bavail ?? 0);
      const bsize = Number(sfs.bsize ?? sfs.f_bsize ?? 4096);
      return bavail * bsize;
    } catch { return 0; }
  }

  private async dirSize(dir: string): Promise<number> {
    const stack = [dir];
    let total = 0;
    while (stack.length) {
      const cur = stack.pop()!;
      const names = await fs.readdir(cur).catch(() => [] as string[]);
      for (const n of names) {
        const f = path.join(cur, n);
        const st = await fs.stat(f).catch(() => null);
        if (!st) continue;
        if (st.isDirectory()) stack.push(f);
        else total += st.size;
      }
    }
    return total;
  }

  private async cpR(src: string, dst: string): Promise<void> {
    await fs.mkdir(dst, { recursive: true });
    const names = await fs.readdir(src);
    for (const n of names) {
      const s = path.join(src, n), d = path.join(dst, n);
      const st = await fs.stat(s);
      if (st.isDirectory()) await this.cpR(s, d);
      else await fs.copyFile(s, d);
    }
  }
}

/* ------------------------------ helpers ------------------------------ */

function repoDir(repo: string): string { return repo.replace(/\//g, "--"); }
function encodePath(p: string): string { return p.split("/").map(encodeURIComponent).join("/"); }

function fetchWithTimeout(url: string, opts: RequestInit & { timeoutMs: number }): Promise<Response> {
  const ctrl = new AbortController();
  const signals: AbortSignal[] = [ctrl.signal];
  if (opts?.signal) signals.push(opts.signal as AbortSignal);
  const combined = anySignal(signals);
  const t = setTimeout(() => ctrl.abort("timeout"), opts.timeoutMs);
  return fetch(url, { ...opts, signal: combined }).finally(() => clearTimeout(t));
}

function anySignal(signals: AbortSignal[]): AbortSignal {
  const ctrl = new AbortController();
  for (const s of signals) {
    if (s.aborted) { ctrl.abort(s.reason); return ctrl.signal; }
    s.addEventListener("abort", () => ctrl.abort(s.reason), { once: true });
  }
  return ctrl.signal;
}
