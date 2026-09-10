# AirTone Studio - Lyrics Transcription 转录歌词功能模块 技术开发方案

> 文档版本：v1.1（确认版 · 仅 L-P0 范围）
> 创建日期：2026-09-09
> 状态：**确认版（待开发）**
> 依赖文档：[PRD v1.1](./AirTone-Studio-Music-to-Lyrics-PRD-v1.0.md)
> 对齐文档：[AirTone-Studio-Tech-Arch-v2.0.md](../AirTone-Studio-Tech-Arch-v2.0.md)
> 范围声明：**仅包含 PRD §0 L-P0 MVP 范围；L-P1/P2 所有特性不在本方案中预留代码结构，待 P0 稳定后单列文档重新设计。

---

## 0. 技术路线选型（确认结论）

### 0.1 关于「原生编译」的澄清

> **用户核心疑问：`@xenova/transformers.js` 是「原生编译」吗？会跨平台编译出错吗？**
>
> 答：**不是 C/C++ 原生编译（不需要 node-gyp / VS Build Tools / CMake）。因此不会有跨平台编译问题 ✅。**

技术原理框图：

```
@xenova/transformers.js（P0 确认采用）
├── 分发形态：npm 包（纯 TypeScript + JavaScript）
│   ├── pnpm add 直接下载，下载到 node_modules 后即可用
│   └── 无任何 postinstall / node-gyp rebuild / CMake 步骤
│
├── 推理后端 = onnxruntime-web（.wasm 预编译二进制）
│   ├── .wasm = HuggingFace 官方提前编译好的 WebAssembly SIMD 单文件
│   ├── 跨平台通用：Windows / macOS / Linux **同一份 .wasm**（WASM 平台无关字节码）
│   └── 无需本机构建工具链
│
├── 模型权重 = Whisper ONNX INT8 量化 .onnx 文件
│   ├── 平台无关：同一份 .onnx 全平台通用
│   └── Tiny+Base 随 pkg 内置；Small+ 通过应用内三层引导下载
│
└── pkg 打包：
    ├── .wasm 文件 → pkg.assets glob 复制（资源文件，跨平台同一份即可）
    ├── .onnx 模型 → pkg.assets glob 复制（资源文件）
    └── .ts/.js 代码 → pkg 正常 snapshotted（零改造）

※ VS Build Tools / CMake / 平台特定 .node 文件：本方案 0 个
※ 与 Stem 模块 demucs native addon 踩坑路径完全不同 → 跨平台编译风险=0
```

### 0.2 候选方案对比（已确认结论 = 方案 A）

| 维度 | 方案 A：`@xenova/transformers.js`（✅ P0 确认） | 方案 B：`whisper.cpp` Native Addon（P0 不做） | 方案 C：`faster-whisper` Python（P0 不做） |
|---|---|---|---|
| **跨平台编译风险** | 🟢 0（npm 即装即用，.wasm 跨平台通用 1 份） | 🔴 高（node-gyp + CMake + VS Build Tools 17+；.node 每平台单独编译） | 🔴 极高（Python 子进程无法 pkg 单 EXE） |
| **pkg 打包** | 🟢 零改造，assets glob 即可 | 🟡 复杂（.node 要处理 pkg.scripts/assets；每平台分别打） | ❌ 不可行 |
| **性能 Base·3min** | 25-35s（WASM SIMD）/ ~15s（WebGPU RTX 5090 可选） | 12-18s（更快 1.5x，但 P0 不为性能牺牲稳定性） | — |
| **Node ABI 兼容** | 🟢 完全（WASM 与 Node 版本无关） | 🔴 Node 20→22 要重新编译 .node | — |
| **P0 工期确定性** | 🟢 1.5 周（7 人日）确定 | 🔴 ±3-5 天浮动（编译排错） | — |

> 🔖 **关于「原生更好」的后续路径**：P0 交付后如确认性能瓶颈，再单独列「Lyrics-P1 whisper.cpp 高性能引擎集成方案」，作为双引擎切换开关（设置页可切，默认仍 transformers.js 保证兼容）。P0 不为未来可能性预留抽象代码，仅 engine.ts 保留 interface，避免过度设计。

---

## 1. 整体技术架构（仅 L-P0）

### 1.1 现有架构融合点

```
NestJS 11 API Server (Fastify)
├── BullMQ Queues (memory / redis)
│   ├── mastering / aerotone / stem / vocal_enhance（现有）
│   └── lyrics ← ✅ NEW，默认 concurrency=1（ASR 内存占用高）
│
├── Modules（现有不变）
│   └── LyricsModule ← ✅ NEW
│       ├── lyrics.controller.ts        upload / create / save-edits / restore-ai / download / download-zip / models.*
│       ├── lyrics.service.ts           上传 / 创建任务 / 入队 / 保存编辑 / 模型下载管理
│       ├── processors/lyrics.processor.ts  BullMQ Processor：5 步流程
│       └── engines/
│           ├── asr-engine.interface.ts     P0 仅 1 个实现，仅 interface 防后续切换
│           ├── asr-transformers.engine.ts  P0 默认 transformers.js Whisper
│           ├── vad-silero.engine.ts        长音频（>5min）VAD 切分（transformers.js 内置模型或 @xenova/silero-vad-onnx）
│           ├── post-processor.ts           标点微调（去句末多空格/统一全半角）
│           └── export-formats.ts           5 种格式导出 + ZIP
│
└── Realtime Gateway（task-progress.gateway.ts）✅ 零修改，复用 module=lyrics
```

### 1.2 Monorepo 变更清单（L-P0）

| 位置 | 变更类型 | 说明 |
|---|---|---|
| `packages/shared/src/task.dto.ts` | 修改 | `TASK_MODULE` 追加 `"lyrics"` |
| `packages/shared/src/lyrics.dto.ts` | 新增 | Zod Schema + TS 类型（L-P0 范围） |
| `packages/shared/src/index.ts` | 修改 | `export * from "./lyrics.dto.js"` |
| `apps/api/package.json` | 修改 | `dependencies`：`@xenova/transformers`、`onnxruntime-node`（Node native ONNX，比 WASM 更快 2x） |
| `apps/api/src/app.module.ts` | 修改 | ① `BullModule.registerQueue` 加 `{ name: "lyrics" }`；② `imports` 加 `LyricsModule` |
| `apps/api/src/modules/lyrics/` | 新增目录 | Module 完整代码 |
| `apps/web/src/App.tsx` | 修改 | 路由追加 `/lyrics/create`；`/tasks/:taskId` module="lyrics" 渲染歌词编辑器组件 |
| `apps/web/src/pages/Lyrics/Create/index.tsx` | 新增 | Create 页（Tab 上传/最近分轨选择 + 参数 + 模型未下载引导卡） |
| `apps/web/src/components/LyricsEditor/` | 新增 | LyricsEditorTable + LyricsEditorProvider(undo/redo) + ConfidenceHeatmap + ExportBar |
| `apps/web/src/i18n/locales/{zh,en,ja}/lyrics.json` | 新增 | 三语翻译（60-80 键） |
| `apps/api/package.json` `pkg.assets` | 修改 | 显式 glob 内置 Tiny/Base 模型目录 + onnxruntime .wasm/.node 文件 |
| `apps/api/src/modules/diagnostics/diagnostics.service.ts` | 修改 | `selftest()` 追加 lyrics 锚点用例（3s 合成语音 → WER<10%） |

