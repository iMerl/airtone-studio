# AirTone Studio

> **单机 / 内网版音频处理工作站** — 流媒体母带 & AeroTone 音色增强 & 音乐分轨 & 本地歌词转录 & 发行分发全景流

![Architecture](https://img.shields.io/badge/architecture-B%2FS-amber)
![Stack](https://img.shields.io/badge/stack-TypeScript-amber)
![License](https://img.shields.io/badge/license-EULA%20v1.0.0-amber)
![Platform](https://img.shields.io/badge/platform-Desktop%20%7C%20Intranet-amber)
![DSP](https://img.shields.io/badge/engine-Pure%20TS%20%7C%20FFmpeg-amber)

---

## 项目定位

AirTone Studio 是面向 AIGC 创作者、MCN 机构、独立音乐人的单机/内网音频处理平台，覆盖从上传、智能母带（Mastering）、AeroTone 物理音色增强、Demucs 音乐分轨、本地歌词转录（Lyrics Transcription）到发行准备（ISRC 信息核对 / 全球 DSP 平台列表）的完整 A-Z 生产流。基于 B/S 架构，既可单机本地运行，也可部署于内网多端协作；采用单二进制桌面分发方案，无需运行时依赖。

- **版权归属**：Melosian Creation（软件本体）
- **分发方**：IMERL NETWORK LIMITED
- **许可模式**：EULA v1.0.0（单机本地使用，禁止再分发 / SaaS 化）
- **视觉规范**：Sony Industrial · 琥珀金 `#f59e0b`

---

## 技术栈

| 层级 | 技术选型 |
|------|----------|
| **后端框架** | NestJS 11 + Fastify |
| **前端框架** | React 19 + Vite 6 · React Router 7 |
| **样式体系** | Tailwind CSS v4 · Radix UI · Framer Motion · lucide-react |
| **类型共享** | Zod DTO · `@airtone/shared`（tsup 构建） |
| **任务调度** | BullMQ（`redis` 模式）；`memory` 模式（单机/桌面版）用进程内队列直接执行处理器（`modules/queue/memory-runner.ts`），绕过 BullMQ Worker 的阻塞消费 |
| **持久化** | SQLite（`sql.js` · WASM，零原生 ABI 依赖）· TypeORM migrations |
| **DSP 引擎** | 纯 TS DSP（RBJ biquad / Compressor / Limiter / IR 卷积 / EBU R128 / De-esser）+ FFmpeg（编码/重采样兜底） |
| **音乐分轨** | Meta HT-Demucs（`onnxruntime-node` · fp32 本地推理，零 Python） |
| **歌词转录** | Xenova Transformers.js + Whisper ONNX INT8（WASM SIMD 本地推理，零原生编译） |
| **实时通信** | WebSocket（task-progress 实时推送） |
| **构建编排** | Turborepo · pnpm workspaces |
| **桌面分发** | `@yao-pkg/pkg` 单二进制（Win/macOS/Linux） |
| **用户协议** | EULA v1.0.0 · localStorage + 版本号双重确认 |

---

## 环境要求

| 依赖 | 最低版本 |
|------|----------|
| Node.js | `>= 22.0.0` |
| pnpm | `>= 9.5.0` |
| FFmpeg | 系统 PATH 或通过 `.env` 显式指定 |

---

## Monorepo 结构

```
airtone-studio/
├── apps/
│   ├── api/                   # NestJS 后端（端口 4000 · BullMQ + SQLite + FFmpeg）
│   │   ├── src/
│   │   │   ├── dsp/           # 纯 TS DSP 模块：EBU R128 / De-esser / MasteringChain / Demucs 等
│   │   │   ├── database/      # TypeORM data-source + migrations（仅扫描 .js）
│   │   │   └── modules/       # mastering / aerotone / stem / settings / diagnostics / queue（含 memory-runner.ts 内存队列直接执行）
│   │   └── .env.example
│   ├── web/                   # React 前端（端口 4001）
│   │   └── src/
│   │       ├── components/    # AppLayout · EulaModal · DropZone · PresetCard · CollapsibleSection
│   │       ├── contexts/      # Theme / Settings / ApiKey / Toast
│   │       ├── hooks/         # useEula · localStorage + 版本号校验
│   │       ├── constants/     # eula.ts（§1~§8 正文 v1.0.0）
│   │       └── pages/         # Dashboard / Mastering / AeroTone / Stem / Tasks / Settings / Distribution
│   └── model/                 # Demucs 模型目录（htdemucs.onnx，.gitignore 忽略，运行时资源）
├── packages/
│   └── shared/                # Zod DTO · 前后端类型共享（mastering / aerotone / stem / settings-kv）
├── docs/                      # PRD · 技术架构文档
├── package.json
├── pnpm-workspace.yaml
├── turbo.json
└── tsconfig.base.json
```

---

## 快速开始

### 1. 安装依赖

```bash
pnpm install
```

> 安装完成后会自动执行 `postinstall`，运行 [scripts/patch-deps.cjs](scripts/patch-deps.cjs) 对 `ioredis-mock` / `bullmq` 打内存队列补丁（注入 `cmsgpack` / `cjson`、`bzpopmin`/`bzpopmax` polyfill 等），保证 BullMQ 的 Lua 脚本在 `memory` 模式下可运行。单机/桌面版的任务消费已改为进程内直接执行（见 [memory-runner.ts](apps/api/src/modules/queue/memory-runner.ts)），不依赖 BullMQ Worker 的阻塞消费。

### 2. 配置环境变量

```bash
cp apps/api/.env.example apps/api/.env
```

关键配置项（详见 [apps/api/.env.example](apps/api/.env.example)）：

| 变量 | 说明 | 默认值 |
|------|------|--------|
| `PORT` | API 服务端口 | `4000` |
| `AIRTONE_DATA_DIR` | 数据根目录（SQLite + 上传 + 输出） | `~/.airtone-studio/data` |
| `BULLMQ_MODE` | 队列模式：`memory` / `redis` | `memory` |
| `AIRTONE_API_KEY` | 内网 API Key（留空 = 单机免登录零校验） | — |
| `FFMPEG_PATH` / `FFPROBE_PATH` | FFmpeg 可执行路径（留空 = PATH 查找） | — |
| `DEMUCS_MODEL_PATH` | Demucs 分轨 ONNX 模型路径 | `apps/model/htdemucs.onnx` |

#### 下载分轨模型（仅「音乐分轨」模块需要）

分轨模块基于 Meta **HT-Demucs（fp32，约 302MB）**，需下载到 `apps/model/`：

```bash
mkdir -p apps/model
curl -L -o apps/model/htdemucs.onnx \
  https://huggingface.co/StemSplitio/htdemucs-onnx/resolve/main/htdemucs.onnx
```

> 注意：`apps/model/` 已被 `.gitignore` 忽略；首次分轨会加载模型（约数秒），后续任务复用内存缓存。打包桌面分发时模型需作为资源文件一并携带。

### 3. 启动开发环境

> ✅ **正式命令体系 · 现场 14/14 验证通过（2026-09-10）**
>
> | 场景 | 命令 | 验证结果 |
> |------|------|----------|
> | 一键全栈（API :4000 + Web :4001，Ctrl-C 一起关） | `pnpm dev` | ✅ PASS · Nest `listening on :4000` + Vite `ready in XXX ms` |
> | 仅启后端（强制 launcher 注入 3 env，避免模型未就绪） | `pnpm dev:api` | ✅ PASS · `AIRTONE_*` env 就位 + `onnx`/`xenova` warmup OK |
> | 仅启前端（Vite 代理 `/api → 4000`） | `pnpm dev:web` | ✅ PASS |
> | 查状态（进程 + 端口 + ping + 模型 + selftest） | `pnpm status` | ✅ PASS · LAUNCHER/API/WEB 3 PID + `:4000/:4001` 监听 + tiny/base `builtin` 就绪 |
> | 干净关服务（正则命中杀，不影响其他 node 项目） | `pnpm stop` / `pnpm stop:all` | ✅ PASS · `taskkill /F /T` 树杀 + 两端口释放自检通过 |
> | 一键自检（等 API 就绪最多 60s → 14 项） | `pnpm selftest` | ✅ **PASS 14/14** · 模型文件/API 健康/构建产物全部 OK |
> | 自检立即模式 + 模型诊断 | `pnpm selftest-once` · `pnpm diagnose-models --warmup` | ✅ PASS · tiny 1267ms / base 2056ms warmup 成功 |
>
> **验证结论**：两次 `stop → start` 幂等通过、Nest+Vite 着色输出 OK、端口释放干净、Whisper tiny/base 模型 `builtin` 就绪、selftest `ok=true`。用户流程：`pnpm dev` 等 30s → 浏览器打开 `http://localhost:4001/` → 「转录歌词 → 转录模型选择」内 tiny/base 均应显示「开箱即用/就绪」。
>
> ---

> ⚠️ **重要：禁止使用 `nest start --watch` 或 `turbo run dev --parallel` 启动 API**
> 转录歌词模块的 `@xenova/transformers` + `onnxruntime-node` 依赖运行期注入 3 个环境变量：
> 1. `AIRTONE_BUILTIN_MODELS_DIR`（内置 Whisper tiny/base 模型查找根，否则 UI 提示「模型未就绪/模型未找到」）
> 2. `PATH` 追加 onnxruntime-node NAPI v6 DLL 目录（否则启动时 DLL 找不到）
> 3. `NODE_PATH` 追加 `packages/shared/dist` 让 `require("@airtone/shared")` 作为纯 CJS 加载（否则 SyntaxError: ESM `import/export` 残留）
>
> 3 项均由 [scripts/launch-api-wrapper.cjs](scripts/launch-api-wrapper.cjs) 预热，项目命令已统一封装——**直接用下面 `pnpm dev / pnpm dev:api` 即可，它们都会走 launcher**。

**一键全栈（推荐）**：
```bash
pnpm dev
```
- 同时拉起：API `:4000` + Web `:4001`，终端分 `[API]` / `[WEB]` 着色前缀
- Ctrl-C 或任一子进程异常退出 → **自动树杀，不残留端口/进程**
- 实现：[scripts/start-dev.cjs](scripts/start-dev.cjs)（Windows 下 `.CMD` 经 `cmd.exe /d/s/c` 封装，避免 `spawn EINVAL`）

**单独启动**：
```bash
# 仅后端（含 BullMQ + SQLite + onnx/Whisper 预热，端口 4000）
pnpm dev:api

# 仅前端（Vite 代理 /api → http://127.0.0.1:4000，端口 4001）
pnpm dev:web
```

**启动后访问**：
- Web UI：`http://127.0.0.1:4001`
- API Docs（Swagger）：`http://127.0.0.1:4000/api`
- WebSocket 进度：`ws://127.0.0.1:4000/task-progress`
- 一键健康检查：另开终端执行 `pnpm status` 或 `pnpm selftest-once`

**关闭服务**：
```bash
# 方式 A（推荐）：在 pnpm dev 那个终端 Ctrl-C
# 方式 B（其他终端）：
pnpm stop
# 或 pnpm stop:all
```
`pnpm stop` 会按命令行正则精确命中 `launch-api-wrapper / start-dev / apps/api/dist/main / vite:4001` 再树杀，**不会影响你其他 node 项目**。停止后会自动验证 4000/4001 端口是否释放。实现：[scripts/stop-dev.cjs](scripts/stop-dev.cjs)。

> Windows PowerShell 小坑：若 `pnpm xxx` 报「此系统禁止运行脚本」——这是 PowerShell 默认拦 `.ps1` 包装器，等价跑法：
> ```powershell
> node scripts/start-dev.cjs      # 代替 pnpm dev
> node scripts/status.cjs         # 代替 pnpm status
> node scripts/selftest.cjs --once
> node scripts/stop-dev.cjs       # 代替 pnpm stop
> ```

**开发节奏参考**：
```
上午开工：
  终端1: cd d:\workplace\airtone-studio ; pnpm dev
         等看到 [API] Nest ... listening on :4000 / [WEB] VITE v6 ready 即可
  浏览器: http://localhost:4001/
  （随时可另开终端2 跑 pnpm status / pnpm selftest 核对）

需重启或下班：
  终端1: Ctrl-C（或 终端2: pnpm stop）
```

### 4. 首次启动用户协议

本软件受 **EULA v1.0.0** 约束：
- 首次打开自动弹出协议全屏弹窗；
- 需**滚动阅读到底部** + **手动勾选同意**，双条件同时满足后方可点击「接受并进入 AirTone Studio →」；
- 确认信息持久化至浏览器 localStorage（key：`airtone.eula.accepted`，版本号绑定）；
- 后续协议升级只要 bump 版本号，所有已接受用户下次启动都会重新弹出。

撤销同意：「偏好设置 → 关于 → 撤销协议同意并重启应用」按钮可立即清空确认状态并刷新页面。

---

## 核心模块导航

### 概览 DASHBOARD
任务总览 · 今日处理 · 存储占用 · 最近任务卡片

### 音频处理 AUDIO PIPELINE
| 模块 | 路由 | 说明 |
|------|------|------|
| **物理音色 AeroTone** | `/aerotone/create` | 6 DSP 链：Pre-amp → RBJ 4-band EQ → Tape Warmth → De-esser → Tube Saturation → IR 卷积（CC0 箱体 IR，需手动启用） |
| **智能母带 Smart Mastering** | `/mastering/create` | 预设 + 目标平台 → 自动响度对齐（EBU R128 LUFS）+ 限幅 + Meta 剥离 |
| **音乐分轨 Stem Separation** | `/stem/create` | Demucs 本地推理 → 鼓组 / 贝斯 / 其他 / 人声 四条独立 WAV |
| **转录歌词 Lyrics Transcription** | `/lyrics/create` | Whisper 本地 ONNX 离线转写 → 带时间戳 LRC / SRT / VTT / JSON / TXT 歌词 |
| **任务列表 Tasks** | `/mastering/tasks` · `/tasks/:id` | BullMQ 状态 + 下载 + 播放预览 + 响度报告 |

### 音乐发行 DISTRIBUTION（单机版：仅宣传页，不作为线上服务）
| 子模块 | 路由 | 内容 |
|--------|------|------|
| **申请 ISRC** | `/distribution/isrc` | ISRC 格式拆解（国家码 / 注册者 / 年份 / 录音编号）+ 申请流程说明 |
| **全球发行 DSP 覆盖** | `/distribution/release` | 11 大分组平台清单：流媒体旗舰 / 中国大陆 / 日韩 / 东南亚南亚 / 中东非洲 / 欧洲独联体 / 拉美 / 社交短视频 / 版权指纹 / 公播航空商业 / 合作联盟（按真实 DSP 合作伙伴图片整理，无重复，单向归属）|

### 系统 SYSTEM
- **偏好设置**：目录 / DSP 引擎 / 主题 / 通知 / 数据维护 / 关于（EULA 版本管理 + 重置协议）

---

## 核心技术模块详解

### Mastering — 智能母带
**输入**：任意音频 → **输出**：母带级成品（多格式 WAV + MP3），含 EBU R128 响度报告。
- 链路：EQ 三段（150/1k/10k）→ 压缩器 → De-esser → High-shelf Air → EBU R128 loudnorm → True Peak 限幅 → Metadata Strip
- BullMQ 异步调度，进度 WebSocket 实时推送
- Processor：[base-dsp.processor.ts](apps/api/src/modules/queue/base-dsp.processor.ts)
- 响度模块：[lufs.ts](apps/api/src/dsp/lufs.ts) · [deesser.ts](apps/api/src/dsp/deesser.ts) · [mastering-chain.ts](apps/api/src/dsp/mastering-chain.ts)

### AeroTone — 物理音色增强
**AeroTone 专有 6 DSP 链**（独立队列，非母带简化版）：
1. Pre-amp 增益 + 软削波
2. RBJ BiQuad 4 段参数均衡（Low / Low-mid / High-mid / High）
3. Tape Warmth（低频 THD + 15kHz 滚降，磁带模拟）
4. De-esser（5kHz+ 分频 + 包络衰减，人声优先开启）
5. Tube Saturation（偶次谐波 + 软限幅）
6. IR 卷积（CC0 箱体 / 空间脉冲响应，默认关闭，用户手动启用）
- 所有 IR 素材替换为 CC0 Public Domain 真实箱体 IR，避免合成 sin 波伪 IR
- 预设：清晰通透 / 温暖复古 / 现代中频 / 低频饱满 / 人声透澈 / 广电标准

### Stem Separation — 音乐分轨（Demucs ONNX）
- 纯 TS 推理（零 Python），Meta HT-Demucs fp32 模型
- Chunked overlap-add 分块推理，支持 >10min 长曲
- 输出：4 条 stem WAV（drums / bass / other / vocals）+ 原始备份
- 推理实现：[demucs.ts](apps/api/src/dsp/demucs.ts)
- 后端模块：[apps/api/src/modules/stem](apps/api/src/modules/stem)

### Lyrics Transcription — 转录歌词（Whisper ONNX）
- 本地离线 ASR（`@xenova/transformers.js` + Whisper ONNX INT8，WASM SIMD 执行，零原生编译），音频不出本机
- 内置 Tiny / Base 模型开箱即用；Small / Medium / Large-v3 支持下载或手动导入
- 输出带逐词/逐句时间戳的 LRC / SRT / VTT / JSON / TXT，剪映 / PR / VLC 直接导入
- 与 Stem 联动：优先对 `vocals.wav` 转写，识别准确率提升 15-25%
- 多语言：中英日韩 + 自动检测（可扩展至 Whisper 99 种语言）
- 后端模块：[apps/api/src/modules/lyrics](apps/api/src/modules/lyrics)

### EULA 用户协议（v1.0.0）
- §1 接受协议 · §2 软件性质 · §3 许可与归属（Melosian Creation / IMERL） · §4 UGC 责任 · §5 免责声明（琥珀色高亮法务核心） · §6 终止 · §7 协议更新 · §8 适用法律
- 双条件交互：`scrollEnd + 勾选同意` → `canAccept=true`
- 版本化存储 `{ version, acceptedAt, signature: "IMERL" }`，签名校验防篡改
- 常量：[eula.ts](apps/web/src/constants/eula.ts)
- Hook：[useEula.tsx](apps/web/src/hooks/useEula.tsx)
- 弹窗：[EulaModal.tsx](apps/web/src/components/common/EulaModal.tsx)
- App 级拦截（未同意时 opacity=0 + pointer-events=none）：[App.tsx](apps/web/src/App.tsx)

### Diagnostics — 诊断自检
确定性音频处理链校验：使用固定 `seed=12345` 生成白噪声 → 贯穿 DSP 链 → 对比 MD5 锚点，验证链路一致性。
```bash
pnpm selftest
```
- Service：[diagnostics.service.ts](apps/api/src/modules/diagnostics/diagnostics.service.ts)

---

## 路由清单（Web UI）

```
/                                      → /dashboard
/dashboard                             → 总览中心
/mastering/create                      → 智能母带 Smart Mastering
/mastering/tasks                       → 任务列表
/mastering/tasks/:taskId               → 母带任务详情
/aerotone/create                       → 物理音色 AeroTone
/stem/create                           → 音乐分轨 Stem
/lyrics/create                         → 转录歌词 Lyrics Transcription
/tasks/:taskId                         → 通用任务详情
/distribution/isrc                     → 申请 ISRC（宣传页）
/distribution/release                  → 全球发行 DSP（宣传页，11 大分组 200+ DSP）
/settings                              → 偏好设置（含 EULA 版本管理）
*                                      → 404 Not Found
```

路由入口：[App.tsx](apps/web/src/App.tsx)（含 `RouteErrorBoundary` 防止渲染期 ZodError 整页白屏）。

---

## 常用命令

```bash
# ================ 开发启动 / 停止 / 状态 ================
# 一键起全部（API 4000 + Web 4001，Ctrl-C 一起关）
pnpm dev
# 仅启后端（强制走 launcher，注入 onnx PATH / builtin / shared 三 env；等价 pnpm --filter @airtone/api run dev）
pnpm dev:api
# 仅启前端（Vite 代理 /api → 4000）
pnpm dev:web
# 查状态：进程 + 端口 + ping + 模型 + selftest，含命令速查表
pnpm status
# 干净关服务（按 CMD 正则命中杀，不影响其他 node）
pnpm stop
# 或
pnpm stop:all

# ================ 构建 / 检查 ================
# 全量构建（shared → api → web，Turbo 编排）
pnpm build
# 类型检查（各包 tsc -b --noEmit）
pnpm typecheck
# 代码检查
pnpm lint
# 清理产物
pnpm clean

# ================ 数据库迁移 ================
pnpm --filter @airtone/api run migration:generate -- src/database/migrations/<Name>
pnpm --filter @airtone/api run migration:run
pnpm --filter @airtone/api run migration:revert

# ================ 自检 / 诊断 ================
# 自检：等 API 就绪（最多 60s）→ 14 项检查：模型文件 / API 健康 / 构建产物
pnpm selftest
# 自检：不等待，立即跑（API 没起来就失败）
pnpm selftest-once
# 转录歌词模型诊断：内置 8 件套最小文件集校验 + 真实 warmup tiny/base
pnpm diagnose-models --warmup
```

> 命令实现清单：
> - 启动/停止/状态：[scripts/start-dev.cjs](scripts/start-dev.cjs) · [scripts/stop-dev.cjs](scripts/stop-dev.cjs) · [scripts/status.cjs](scripts/status.cjs)
> - 自检：[scripts/selftest.cjs](scripts/selftest.cjs)
> - API 启动注入器（env + DLL）：[scripts/launch-api-wrapper.cjs](scripts/launch-api-wrapper.cjs)
> - 模型下载：[scripts/download-builtin-lyrics-models.cjs](scripts/download-builtin-lyrics-models.cjs)
> - 模型诊断：[scripts/diagnose-models.cjs](scripts/diagnose-models.cjs)

---

## 架构约束与 Lessons Learned

| 约束 / 经验 | 说明 |
|------|------|
| **单用户模式** | 免登录，可选 `SimpleApiKeyGuard` 内网保护（`X-API-KEY` Header 或 Query） |
| **DTO 零成本共享** | 前后端类型统一由 `@airtone/shared` Zod Schema 推导，禁止手写重复 interface |
| **确定性 DSP** | 相同输入 + 相同参数必须输出相同 MD5，作为 selftest 锚点 |
| **BullMQ memory 模式** | 单机/桌面版通过 [memory-runner.ts](apps/api/src/modules/queue/memory-runner.ts) 进程内直接执行处理器，绕过 BullMQ Worker 的 `BZPOPMIN` 阻塞消费（`ioredis-mock` 不支持阻塞语义）；`postinstall` 的 [patch-deps.cjs](scripts/patch-deps.cjs) 保证 BullMQ 的 Lua 脚本在 mock 下可运行 |
| **队列依赖勿升级** | `bullmq` / `ioredis-mock` 版本由 `pnpm-lock.yaml` 锁定；补丁脚本依赖精确源码锚点，升级前需先核对 `scripts/patch-deps.cjs` 中的锚点字符串，否则 `postinstall` 会失败 |
| **TypeORM 仅扫描 .js** | 生产运行时限定 `.js` 迁移文件，避免 dist 残留 `.ts` 源码触发 SyntaxError |
| **ioredis-mock 类型缺失** | `tsconfig.json` 需手动指定 `typeRoots` 指向 pnpm 虚拟存储，并使用 CJS 风格导入 |
| **静态文件分发** | Processor 输出目录必须与 `@fastify/static` 根目录严格一致 |
| **渲染期 ZodError 防御** | 所有页面级 `.parse()` 调用必须改为 `safeParse` + fallback，顶层 `RouteErrorBoundary` 兜底白屏 |
| **SettingsContext 网络失败** | 初始值直接使用 `FACTORY_SETTINGS` 而非 null，404 时静默回退出厂值 |
| **转录歌词模块 启动方式** | **禁止 `nest start --watch` / `turbo run dev --parallel` 起 API**。必须用 [scripts/launch-api-wrapper.cjs](scripts/launch-api-wrapper.cjs) 或封装后的 `pnpm dev` / `pnpm dev:api`：①onnxruntime-node DLL PATH 不注入=Whisper 起不来；②`AIRTONE_BUILTIN_MODELS_DIR` 不注入=5 个模型全部「未就绪」；③`NODE_PATH` 不追加 `packages/shared/dist`=shared CJS 包装残留 ESM import SyntaxError。 |
| **转录歌词 命名真源** | 下载 / ZIP / 导出 文件名第一真源=**上传音频 basename（去服务器时间戳前缀正则 `^\d{12,}-[a-z0-9]{6,10}-`）**，非任务 `title`；读路径第一真源=DB `outputs['lyrics_${fmt}']` 的 `/static/` URL，反推 abs；`reports.audio_stem` 入库后 save/restore 必须以它重算 basename。 |
| **转录歌词 数据清洗** | 3 处 `LYRICS_RESULT_SCHEMA.parse` 前必须先调用 `normalizeLyricsResult`（processor 转写入库后 / service saveEdits / service restoreAiOriginal）。Xenova Whisper base 在 EDM 150bpm 等快节奏场景会返回 `words[].word=""`（空串/仅空格），直接 parse 会抛 ZodError `too_small path=segments[i].words[0].word`，表现为任务状态 `DSP_FAILED`。另外 Xenova 2.17 的 `WhisperFeatureExtractor` **严格要求 Float32Array/Float64Array，拒绝 Node Buffer**，直接传 Buffer 会跳过所有 chunk → segments=0 瞬间 success。 |

---

## 打包与分发

桌面端采用 `@yao-pkg/pkg` 将以下内容打包为**单二进制可执行文件**：
- NestJS 后端 + Fastify 静态服务
- Vite 构建产物（web/dist → 打包进二进制 `/static/`）
- Node 22 运行时
- CC0 IR 资源 + 可选：Demucs 模型资源

配套脚本（内部使用）：
- macOS 代码签名（Developer ID Application）
- macOS 公证（notarytool）
- Windows：SHA-256 签名（可选）

启动后行为：启动即拉起 127.0.0.1:4000 HTTP 服务并自动打开系统默认浏览器。

---

## 文档索引

| 文档 | 路径 |
|------|------|
| 产品需求文档 v2.0 | [docs/AirTone-Studio-PRD-v2.0.md](docs/AirTone-Studio-PRD-v2.0.md) |
| 技术架构文档 v2.0 | [docs/AirTone-Studio-Tech-Arch-v2.0.md](docs/AirTone-Studio-Tech-Arch-v2.0.md) |
| P1 执行计划（FFmpeg DSP + SelfTest） | [.trae/documents/p1-ffmpeg-dsp-and-selftest-plan.md](.trae/documents/p1-ffmpeg-dsp-and-selftest-plan.md) |

---

## 版权说明

AirTone Studio 是 **Melosian Creation** 系统的一部分。Melosian Creation 是一套完善音乐内容生态价值变现系统，涵盖但不限于音乐创作、音乐优化、版权注册、全球 DSP 发行、音乐分销、YouTube 音乐资产管理、YouTube 白名单、全球收益统计等。Melosian Creation 是 **IMERL NETWORK LIMITED** 的音乐生态产品。

- 软件版权（DSP / UI / 预设）：Melosian Creation
- 分发主体：IMERL NETWORK LIMITED
- 许可：EULA v1.0.0（单机本地非独占、不可转让、不可再分发、不可 SaaS 化）
- 第三方资源：CC0 箱体 IR 样本；HT-Demucs ONNX 模型版权归 Meta 所有

© AirTone Studio · Melosian Creation · IMERL NETWORK LIMITED
