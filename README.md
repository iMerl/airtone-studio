# AirTone Studio

> **单机 / 内网版音频处理工作站** — 流媒体母带 & AeroTone 音色增强引擎

![Architecture](https://img.shields.io/badge/architecture-B%2FS-amber)
![Stack](https://img.shields.io/badge/stack-TypeScript-amber)
![License](https://img.shields.io/badge/license-Internal-amber)

---

## 项目定位

AirTone Studio 是面向 AIGC 创作者的单机/内网音频处理平台，提供从音视频上传、母带处理（Mastering）、AeroTone 音色增强到成品导出的完整生产流。基于 B/S 架构，既可本地单机运行，也可部署于内网多端协作。

---

## 技术栈

| 层级 | 技术选型 |
|------|----------|
| **后端框架** | NestJS 11 + Fastify |
| **前端框架** | React 19 + Vite 6 |
| **样式体系** | Tailwind CSS v4 · Radix UI · Framer Motion |
| **类型共享** | Zod DTO · `@airtone/shared` |
| **任务调度** | BullMQ（`memory` 模式 · ioredis-mock polyfill） |
| **持久化** | SQLite · TypeORM |
| **DSP 引擎** | 纯 TS DSP（EQ/压缩/限幅/EBU R128）+ FFmpeg（编码/重采样兜底） |
| **音乐分轨** | Demucs（ONNX · `onnxruntime-node` · fp32 本地推理） |
| **实时通信** | WebSocket（Socket.IO） |
| **构建编排** | Turborepo · pnpm workspaces |
| **桌面分发** | `@yao-pkg/pkg` 单二进制打包 |

> **设计风格**：Sony Industrial · 琥珀金主题色 `#f59e0b`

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
│   ├── api/              # NestJS 后端（端口 4000）
│   └── web/              # React 前端（端口 4001）
├── packages/
│   └── shared/           # Zod DTO · 前后端类型共享
├── docs/                 # PRD · 技术架构文档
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

### 2. 配置环境变量

```bash
cp apps/api/.env.example apps/api/.env
```

关键配置项（详见 [.env.example](apps/api/.env.example)）：

| 变量 | 说明 | 默认值 |
|------|------|--------|
| `PORT` | API 服务端口 | `4000` |
| `AIRTONE_DATA_DIR` | 数据根目录 | `~/.airtone-studio/data` |
| `BULLMQ_MODE` | 队列模式：`memory` / `redis` | `memory` |
| `AIRTONE_API_KEY` | 内网 API Key（留空=免校验） | — |
| `FFMPEG_PATH` | FFmpeg 可执行路径（留空=PATH 查找） | — |
| `DEMUCS_MODEL_PATH` | Demucs 分轨 ONNX 模型路径（分轨模块必需） | `apps/model/htdemucs.onnx` |

#### 下载分轨模型（仅「音乐分轨」模块需要）

分轨模块基于 Meta 的 HT-Demucs（fp32，约 302MB），需先下载到 `apps/model/`：

```bash
mkdir -p apps/model
curl -L -o apps/model/htdemucs.onnx \
  https://huggingface.co/StemSplitio/htdemucs-onnx/resolve/main/htdemucs.onnx
```

`apps/model/` 已被 `.gitignore` 忽略，克隆后需按上命令重新下载。首次分轨会加载模型（约数秒），后续任务复用内存缓存。

> 注意：模型是运行时资源，不随代码提交；打包分发时需作为资源文件一并携带。

### 3. 启动开发环境

**全栈并行开发**：
```bash
pnpm dev
```

**单独启动**：

```bash
# 仅后端（含 DB 迁移自动执行）
pnpm dev:api

# 仅前端
pnpm dev:web
```

启动后访问：
- Web UI：`http://127.0.0.1:4001`
- API Docs：`http://127.0.0.1:4000/api`
- WebSocket：`ws://127.0.0.1:4000/task-progress`

---

## 核心模块

### Mastering — 母带处理

基于 FFmpeg 的确定性母带链路：EQ → 压缩 → 响度标准化（EBU R128）→ True Peak 限幅。处理任务经 BullMQ 异步调度，进度通过 WebSocket 实时推送。

- 模块：[apps/api/src/modules/mastering](apps/api/src/modules/mastering)
- Processor：[mastering.processor.ts](apps/api/src/modules/mastering/processors/mastering.processor.ts)

### AeroTone — 音色增强

AeroTone 专有 DSP 算法链路，独立队列处理。

- 模块：[apps/api/src/modules/aerotone](apps/api/src/modules/aerotone)

### Stem Separation — 音乐分轨

基于 Meta HT-Demucs（ONNX · fp32）的本地分轨：将混音歌曲分离为鼓组 / 贝斯 / 其他乐器 / 人声四条独立 WAV。推理走 `onnxruntime-node`（纯 Node，零 Python 运行时），模型需预先下载（见上文「下载分轨模型」）。

- 模块：[apps/api/src/modules/stem](apps/api/src/modules/stem)
- 推理：[demucs.ts](apps/api/src/dsp/demucs.ts)
- 接口：`POST /api/stem/upload` · `POST /api/stem/create`

### Diagnostics — 诊断自检

确定性音频处理链校验：使用固定 `seed=12345` 生成白噪声，对比 MD5 锚点验证 DSP 链路一致性。

```bash
# 启动 API 后执行自检
pnpm selftest
```

- Service：[diagnostics.service.ts](apps/api/src/modules/diagnostics/diagnostics.service.ts)

### Queue — 任务调度

BullMQ Worker 统一封装。**单机模式**通过 `ioredis-mock` + `bzpopmin/bzpopmax` polyfill 实现零外部依赖运行。

- Base：[base-dsp.processor.ts](apps/api/src/modules/queue/base-dsp.processor.ts)

---

## 常用命令

```bash
# 全量构建（含 shared → api → web）
pnpm build

# 类型检查
pnpm typecheck

# 代码检查
pnpm lint

# 数据库迁移
pnpm --filter @airtone/api run migration:generate -- src/database/migrations/<Name>
pnpm --filter @airtone/api run migration:run
pnpm --filter @airtone/api run migration:revert

# 清理产物
pnpm clean
```

---

## 架构约束

| 约束 | 说明 |
|------|------|
| **单用户模式** | 免登录，可选 `SimpleApiKeyGuard` 内网保护 |
| **DTO 零成本共享** | 前后端类型通过 `@airtone/shared` 的 Zod Schema 统一推导 |
| **确定性 DSP** | 相同输入必须产出相同 MD5，用于 selftest 锚点 |
| **无 Redis 单机运行** | `BULLMQ_MODE=memory` 时依赖 ioredis-mock polyfill |
| **TypeORM 仅扫描 .js** | 运行时迁移文件限定 `.js`，避免 dist 残留源码触发 SyntaxError |

---

## 打包与分发

桌面端采用 `@yao-pkg/pkg` 将后端 + 前端静态资源 + Node 运行时打包为**单二进制可执行文件**，配套 macOS 签名、公证脚本（详见内部部署文档）。

---

## 文档索引

| 文档 | 路径 |
|------|------|
| 产品需求文档 | [docs/AirTone-Studio-PRD-v2.0.md](docs/AirTone-Studio-PRD-v2.0.md) |
| 技术架构文档 | [docs/AirTone-Studio-Tech-Arch-v2.0.md](docs/AirTone-Studio-Tech-Arch-v2.0.md) |
| P1 执行计划 | [.trae/documents/p1-ffmpeg-dsp-and-selftest-plan.md](.trae/documents/p1-ffmpeg-dsp-and-selftest-plan.md) |

---

## 版权说明

AeroTone 是 **Melosian Creation** 系统的一部分。Melosian Creation 是一套完善音乐内容生态价值变现系统，包括但不限于音乐创作、音乐优化、版权注册、音乐发行（全球 DSP）、音乐分销、YouTube 音乐资产管理、YouTube 白名单、全球收益统计等等。Melosian Creation 是 **IMERL NETWORK LIMITED** 的音乐生态产品。

© AirTone Studio · Melosian Creation · IMERL NETWORK LIMITED