### 1.3 模型目录与打包策略（L-P0 关键 · 三层引导的技术实现）

```
工作目录（运行时）
└── data/
    ├── uploads/        （现有）
    ├── exports/        （现有）
    ├── ir/             （现有）
    └── models/         ← ✅ NEW
        ├── built-in/           ← pkg.assets 打包进来的「内置模型」（tiny/base，用户不可删）
        │   ├── Xenova--whisper-tiny.int8/
        │   └── Xenova--whisper-base.int8/
        ├── downloaded/         ← 用户在应用内点下载的 Small/Medium/Large-v3（可删）
        │   ├── Xenova--whisper-small.int8/
        │   └── ...
        ├── manual-import/      ← 用户手动拖放 .onnx 文件导入（扫描目录）
        └── transformers-cache/ ← 留给 @xenova/transformers 默认 TRANSFORMERS_CACHE（兜底）
```

**模型查找顺序（按优先级）**：
`{workspace}/data/models/downloaded` → `{workspace}/data/models/manual-import` → `{workspace}/data/models/built-in` → pkg 内部资产 built-in → `process.env.TRANSFORMERS_CACHE` → 下载

**pkg 打包 assets 配置（apps/api/package.json 追加）**：

```jsonc
"pkg": {
  "assets": [
    "../web/dist/**/*",
    "node_modules/ffmpeg-static/*",
    "node_modules/ffprobe-static/*",
    "assets/ir/**/*",
    // NEW: onnxruntime-node 原生 .node 二进制（比 WASM 快 2x）
    "node_modules/onnxruntime-node/bin/**/*",
    "node_modules/onnxruntime-web/dist/*.wasm",
    // NEW: transformers.js tokenizers wasm
    "node_modules/@xenova/transformers/src/**/*.wasm",
    "node_modules/@xenova/transformers/dist/**/*.wasm",
    // NEW: 内置 Whisper Tiny+Base 模型（开发期下载一次后拷入 data/models/built-in 即被打包
    "../../data/models/built-in/**/*"
  ],
  "scripts": [],
  "targets": ["node20-win-x64"]
}
```

---

## 2. packages/shared DTO 设计（L-P0 精简版）

### 2.1 `lyrics.dto.ts`

```typescript
// packages/shared/src/lyrics.dto.ts
import { z } from "zod";

/* ============================
   枚举常量
============================ */

export const LYRICS_MODEL = [
  "tiny",
  "base",
  "small",
  "medium",
  "large-v3",
] as const;
export type LyricsModel = typeof LYRICS_MODEL[number];

export const LYRICS_GRANULARITY = [
  "segment",
  "word",
] as const;
export type LyricsGranularity = typeof LYRICS_GRANULARITY[number];
// P0 移除 char 字级

export const LYRICS_VAD_MODE = [
  "silero",
  "energy",
  "none",
] as const;
export type LyricsVadMode = typeof LYRICS_VAD_MODE[number];

export const LYRICS_OUTPUT_FORMAT = [
  "lrc",
  "srt",
  "vtt",
  "json",
  "txt",
] as const;
export type LyricsOutputFormat = typeof LYRICS_OUTPUT_FORMAT[number];
// P0 移除 ass

export const MODEL_BUILTIN_MASK: Record<LyricsModel, boolean> = {
  "tiny":     true,   // 内置
  "base":     true,   // 内置
  "small":    false,  // 需下载
  "medium":   false,  // 需下载
  "large-v3": false,  // 需下载
};

export const MODEL_SIZE_BYTES: Record<LyricsModel, number> = {
  "tiny":      40 * 1024 * 1024,
  "base":      80 * 1024 * 1024,
  "small":    244 * 1024 * 1024,
  "medium":   769 * 1024 * 1024,
  "large-v3": 1536 * 1024 * 1024,
};

export const MODEL_REPO_ID: Record<LyricsModel, string> = {
  "tiny":     "Xenova/whisper-tiny.int8",
  "base":     "Xenova/whisper-base.int8",
  "small":    "Xenova/whisper-small.int8",
  "medium":   "Xenova/whisper-medium.int8",
  "large-v3": "Xenova/whisper-large-v3.int8",
};
export const MODEL_MIRROR_REPO_PREFIX = "https://hf-mirror.com/";
export const MODEL_OFFICIAL_REPO_PREFIX = "https://huggingface.co/";

/* ============================
   词级 / 句级结构
============================ */

export const LYRICS_WORD_SCHEMA = z.object({
  start: z.number().min(0),
  end: z.number().min(0),
  word: z.string().min(1),
  prob: z.number().min(0).max(1),
});
export type LyricsWord = z.infer<typeof LYRICS_WORD_SCHEMA>;

export const LYRICS_SEGMENT_SCHEMA = z.object({
  id: z.number().int().min(0),
  start: z.number().min(0),
  end: z.number().min(0),
  text: z.string(),
  confidence: z.number().min(0).max(1),
  words: z.array(LYRICS_WORD_SCHEMA).optional(),
});
export type LyricsSegment = z.infer<typeof LYRICS_SEGMENT_SCHEMA>;

export const LYRICS_RESULT_SCHEMA = z.object({
  task_id: z.string().optional(),
  language: z.string().min(1),
  language_probability: z.number().min(0).max(1).default(1),
  duration_sec: z.number().min(0),
  segments: z.array(LYRICS_SEGMENT_SCHEMA),
  full_text: z.string(),
});
export type LyricsResult = z.infer<typeof LYRICS_RESULT_SCHEMA>;

/* ============================
   Payload（用户参数，P0 简化
============================ */

export const LYRICS_PAYLOAD_SCHEMA = z.object({
  model: z.enum(LYRICS_MODEL).default("base"),
  language: z.enum([null,"zh","en","ja","ko"]).nullable().default(null),  // P0 前端仅暴露 5 项；null=auto
  timestamp_granularity: z.enum(LYRICS_GRANULARITY).default("segment"),
  punctuation: z.boolean().default(true),
  vad_mode: z.enum(LYRICS_VAD_MODE).default("silero"),
  vad_threshold: z.number().min(-50).max(-10).default(-30),   // energy 模式生效
  initial_prompt: z.string().max(512).optional(),
});
// P0 移除 remove_fillers / normalize_oral（归入 P1 方案，暂不做）
export type LyricsPayload = z.infer<typeof LYRICS_PAYLOAD_SCHEMA>;

/* ============================
   Create Body
============================ */

export const CREATE_LYRICS_BODY_SCHEMA = z.object({
  title: z.string().min(1).max(255),
  input_object_key: z.string().min(1).max(512),
  output_formats: z.array(z.enum(LYRICS_OUTPUT_FORMAT)).min(1)
    .default(["lrc","srt","json","txt","vtt"]),
  payload: LYRICS_PAYLOAD_SCHEMA,
});
export type CreateLyricsBody = z.infer<typeof CREATE_LYRICS_BODY_SCHEMA>;

/* ============================
   Save Edits（保存用户修订）
============================ */

export const SAVE_LYRICS_EDITS_SCHEMA = z.object({
  segments: z.array(LYRICS_SEGMENT_SCHEMA),
});
export type SaveLyricsEditsBody = z.infer<typeof SAVE_LYRICS_EDITS_SCHEMA>;

/* ============================
   Reports（存入 TaskEntity.reports.lyrics
============================ */

export const LYRICS_REPORT_SCHEMA = z.object({
  engine: z.literal("transformers.js"),
  model: z.enum(LYRICS_MODEL),
  model_path: z.string().optional(),
  detected_language: z.string(),
  language_probability: z.number().min(0).max(1),
  segment_count: z.number().int().min(0),
  word_count: z.number().int().min(0),
  avg_confidence: z.number().min(0).max(1),
  low_confidence_ratio: z.number().min(0).max(1),
  processing_wall_ms: z.number().int().min(0),
  realtime_factor: z.number().min(0),
  vad_speech_ratio: z.number().min(0).max(1).optional(),
});
export type LyricsReport = z.infer<typeof LYRICS_REPORT_SCHEMA>;

/* ============================
   模型管理 API
============================ */

export const LYRICS_MODEL_STATUS = [
  "builtin",        // 内置（不可删）
  "downloaded",     // 已下载
  "downloading",    // 下载中
  "not_downloaded", // 未下载
  "error",          // 错误
] as const;
export type LyricsModelStatus = typeof LYRICS_MODEL_STATUS[number];

export const LYRICS_MODEL_STATUS_SCHEMA = z.object({
  model: z.enum(LYRICS_MODEL),
  repo_id: z.string(),
  status: z.enum(LYRICS_MODEL_STATUS),
  size_bytes: z.number().int().min(0),
  downloaded_bytes: z.number().int().min(0).nullable(),
  progress: z.number().min(0).max(100).nullable(),   // 百分比
  speed_kbps: z.number().min(0).nullable(),          // KB/s，下载中展示
  eta_sec: z.number().int().min(0).nullable(),
  error_message: z.string().nullable(),
  is_builtin: z.boolean(),
  disk_free_bytes: z.number().int().min(0).nullable(),
  target_dir: z.string(),
  manual_import_available: z.boolean(),
});
export type LyricsModelStatusRO = z.infer<typeof LYRICS_MODEL_STATUS_SCHEMA>;

export const LYRICS_DOWNLOAD_MODEL_BODY_SCHEMA = z.object({
  mirror: z.boolean().default(false), // false=官方源；true=国内 hf-mirror
});
export type LyricsDownloadModelBody = z.infer<typeof LYRICS_DOWNLOAD_MODEL_BODY_SCHEMA>;
```

### 2.2 `task.dto.ts` 需修改点

```typescript
// packages/shared/src/task.dto.ts  L1-12 追加：
export const TASK_MODULE = [
  "smart_mastering",
  "aerotone",
  "stem_separation",
  "vocal_enhance",
  "music_remaster",
  "stem_studio",
  "lyrics",    // ✅ NEW
] as const;
```

---

## 3. 后端 LyricsModule 详细设计

### 3.1 `lyrics.module.ts`（参考 StemModule，结构一致）

```typescript
@Module({
  imports: [
    TypeOrmModule.forFeature([TaskEntity]),
    BullModule.registerQueue({ name: "lyrics" }),
    SettingsModule,
    LicenseModule,
  ],
  providers: [LyricsService, LyricsProcessor, ModelDownloadManager],
  controllers: [LyricsController],
  exports: [LyricsService, LyricsProcessor],
})
export class LyricsModule {}
```

### 3.2 `lyrics.controller.ts`（完整 REST 列表）

| Method | Path | 说明 | Body / 返回 |
|---|---|---|---|
| POST | `/lyrics/upload` | multipart `file` 字段 | 复用 Stem 模式：`{ input_object_key, size }` |
| POST | `/lyrics/recent-inputs` | 创建页 Tab「最近分轨/母带输出列表」返回最近 10 条 Stem/Mastering COMPLETED 任务的 `{taskId, title, outputKey=vocals.wav 或 mastered wav, duration_sec, module}` | Query `?limit=10` |
| POST | `/lyrics/create` | 创建任务 | `CreateLyricsBody` → `{ taskId }`；若 `payload.model` 未下载 → 422 `{ code: "MODEL_NOT_READY", model, status }` 引导卡展示 |
| POST | `/lyrics/tasks/:id/save-edits` | 保存用户编辑并重写导出文件 | `SaveLyricsEditsBody` → `{ ok: true, regenerated: OutputFormat[] }` |
| POST | `/lyrics/tasks/:id/restore-ai` | 恢复 AI 原始结果 | `{ ok: true, segmentCount: N }` |
| GET | `/lyrics/tasks/:id/download/:format` | 单格式下载（StreamableFile） | `format ∈ LYRICS_OUTPUT_FORMAT`；Content-Disposition UTF-8 BOM 文件名 |
| GET | `/lyrics/tasks/:id/download-zip` | 打包全部格式 zip（archiver） | Stream zip |
| GET | `/lyrics/models/status` | 所有 5 档模型状态完整列表（设置页/创建页共用） | `LyricsModelStatusRO[]` |
| GET | `/lyrics/models/:model/status` | 单档模型状态（创建页轮询/WS 推送时也可用） | `LyricsModelStatusRO` |
| POST | `/lyrics/models/:model/download` | 触发后台下载（支持 WS `lyrics-model` 事件推进度） | `LyricsDownloadModelBody` |
| POST | `/lyrics/models/:model/download/cancel` | 取消下载 | `{ ok: true }` |
| DELETE | `/lyrics/models/:model` | 删除已下载（builtin 禁止 → 400） | `{ ok: true, freed_bytes: N }` |
| POST | `/lyrics/models/rescan-manual` | 扫描 `models/manual-import/` 目录（用户手动拖入 .onnx） | `{ scanned: 3, imported: 2, skipped: 1 }` |

### 3.3 `processors/lyrics.processor.ts`（5 步 BullMQ Processor）

```typescript
const STEPS: DspStep[] = [
  { key: "prepare",   label: "准备输入（16kHz mono WAV）", progressStart: 0,  progressEnd: 10 },
  { key: "vad",       label: "VAD 语音活动检测与切分",     progressStart: 10, progressEnd: 20 },
  { key: "transcribe",label: "Whisper 转写（逐段推进）",   progressStart: 20, progressEnd: 90 },
  { key: "post",      label: "后处理：统一标点/全半角",    progressStart: 90, progressEnd: 95 },
  { key: "export",    label: "导出 5 种格式",             progressStart: 95, progressEnd: 100 },
];

@Processor("lyrics", { concurrency: 1 })
export class LyricsProcessor extends BaseDspProcessor<LyricsPayload> {
  protected steps = STEPS;

  async process(job: Job) {
    return super.runJob(job, async (ctx) => {
      // Step 1: 16kHz mono 16bit WAV
      this.pushProgress(ctx.taskId, 0, 0, STEPS[0]);
      const prepared = await this.prepare16kMono(ctx);
      const inputWav = readWav(fs.readFileSync(prepared));
      this.pushProgress(ctx.taskId, 0, 100, STEPS[0]);

      // Step 2: VAD 切分 chunks
      this.pushProgress(ctx.taskId, 1, 0, STEPS[1]);
      const chunks = await sileroVadSplit(prepared, {
        mode: ctx.payload.vad_mode,
        energyThresholdDb: ctx.payload.vad_threshold,
        maxChunkSec: 30, overlapSec: 2,
      });
      // 若用户选 vad_mode=none 且音频 ≤30min → 整个音频 1 chunk
      const finalChunks = (ctx.payload.vad_mode === "none" && inputWav.durationSec <= 1800)
        ? [{ start: 0, end: inputWav.durationSec, buffer: fs.readFileSync(prepared) }]
        : chunks;
      this.pushProgress(ctx.taskId, 1, 100, STEPS[1]);

      // Step 3: ASR 逐段转写
      this.pushProgress(ctx.taskId, 2, 0, STEPS[2]);
      const t0 = Date.now();
      const engine = await getAsrEngine(ctx.payload.model);
      let detectedLang = ctx.payload.language || "";
      let langProb = 1.0;
      const rawSegs: LyricsSegment[] = [];
      for (let i = 0; i < finalChunks.length; i++) {
        const c = finalChunks[i]!;
        const r = await engine.transcribeChunk(c.buffer, {
          language: ctx.payload.language || undefined,
          returnTimestamps: ctx.payload.timestamp_granularity === "word" ? "word" : true,
          initialPrompt: ctx.payload.initial_prompt,
        });
        r.segments.forEach(s => {
          s.start += c.start; s.end += c.start;
          s.words?.forEach(w => { w.start += c.start; w.end += c.start });
          rawSegs.push(s);
        });
        if (!detectedLang && r.detectedLanguage) {
          detectedLang = r.detectedLanguage; langProb = r.languageProbability ?? 1;
        }
        this.pushProgress(ctx.taskId, 2, ((i+1)/finalChunks.length)*100, STEPS[2]);
      }
      const wallMs = Math.max(1, Date.now() - t0);
      this.pushProgress(ctx.taskId, 2, 100, STEPS[2]);

      // Step 4: 后处理（P0 仅轻量：合并相邻重叠时间戳、统一全半角、去首尾空格）
      this.pushProgress(ctx.taskId, 3, 0, STEPS[3]);
      const segments = postProcessSegments(rawSegs, { punctuation: ctx.payload.punctuation });
      // 重新编号 id
      segments.forEach((s,i) => s.id = i);
      this.pushProgress(ctx.taskId, 3, 100, STEPS[3]);

      // Step 5: 汇总 result + 5 格式导出
      this.pushProgress(ctx.taskId, 4, 0, STEPS[4]);
      const result: LyricsResult = {
        task_id: ctx.taskId,
        language: detectedLang || "en",
        language_probability: langProb,
        duration_sec: inputWav.durationSec,
        segments,
        full_text: segments.map(s => s.text).join(" "),
      };
      // 存 AI 原始备份（restore-ai 恢复用）
      await fsPromises.writeFile(
        path.join(ctx.outputDir!, "lyrics_result_original.json"),
        JSON.stringify(result, null, 2),
      );
      const outputs = await exportLyricsAllFormats(result, {
        outputDir: ctx.outputDir!,
        taskTitle: ctx.title || "lyrics",
        formats: ctx.outputFormats as LyricsOutputFormat[],
        exportRootAbs: (await this.settings.getEffective()).default_export_dir,
        ws: process.env.AIRTONE_WORKSPACE_ROOT?.trim()
          ? path.resolve(process.env.AIRTONE_WORKSPACE_ROOT.trim()) : process.cwd(),
      });
      this.pushProgress(ctx.taskId, 4, 100, STEPS[4]);

      // reports
      const confs = segments.map(s => s.confidence).filter(isFinite);
      const avgConf = confs.length ? confs.reduce((a,b)=>a+b,0)/confs.length : 0;
      const lowConfCount = confs.filter(c => c < 0.7).length;
      const totalWords = segments.reduce((s, seg) => s + (seg.words?.length ?? countApproxWords(seg.text, result.language)), 0);
      const speechRatio = finalChunks.reduce((s, c) => s + (c.end - c.start), 0) / Math.max(inputWav.durationSec, 0.001);

      return {
        outputs,
        reports: {
          lyrics: {
            engine: "transformers.js",
            model: ctx.payload.model,
            model_path: engine.getModelPath(),
            detected_language: result.language,
            language_probability: result.language_probability,
            segment_count: segments.length,
            word_count: totalWords,
            avg_confidence: avgConf,
            low_confidence_ratio: confs.length ? lowConfCount / confs.length : 0,
            processing_wall_ms: wallMs,
            realtime_factor: inputWav.durationSec / (wallMs / 1000),
            vad_speech_ratio: Math.min(1, speechRatio),
          } satisfies LyricsReport,
          lyrics_result: result,
        },
        durationSec: Math.round(inputWav.durationSec),
      };
    });
  }

  private prepare16kMono(ctx): Promise<string> {
    // 复用 StemProcessor 模式：fluent-ffmpeg → 16kHz mono pcm_s16le
  }
}
```

### 3.4 `engines/asr-transformers.engine.ts`（P0 默认引擎 · 关键实现）

**3 个设计决策**：

1. **`onnxruntime-node`（非 onnxruntime-web）**：Node 22 原生 CPU 执行 .onnx 比 WASM 快 2x。onnxruntime-node 包自带预编译 `.node`（Windows/macOS/Linux 均预编好，**不需要本机编译**，npm 安装时自动选择对应平台文件）。这点非常关键：避免了 onnxruntime-web 在 Node 下 WASM 的性能损失，同时保持零 VS Build Tools。
2. **transformers.js 自定义 cache_dir**：通过 `env.localModelPath` + `env.allowLocalModelsOnly`（builtin 时）先找本地目录，再 fallback 官方源；避免 pkg 后 snapshot 路径错。
3. **单例模型缓存**：`Map<modelName, Promise<pipeline>>` 全局单例，防止反复 load 模型（每次 load 耗时 2-5s）。

```typescript
// engines/asr-transformers.engine.ts
import * as path from "path";
import * as fs from "fs";
import type { LyricsSegment } from "@airtone/shared";
import { getModelPaths, type LyricsModel } from "@airtone/shared";
import { ModelDownloadManager } from "./model-download.manager";

export interface TranscribeChunkResult {
  text: string;
  segments: LyricsSegment[];
  detectedLanguage?: string;
  languageProbability?: number;
}

export interface AsrEngine {
  getModelPath(): string;
  transcribeChunk(bufferWav: Buffer, opts: {
    language?: string;
    returnTimestamps: boolean | "word";
    initialPrompt?: string;
  }): Promise<TranscribeChunkResult>;
}

let PIPELINE_CACHE: Map<string, Promise<any>> = new Map();

export class TransformersAsrEngine implements AsrEngine {
  constructor(
    private readonly model: LyricsModel,
    private readonly mgr: ModelDownloadManager,
  ) {}

  getModelPath(): string {
    return this.mgr.getResolvedModelDir(this.model);
  }

  async transcribeChunk(
    bufferWav16kMono: Buffer,
    opts: { language?: string; returnTimestamps: boolean | "word"; initialPrompt?: string },
  ): Promise<TranscribeChunkResult> {
    const repoId = MODEL_REPO_ID[this.model];
    const cacheKey = `${repoId}`;
    if (!PIPELINE_CACHE.has(cacheKey)) {
      const loadP = (async () => {
        // 1. 让 transformers.js 优先从本地已解析模型目录找 → 找不到才下载
        const { env, pipeline } = await import("@xenova/transformers");
        env.localModelPath = this.mgr.getSearchRoots();
        env.cacheDir = this.mgr.transformersCacheDir;
        env.allowRemoteModels = this.mgr.isRemoteAllowedFor(this.model);
        env.allowLocalModels = true;
        env.backends.onnx.runtime = "onnxruntime-node"; // 🔑 用 node native .onnx 执行，比 wasm 快 2x
        return pipeline("automatic-speech-recognition", repoId, {
          progress_callback: () => {},
          dtype: "fp32",
          device: "cpu",
        });
      })();
      PIPELINE_CACHE.set(cacheKey, loadP);
    }
    const pipe = await PIPELINE_CACHE.get(cacheKey)!;

    // Buffer → Float32Array
    const audio = wavBufToFloat32Mono16k(bufferWav16kMono);
    const raw = await pipe(audio, {
      language: opts.language,
      return_timestamps: opts.returnTimestamps,
      initial_prompt: opts.initialPrompt,
      chunk_length_s: 30,
      stride_length_s: 5,
      generate_kwargs: opts.returnTimestamps === "word" ? { return_word_timestamps: true } : undefined,
    });
    const segments: LyricsSegment[] = (raw.chunks || []).map((c: any, i: number) => ({
      id: i,
      start: c.timestamp?.[0] ?? 0,
      end:   c.timestamp?.[1] ?? 0,
      text:  (c.text ?? "").trim(),
      confidence: c.confidence ?? 0.8,
      words: c.words?.map((w: any) => ({
        start: w.timestamp?.[0] ?? 0,
        end:   w.timestamp?.[1] ?? 0,
        word:  (w.text ?? "").trim(),
        prob:  w.probability ?? w.confidence ?? 0.8,
      })),
    }));
    return {
      text: raw.text ?? "",
      segments,
      detectedLanguage: raw.language,
      languageProbability: raw.language_probability,
    };
  }
}

function wavBufToFloat32Mono16k(buf: Buffer): Float32Array {
  // 跳过 44 字节 WAV header（processor 在 Step1 已确保 16kHz mono 16bit）
  const pcm = new Int16Array(buf.buffer, buf.byteOffset + 44, (buf.length - 44) >> 1);
  const out = new Float32Array(pcm.length);
  for (let i = 0; i < pcm.length; i++) out[i] = pcm[i]! / 32768;
  return out;
}
```

### 3.5 `engines/model-download.manager.ts`（模型下载 + 三层引导后端核心）

职责：
- 解析 3 个模型目录（built-in / downloaded / manual-import）
- 按优先级返回每个模型当前状态（`LyricsModelStatusRO[]`）
- 触发下载：后台 `node-fetch` / `undici` 流式下载 HuggingFace / HF-Mirror 的每个 .onnx / .json / tokenizer 文件，支持取消、进度（KB/s、ETA、%）、断点续传（本地文件已下载字节数 seek skip）
- 下载进度通过单独 WebSocket 房间 `lyrics-model:{model}` 推送（复用现有 gateway，加房间前缀）
- 失败自动切镜像；再失败标记 error；手动导入 rescan
- built-in 模型不可删除、不可重新下载（仅可「校验文件完整性」MD5 对一遍）

```typescript
@Injectable()
export class ModelDownloadManager implements OnModuleDestroy {
  /** 正在下载的 AbortController，key = model，取消用 */
  private readonly abortCtrls = new Map<LyricsModel, AbortController>();

  constructor(
    private settings: SettingsService,
    private gateway: TaskProgressGateway,
  ) {}

  /** 5 档模型状态列表 */
  async listStatus(): Promise<LyricsModelStatusRO[]> {
    const eff = await this.settings.getEffective();
    const ws = this.resolveWorkspace();
    const disk = await this.getDiskFreeBytes(path.join(ws, "data", "models"));
    return LYRICS_MODEL.map(m => this.computeSingleStatus(m, ws, disk));
  }

  /** 触发后台下载（mirror 为 true 则走 hf-mirror.com） */
  async triggerDownload(model: LyricsModel, mirror: boolean): Promise<void> {
    if (MODEL_BUILTIN_MASK[model]) throw new BadRequestException("内置模型无需下载");
    const existing = (await this.listStatus()).find(s => s.model === model)!;
    if (existing.status === "downloading") throw new BadRequestException("正在下载中");
    // 磁盘空间校验（2x 预留防下载解压爆盘）
    if (existing.disk_free_bytes && existing.disk_free_bytes < existing.size_bytes * 2) {
      throw new BadRequestException(`磁盘空间不足，需要约 ${(existing.size_bytes*2/1024/1024)|0} MB`);
    }
    const ctrl = new AbortController();
    this.abortCtrls.set(model, ctrl);
    // 推入后台 async 任务（不 await）
    void this.runDownload(model, mirror ? MODEL_MIRROR_REPO_PREFIX : MODEL_OFFICIAL_REPO_PREFIX, ctrl.signal);
  }

  private async runDownload(model: LyricsModel, prefix: string, signal: AbortSignal): Promise<void> {
    // 1. 拉文件清单（HF REST API: /api/models/{repoId}/tree/main）
    // 2. 对每个文件流式 download + 断点续传（Range header + fs.createWriteStream flags="r+"）
    // 3. 每 500ms 通过 WS 推送进度（房间 lyrics-model:${model}）
    // 4. 结束后 1s 内校验关键文件存在（model.onnx / tokenizer.json / preprocessor_config.json）
    // 5. 异常捕获：signal.aborted → "cancel"；其它 ECONNRESET/ETIMEDOUT → 自动再试镜像 1 次
  }

  cancelDownload(model: LyricsModel): void { this.abortCtrls.get(model)?.abort("user"); }

  async deleteDownloaded(model: LyricsModel): Promise<number> {
    if (MODEL_BUILTIN_MASK[model]) throw new BadRequestException("内置模型不可删除");
    const dir = path.join(this.resolveWorkspace(), "data", "models", "downloaded", MODEL_REPO_ID[model]);
    if (!fs.existsSync(dir)) return 0;
    const size = dirSizeBytes(dir);
    await fsPromises.rm(dir, { recursive: true, force: true });
    return size;
  }

  async rescanManual(): Promise<{ scanned: number; imported: number; skipped: number }> {
    // 扫描 models/manual-import；识别合法 Xenova 结构；软链接或移动到 downloaded/ 下
  }

  getResolvedModelDir(model: LyricsModel): string {
    // 按优先级：downloaded → manual-import → built-in → 抛错未下载
  }
  isRemoteAllowedFor(model: LyricsModel): boolean {
    // built-in：禁止远端（找不到必抛错，防意外联网）；其他：允许
    return !MODEL_BUILTIN_MASK[model];
  }
  getSearchRoots(): string[] {
    // 返回 3 个本地模型根
  }
}
```

### 3.6 `engines/export-formats.ts`（5 格式纯函数）

5 个格式的纯函数渲染 + `archiver` zip 打包（复用 tasks 模块 archiver 依赖）。关键点：

- 所有文本文件 **UTF-8 BOM**（`\uFEFF` 前缀）→ Windows 记事本 / 剪映 / QQ音乐 不会乱码
- LRC 时间戳精度 `mm:ss.xx`（保留 2 位小数，兼容网易云 LRC 解析器）
- SRT 时间戳标准 `HH:MM:SS,mmm`（逗号分隔毫秒）
- JSON = `LyricsResult` schema 序列化 `\t` 缩进（方便人读，不过大；3min 歌曲通常 <300 段 → 文件 <1MB）
- VTT = `WEBVTT\n\n` + HH:MM:SS.mmm 毫秒格式
- TXT = 纯文本换行分段（无时间戳）

---

## 4. 前端实现设计（L-P0）

### 4.1 路由 + App.tsx 修改

```tsx
// Apps/web/src/App.tsx
<Route path="/lyrics/create" element={<LyricsCreatePage />} />
<Route path="/tasks/:taskId" element={
  <TaskDetailPage
    module={null as any /* 从 task?.module 自动推断 */}
    customEditor={match?.params.module === "lyrics" ? LyricsEditor : undefined}
  />
} />
```

### 4.2 `pages/Lyrics/Create/index.tsx`（三栏模式 = StemCreate 结构对齐）

**核心新增组件 = 模型选择器的未下载引导卡内嵌**：

```
模型选择器下拉（Radix Select，自定义 Item 右侧带状态徽章）：
┌─────────────────────────────────────────────────────────────┐
│ Base  [内置] ✅  ← 默认选中，绿色徽章                          │
│ Tiny  [内置] ✅                                              │
│ Small [未下载 · 244MB] 📥 ← 选中此项时，下方自动展开引导卡     │
│ Medium [未下载 · 769MB] 📥                                    │
│ Large-v3 [未下载 · 1.5GB] ⚠️                                   │
└─────────────────────────────────────────────────────────────┘

选中 Small/Medium/Large-v3 且状态 != downloaded/builtin：
展开引导卡（CollapsibleSection，风格琥珀边框 accent-weak 背景）
┌─────────────────────────────────────────────────────────────┐
│ 📥 需要下载模型文件                                          │
├─────────────────────────────────────────────────────────────┤
│ 模型：whisper-small.int8   量化精度：INT8  体积：244 MB       │
│ 剩余磁盘空间：234.5 GB  目标目录：./data/models/downloaded/  │
│ 预计下载时间：10Mbps ≈ 3.3min  /  100Mbps ≈ 20s             │
│ 🔒 下载仅用于本地推理，不会上传任何音频内容                     │
├─────────────────────────────────────────────────────────────┤
│ [主按钮] 📥 下载（官方源 HuggingFace）                        │
│ [次按钮] 🌐 下载（国内镜像 hf-mirror.com）                     │
│ [次按钮] 🔁 稍后再下，我先使用 Base（自动切回 Base）            │
├─────────────────────────────────────────────────────────────┤
│ 下载中状态：（点击下载后展开）                                  │
│ ████████████░░░░░░░░ 58% · 141.5 / 244 MB · 5.2 MB/s · ETA 20s│
│ [取消下载]                                                    │
│ 失败兜底：                                                     │
│ ❌ 网络超时（重试已达上限）                                     │
│ [重试官方源] / [重试镜像源] / [手动下载导入引导]                 │
└─────────────────────────────────────────────────────────────┘
```

### 4.3 详情页 LyricsEditorTable（表格视图 + react-window 虚拟滚动）

```
LyricsEditor Context 状态（useReducer，20 步 undo/redo 栈）：
  { segments, selectedIds, editingId, activeId, dirty, history[], future[] }

行渲染（react-window VariableSizeList，每行高度 = 文本自动换行高度计算或默认 52px）
  ┌────┬──────────┬──────────┬───────────────────────┬──────┐
  │ #  │ 开始     │ 结束     │ 文本                  │ 置信度 │
  ├────┼──────────┼──────────┼───────────────────────┼──────┤
  │ 0  │ 00:00.12 │ 00:04.20 │ 夜空中最亮的⭐（双击编辑 │ ▮▮▮▮▮▮▮▮▮░ 0.94（热力条）
  │    │ ↑ 数字框 │ ↑ 数字框 │ │                     │   Tooltip
  └────┴──────────┴──────────┴───────────────────────┴──────┘
   └ hover 出 ▶️ 试听本段 / ✂️ 拆分当前行 / 🗑 删除 / 🔁 合并上下行

置信度颜色：
  ≥0.9 → 成功绿 bg-success-bg / 热力条 100%
  0.7-0.9 → 正常 fg-primary / 热力条 %
  0.5-0.7 → 整行黄底 accent-bg / 热力条 %
  <0.5 → 整行红底 error-bg / 文字下划波浪线 + Tooltip「建议校对，点击词循环该片段 1s
```

### 4.4 播放器联动（单播放器 Howler.js）

```typescript
// 核心逻辑：
// A. 点第 i 行：
howl.seek(Math.max(0, segments[i].start - 0.3));
howl.play();
setActiveId(i);
// B. 播放中 100ms tick：
setInterval(() => {
  const t = howl.seek() as number;
  if (!isFinite(t)) return;
  // 二分查找 segments（start<=t && end>=t → activeId，或取最近
  const idx = findActiveSegment(segments, t);
  if (idx !== activeId) {
    setActiveId(idx);
    listRef.current?.scrollToItem({ index: idx, align: "center" });
  }
}, 100);
// C. 低置信度词点击：循环该词 ±0.5s（howl.loop segment 设置 seek 起点 + on seek 监听回到起点
```

### 4.5 i18n 三语（`lyrics.json` · P0 核心 60-80 key）

仅列出关键分类，开发时按实际组件需要增量添加：
- `page_title.{zh,en}` / `subtitle`
- `section.input.*`（Tab 上传 / 选择最近分轨；DropZone 文案）
- `section.params.model.*`（5 档模型名子键 + builtin/downloading/downloaded/not_downloaded 状态徽章）
- `section.params.download_guide.*`（引导卡标题、预计时间、磁盘空间、按钮文案）
- `section.params.download_fail.*`（错误原因、3 个重试按钮 + 手动导入步骤 1/2/3）
- `editor.*`（工具栏 save/restore/undo/redo/merge/split/align_playback 快捷键提示）
- `editor.row.*`（操作按钮 hover title）
- `editor.confidence.*`（低置信度提示、点击词循环提示）
- `settings.models.*`（设置页「歌词转写引擎」折叠卡字段、状态列表每列标题）

---

## 5. pkg 打包 + 诊断锚点 + e2e

### 5.1 pkg assets 验证清单（必做，避免运行时 .onnx/.wasm 找不到）

1. 打包后运行 `airtone-server.exe --diagnose-models`（CLI flag，诊断脚本）打印：
```
✅ onnxruntime-node/onnxruntime_binding.node: found in pkg assets
✅ onnxruntime-web/*.wasm: 3 files found
✅ built-in/whisper-tiny.int8/model.onnx: exists (MD5=xxxx)
✅ built-in/whisper-base.int8/model.onnx: exists (MD5=xxxx)
✅ models 目录写入权限 ok (created tmp.txt & removed)
📦 built-in models total: 118 MB
```
若任一项未通过 → 打包失败（脚本非零退出码），阻止发版。

### 5.2 DiagnosticsService selftest 扩展锚点（3s 合成语音）

```
锚点 fixture：
  apps/api/assets/selftest/lyrics-anchor-zh.wav（3 秒合成语音，内容固定「你好世界，这是爱通工作室的歌词转写自检」，仓库内二进制提交）
  锚点文本 = "你好世界，这是爱通工作室的歌词转写自检"
  跑 Base 模型 + fixed seed=42 → full_text 与锚点文本 WER(字错误率) ≤ 10% → selftest PASS
  失败：diagnostics/selftest 返回 { lyrics: { ok:false, wer:0.33, details:"..." } }
```

### 5.3 e2e 脚本（scripts/e2e-lyrics.cjs，新增）

1. 上传 fixture wav → create（Base 模型）
2. 轮询任务至 completed（超时 60s）
3. 断言：status=completed、outputs 包含 lrc/srt/json/txt/vtt 5 个 key、reports.lyrics.avg_confidence≥0.8、reports.lyrics.detected_language == "zh"
4. `download/lrc` → 保存本地 → 正则校验 `^\[\d{2}:\d{2}\.\d{2}\].+$` 匹配率 ≥ 90%
5. `save-edits` 修改第 0 句为「测试修改测试」 → 再次 download/lrc 断言包含修改文本
6. `restore-ai` → 再下载 LRC 断言回到原始「你好世界」
7. `download-zip` → 解压 assert 5 文件命名格式 `{taskTitle}.{ext}`

---

## 6. 依赖清单（pnpm 增量）

### apps/api/package.json

| 包 | 版本 | 体积 | 用途 |
|---|---|---|---|
| `@xenova/transformers` | `^3.0.0-alpha.x`（最新稳定） | ~25MB | Whisper ASR pipeline |
| `onnxruntime-node` | `^1.20.0` | ~50MB（含三平台 .node，npm 自动选本平台，pkg 时三平台 .node 放 assets） | Node 原生 CPU ONNX 执行，比 WASM 快 2x；**预编译 .node，零本机编译** |
| `undici`（Node 22 自带 fetch） | Node 22 内置，0 额外 | 0 | 模型下载流式 + AbortController 取消 |
| `archiver` | `^7.0.0`（若现有 tasks 没引入） | ~1MB | 5 格式打包 ZIP（与 tasks/download-zip 共用） |

### apps/web/package.json

| 包 | 版本 | 体积 | 用途 |
|---|---|---|---|
| `react-window` | `^1.8.10` | ~50KB | 歌词表格虚拟滚动（500 行 800ms 内渲染） |

---

## 7. 7 人日拆分（L-P0，确认版）

| Day | 交付物 | 验收方式 |
|---|---|---|
| D1 | shared 新增 lyrics.dto + task.dto 修改 + index 导出；pnpm typecheck 通过；pnpm -r build:shared 通过 | TS 编译零错；Zod parse 正反向用例 12 条全部通过 |
| D2 | 后端 LyricsModule 骨架 + ModelDownloadManager 列表状态（built-in/downloaded/not_downloaded 三档识别）+ LyricsService upload/create 能入队；BullMQ `lyrics` 队列在 app.module.ts 注册成功 | NestJS 启动无报错；GET /lyrics/models/status 返回 5 项结构正确；POST /create 正确保存 TaskEntity module=lyrics |
| D3 | TransformersAsrEngine + onnxruntime-node 跑通单 chunk 转写（selftest fixture 3s 出结果）；Processor Step 1-3 (prepare/vad/transcribe) 完整 runJob 通过；reports.lyrics 字段齐全 | e2e 第 1-3 步 green（任务 completed + 字段对） |
| D4 | Processor Step 4/5 后处理 + 5 种格式导出 + ZIP 打包 + save-edits / restore-ai REST + 单文件下载 | e2e 4-7 步通过；save-edits → 重新下载 LRC 文本匹配 100% |
| D5 | 前端 Create 页（Tab 上传/最近分轨选择 + 参数表单 + 模型选择器 + 未下载模型引导卡内嵌（下载中状态 WS 推送进度 + 取消 + 镜像重试 + 手动导入） | 手动走流程 2 轮：①Tiny/Base 直接创建成功；②选 Small 未下载 → 引导卡下载(或取消自动切回 Base） |
| D6 | 前端详情页 LyricsEditorTable（虚拟滚动 + 行内编辑 + undo/redo 20 步 + 拆分/合并/插入/删除）+ 播放器联动（点行 seek / 播放高亮跟随 + 低置信度可视化）+ 顶栏 5 格式下载 / ZIP + 打开输出目录 | 20 条手动用例全过（快捷键 / 编辑器脏值 / 乐观保存落库回滚 / 刷新数据保持不变 |
| D7 | 设置页「歌词转写引擎」Tab 完整（默认模型/语言/目录/模型管理列表下载/删除/手动导入 rescan）+ pkg assets glob 配置 + diagnose-models 脚本 + selftest 扩展 + 基准测试记录 + Mastering/AeroTone/Stem e2e 回归 + 整理 MR | 8 条 A1-A8 验收标准（下方）全部通过 |

---

## 8. 验收标准（L-P0 · 合入 MR 前 100% 通过）

| 编号 | 验收项 | 标准 |
|---|---|---|
| A1 | 离线可开箱 | 断网状态下双击 `airtone-server.exe` → 不提示任何下载即可用 Tiny/Base 创建任务并正常转写 |
| A2 | 性能基准 | 3min 干声 Base 模型（i7-13700K）耗时 ≤ 35s；realtime_factor ≥ 5.0；small ≤ 90s |
| A3 | 中文识别率 | fixture 自检 WER（字错误率） ≤ 10%；正常中文歌曲 Demo（含伴奏）句级 WER ≤ 20%（干声 WER ≤ 10% |
| A4 | 5 种导出格式 | LRC（导入 QQ 音乐歌词编辑器正常显示）/ SRT（剪映导入字幕对齐 100%）/ JSON（Zod Schema parse 通过）/ TXT（可正常阅读）/ VTT（Chrome 原生 video track 显示） |
| A5 | 编辑器一致性 | 编辑 30 次（文本+时间修改）→ 保存 → 重新下载 LRC → 与编辑器最后一次保存内容**逐字节一致**（UTF-8 BOM 除外） |
| A6 | 播放器联动 | 点击第 3 段 → 播放器 seek 误差 ≤ 50ms；手动拖动进度条 20 次 → 编辑器高亮始终自动跟随正确行 |
| A7 | 模型三层引导 | 选择 Small 未下载 → 1 取消自动切回 Base；2 断网下载失败自动切镜像再试；3 手动拖文件 → rescan-manual → 状态 downloaded 正确 |
| A8 | pkg 打包完整性 | `--diagnose-models` 退出码 0；全部 built-in / onnxruntime 文件均存在；无 Windows SmartScreen 报原生 .node 签名警告（签名沿用现有流水线即可 |
| A9 | 回归 | Mastering/AeroTone/Stem 既有 e2e 全绿不退化 |

---

## 9. 风险矩阵（L-P0，确认版）

| 风险 | 概率 | 影响 | 缓解策略 |
|---|---|---|---|
| **onnxruntime-node 原生 .node 在 pkg snapshot 路径找不到** | 中 🟡 | 高 | pkg assets 显式 glob `onnxruntime-node/bin/**/*` 和所有平台 `.node`；运行时 fallback 动态 `require.resolve('onnxruntime-node')` 计算真实路径；diagnose-models 校验失败即停发版 |
| **transformers.js 首次 load 模型 pkg snapshot 路径问题** | 中 🟡 | 高 | `env.localModelPath` 显式传入 3 个本地根；对 pkg 后 snapshot 路径 `process.pkg` 检测，单独追加 snapshot 内部 built-in 路径前缀；自测 fixture 必过 |
| **Small 下载被公司防火墙拦截** | 中 🟡 | 中 | 默认先试官方源，30s 超时或 ECONNRESET → 自动走 hf-mirror.com，再失败给手动导入引导；同时提供设置页「默认下载源」切换永久镜像 |
| **长音频 >30min 内存峰值 >6GB 爆** | 低 🟢 | 中 | Processor concurrency=1；chunks 单段 30s + 重叠 2s，处理完立即释放 chunk.buffer；每 10 段 global.gc()；设置页可选「最大音频时长 30 分钟」开关 |
| **不同平台转写结果不一致（浮点）** | 低 🟢 | 低 | 固定 onnx 执行 provider=cpu/dtype=fp32/disable fast-math；selftest 锚点在 Win/macOS 双平台跑 WER 差值 ≤2% 即过 |
| **pkg 增量体积超标（>150MB）** | 低 🟢 | 低 | built-in 仅 tiny+base≈120MB，加 onnxruntime≈30MB 合计 150MB；若超标可只内置 Base（80MB），Tiny 也走首次启动时后台静默下载（用户无感知） |
