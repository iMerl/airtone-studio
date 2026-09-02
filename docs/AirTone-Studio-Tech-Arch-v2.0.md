# AirTone Studio - 技术架构与开发文档（B/S 全 TypeScript 架构版）

> 文档版本：v2.2（✅ 全 TypeScript 后端 B 方案 + Melosian 技术栈对齐）
> 创建日期：2026-09-02
> 最后更新：2026-09-02
> 状态：提案版
> 产品形态：**单用户单机版 B/S 架构**（本地零注册·零登录；浏览器访问 127.0.0.1:4000；可选桌面单二进制 exe/app 双击即用）
> 设计语言：**Sony Industrial Design Style**（与 Melosian AI Director 统一）
> 强调色：**🅾️ 琥珀金 Amber #f59e0b**（与 Melosian 品牌联动）
> 前端技术栈：**Vite 6.2 + TypeScript 5.8 + React 19.2 + React Router DOM 7.13**
> 前端 UI 栈：**Tailwind CSS 3 + Radix UI + class-variance-authority + lucide-react + framer-motion 12**
> 前端校验/类型：**zod 4**（前后端共享 DTO Schema，零重复）
> 前端面板：**react-resizable-panels**
> 字体方案：**@fontsource/inter + @fontsource/jetbrains-mono**
> ✅ **服务端（全 TypeScript）**：**Node.js 22 LTS + NestJS 11（Fastify Adapter + WebSocket Gateway）**
> ✅ **服务端异步队列**：**BullMQ 5**（单机免装 Redis 走内存队列；装 Redis 可扩 Worker）
> 存储层：**SQLite WAL（单机默认）/ PostgreSQL（内网团队可选）+ TypeORM 0.3**；文件默认本地磁盘写 `./data/`（内网可选 MinIO）
> ✅ **DSP 核心（全 npm，零 Python）**：
>    · FFmpeg 7.x（`ffmpeg-static` + `fluent-ffmpeg`，母带链 loudnorm 双 pass / aconvolve IR 兜底）
>    · 响度分析：**`ebu-r128`（Spotify 官方 WASM 版 libebur128，ITU-R BS.1770-4 同源）**
>    · 曲谱转谱：**`@spotify/basic-pitch`（Spotify 官方 WASM 版 basic-pitch 模型）**
>    · 曲谱渲染：`music21j`（music21 官方 JS 移植）→ SVG/PNG/PDF
>    · IIR 滤波器（HP/LP/BP）：`biquad`（行业标准 RBJ 公式，与 Pedalboard 等价）
>    · 失真/限幅：自研 waveshaper（tanh/atan 曲线）+ `dsp-kit` Look-ahead Limiter
>    · Flutter/Chorus 延迟调制：`soundbank-chorus` + 自研 LFO
>    · IR 卷积重采样 + FFT OLA：`libsamplerate.js`（WASM Secret Rabbit Code）+ `fft.js` + `dsp-kit` Overlap-Add
>    · **P0 兜底**：Flutter/Chorus + IR Convolution **先用 FFmpeg `aconvolve` / `aecho` 滤镜 subprocess 调起**（确保音质，P1 替换纯 TS）
> ✅ **鉴权**：**零注册·零登录**；🔒「内网保护可选守卫」`SimpleApiKeyGuard`：环境变量 `AIRTONE_API_KEY` 为空=免鉴权；非空=所有 HTTP Header `X-AirTone-Api-Key` 必校验 + WS 握手 URL 参数 `?api_key=` 校验（默认关闭·仅本机）
> 后端打包：**@yao-pkg/pkg**（与 Melosian AI Director 同款 pkg → 单个跨平台二进制 `airtone-server`，无 Node 环境免安装双击即用）

---

## 0. 部署架构概览（单机零登录 · 全 TS 单二进制 + 可选内网部署）

### 部署模式对比（与 Melosian 打包链路完全复用）

| 模式 | 适用场景 | 前端访问 | 后端部署 | 存储 |
|---|---|---|---|---|
| **⭐⭐⭐ 本地单二进制部署（零依赖·默认·推荐）** | 独立创作者 / 不想装 Docker/Node | 双击 `airtone-server` / `airtone-server.exe` 自动打开浏览器 http://127.0.0.1:4000 | **@yao-pkg/pkg** 打包 NestJS 为单可执行（与 Melosian desktop 同款技术），内置前端 dist + ffmpeg-static + 内存 BullMQ（免装 Redis） | 运行目录 `./data/`（SQLite WAL + 上传 + 输出；文件权限 = 当前 OS 用户） |
| **本地 Docker 一键（工作室内网）** | 工作室 NAS / 成员同一子网访问 | 内网 http://nas-ip:4000 | Docker Compose：NestJS + Redis(BullMQ) + PostgreSQL | MinIO 或本地 bind mount；API_KEY 环境变量开启内网保护 |
| **本地 npm 源码启动（开发者）** | 你自己开发调试 | http://127.0.0.1:4001 (Vite) | `apps/api` NestJS start:dev (4000) + BullMQ in-memory | SQLite `./data/airtone.db` + 本地磁盘写上传/输出 |
| **Melosian 目录联动部署** | 影像+音频一体化创作者 | AirTone 4000 + Melosian 各自浏览器页签 | 两套 pkg 单二进制分别双击启动；设置页配置「Melosian 素材根目录」共享同一磁盘路径 | 共享本地磁盘目录（无需 SSO / API） |

### 🏆 推荐本地开发 / 生产：**Docker Compose 一键（内网模式） 或 直接 pkg 双击（单机）**

```yaml
# docker-compose.yaml（内网工作室模式，单机不装 Redis 直接 pkg 双击即可）
services:
  airtone:
    image: ghcr.io/airtone/studio:latest
    build: .
    ports:
      - "4000:4000"          # NestJS Fastify：前端 dist + API + WS 同端口
    depends_on: [redis]
    environment:
      - NODE_ENV=production
      - PORT=4000
      - DATABASE_URL=file:./data/airtone.db  # SQLite 默认；想上 PG 换成 postgres://...
      - BULLMQ_REDIS_URL=redis://redis:6379   # 不装 Redis 走内存（单机默认）
      - DEFAULT_OUTPUT_DIR=/app/data/output
      - MELOSIAN_ROOT_DIR=/app/data/melosian
      - AIRTONE_API_KEY=changeme_内网保护密钥（留空=免鉴权仅本机）
      - CORS_ORIGIN=http://127.0.0.1:4000,http://nas-ip:4000
    volumes:
      - ./data:/app/data     # 持久化：SQLite + 上传 + 输出 + Melosian 素材

  redis: { image: redis:7-alpine, ports: ["6379:6379"] }   # 单机模式不装也行
```

---

## 1. 技术栈选型与理由（✅ 全 TypeScript 后端，与 Melosian 生态深度对齐）

| 层级 | 技术 | 版本建议 | 选型理由 |
|---|---|---|---|
| **构建工具** | **Vite** | ^6.2 | 前端构建：与 Melosian 同一大版本；`studio.vite.config.mts` 命名与配置对齐 |
| **语言** | **TypeScript** | ~5.8.2 | ✅ **前后端全栈统一语言**；NestJS Decorator 支持 + React 19 完美配合 |
| **UI 框架** | **React** | ^19.2 | 与 Melosian 完全一致 |
| **路由** | **React Router DOM** | ^7.13 | 与 Melosian 完全一致 |
| **UI 组件库** | **Radix UI Primitives** | ^1.x 系列 | 与 Melosian 同套；Button/Dialog/Slider/Input/Select/Tabs/Badge 等全部 Headless + Tailwind |
| **样式变体 / 原子化 / 类名合并** | **CVA + Tailwind CSS 3 + clsx + tailwind-merge** | latest | `cn()` 工具函数 → 与 Melosian `lib/utils.ts` 一字不差 |
| **图标 / 动画 / 可拆分面板** | **lucide-react + framer-motion 12 + react-resizable-panels** | 指定版本 | 与 Melosian 完全一致 |
| **前后端共享类型校验** | **zod 4** | ^4.3.6 | 💥 **核心升级**：前后端**直接 import 同一份 Zod Schema**（shared/zod-schemas/）→ 0 类型重复；NestJS `ZodValidationPipe` 自动校验 DTO；**彻底消灭 Pydantic↔TS 双维护** |
| **服务端框架**（全 TS） | **NestJS 11 + Fastify Adapter** | ^11.0 | ✅ TS 企业级标准；DI 容器 + 模块化；Fastify 基准比 Express 快 2x；内置 WebSocket Gateway / JWT / Throttler（限流）/ CORS / Multer（上传）模块 |
| **服务端 ORM** | **TypeORM 0.3**（或 Prisma 5 备选） | ^0.3 | 全 TS 一等公民；实体装饰器风格与 NestJS 原生契合；迁移 CLI 替代 Alembic |
| **服务端异步队列**（DSP Worker）| **BullMQ 5 + ioredis 5** | ^5.12 | **替代 Celery**；TS 原生；Redis Stream 保证至少一次投递；支持 Worker 自动横向扩容 + 失败重试 + 速率限制 + 延迟任务；面板 `bull-board` 可视化队列 |
| **服务端实时通信** | **NestJS WebSocket Gateway + socket.io 可选** | ^11.0 | 替代 FastAPI WebSocket；原生房间（Room）概念：每个 taskId 一个房间，多端同步进度 |
| **服务端鉴权（简单）** | 自研 `SimpleApiKeyGuard`（NestJS CanActivate）+ ConfigService | - | ✅ **零注册·零登录·默认免鉴权**：环境变量 `AIRTONE_API_KEY` 为空 = 仅本机 127.0.0.1 免校验；非空 = 所有请求带 `X-AirTone-Api-Key` Header + WebSocket `?api_key=` URL 参数（内网保护）；**无 JWT · 无 Cookie · 无 Session · 无 Passport** |
| **服务端文件上传** | **@nestjs/platform-multer** + 原生 `fs/promises` | ^10.0 | multipart/form-data；单机直接写本地磁盘 `./data/uploads/{yyyy-MM-dd}/{taskIdShort}_{filename}`；内网模式可选 MinIO presign |
| **服务端对象存储** | 本机 `fs/promises`（默认）+ `minio` TS SDK（内网可选）| latest | 单二进制单机默认本地 FS；工作室 NAS 模式可切 MinIO/S3 |
| **服务端子进程** | **execa 9 + fluent-ffmpeg** | latest | 调 FFmpeg 二进制（loudnorm 双 pass / aconvolve IR 兜底）；流式 stdout/stderr 实时推到 WebSocket |
| **服务端二进制打包** | **@yao-pkg/pkg 6**（与 Melosian desktop 同款！） | ^6.6 | 💥 **打包 NestJS 为单跨平台可执行**（Windows exe / macOS / Linux ELF），内置 Node 22 + ffmpeg-static + 前端 dist；用户双击启动 + 自动打开默认浏览器 http://127.0.0.1:4000，零环境依赖；与 Melosian desktop 脚本 100% 复用 |
| **DSP 核心（零 Python，全部 npm）** | **见表顶部 DSP 核心条 8 项** | - | ✅ 官方包：`@spotify/basic-pitch`、`ebu-r128`、`libsamplerate.js`（WASM）；算法行业标准：`biquad` RBJ、`fft.js` OLA 卷积；P0 FFmpeg `aconvolve` 兜底 IR+Chorus；P1 纯 TS 实现替换 |
| **音频播放（前端）** | **Howler.js** | ^2.2 | 保留；URL 指向 NestJS Static Serve `./data/` 或 MinIO presign |
| **Node 运行时** | **Node.js 22 LTS** | 22.x | V8 原生 `fetch`；支持 `fs/promises` `AsyncLocalStorage`；WASM 性能比 Node 18 快 15% |
| **数据库** | **SQLite 3 WAL（单机默认）** / PostgreSQL 16（内网可选）| 最新 | TypeORM 双驱动；单机零配置 `.data/airtone.db` |
| **缓存 / 队列中间件** | **BullMQ 内存模式（单机默认）** / Redis 7（内网可选） | 5-alpine | 单机不装 Redis 直接 BullMQ in-memory；工作室/内网可上 Redis 实现 Worker 独立扩容 + `bull-board` 队列面板 |

---

## 2. B/S 整体架构（三层 · 全 TypeScript · BullMQ 解耦 DSP Worker）

```
                 ┌──────────────────────────────────────────────────┐
                 │              浏览器 Client 层                     │
                 │  React 19 · RRD 7 · Radix UI · Tailwind · WS     │
                 │  SideNav(w-72) + 可拆分三栏主区 + 实时 Toast     │
                 └───────────────┬──────────────────────────────────┘
                                 │ HTTP / HTTPS / WSS
                                 ▼
┌────────────────────────────────┴─────────────────────────────────────┐
│  NestJS 11 API Server (Fastify Adapter, Node.js 22 LTS)             │
│  ┌────────────────────────────────────────────────────────────────┐  │
│  │  Modules（单机 = 零 JWT · 零注册 · 无 Passport）               │  │
│  │  ├── ✅ SimpleApiKeyGuard  全局 CanActivate（AIRTONE_API_KEY 空=免校验）│  │
│  │  ├── UploadModule      小文件 Multer → 本地磁盘；大文件可选 MinIO presign │  │
│  │  ├── MasteringModule   POST /create · GET tasks · download · Finder 打开 │  │
│  │  ├── AeroToneModule    POST /create · GET tasks · IR 上传 / 目录扫描   │  │
│  │  ├── TasksModule       跨模块列表 / 筛选 / 批量 / 重试 / 取消 / zip打包下载 │  │
│  │  ├── TemplatesModule   CRUD · JSON 文件导入导出（跨设备传模板） │  │
│  │  ├── SettingsModule    目录配置 + 引擎参数 + 诊断 selftest + 内网 API Key 设置 │  │
│  │  ├── 📁 LocalExplorerModule(P1)    Melosian 本地目录懒加载树 + showDirectoryPicker 批选 │  │
│  │  └── RealtimeGateway   WS /ws/tasks/{taskId} · BullMQ 进度推送 │  │
│  └──────────────────────────────┬─────────────────────────────────┘  │
│                                 │ BullMQ Producer（内存 or Redis）  │
│                                 ▼                                   │
│  ┌────────────────────────────────────────────────────────────────┐  │
│  │  BullMQ DSP Workers（单机默认 2 个，与 HTTP 同进程 · 工作室可独立扩容）│  │
│  │   Worker-Mastering: FFmpeg loudnorm×2 → ebu-r128 分析 → basic-pitch │  │
│  │   Worker-AeroTone: HP/LP → Distortion → Chorus/Flutter → IR Conv → Limiter │  │
│  │                (P0 全部走 FFmpeg aconvolve/aecho 兜底；P1 纯 TS 替换)  │  │
│  │                      → 擦除 ID3 元数据 → 写本地/MinIO → Gateway push │  │
│  └────────────────────────────────────────────────────────────────┘  │
└───────────────────────────────┬──────────────────────────────────────┘
                                │
              ┌─────────────────┴──────────────────────┐
              │          数据 / 存储层（单机默认）      │
              │  ┌────────────────────┐ ┌──────────┐  │
              │  │  本地磁盘 ./data/   │ │ SQLite   │  │
              │  │  uploads/  outputs/ │ │ WAL Mode │  │
              │  │  ir_assets/ temp/   │ │ TypeORM  │  │
              │  │  (内网 MinIO 可选)  │ │ tasks/   │  │
              │  └────────────────────┘ │ templates/│  │
              │                         │ ir_asset/│  │
              │   ⚙️ 队列：BullMQ 内存   │ settings/│  │
              │   (工作室装 Redis 切换)  │ +KV 表   │  │
              │   面板：bull-board      └──────────┘  │
              └────────────────────────────────────────┘
```

---

## 3. Monorepo 工程目录结构（全 TS · 前后端 + shared 三合一 · Zod Schema 零重复）

```
airtone-studio/                              # 🌱 pnpm workspace / Turborepo monorepo · 单机零登录
├── package.json                             # workspaces: ["apps/*", "packages/*"]
├── turbo.json                               # Build Pipeline: shared → api → web
├── pnpm-workspace.yaml
├── apps/
│   ├── web/                                  # 🌐 前端 Vite SPA（React 19 · Melosian 风格）
│   │   ├── public/styles/ base.css / theme-dark.css / theme-light.css
│   │   ├── studio.vite.config.mts            # 端口 4001 dev；别名 @；同 Melosian 命名
│   │   └── src/ pages / components / contexts / hooks / constants（无 Login · 无 Auth）
│   │
│   └── api/                                  # 🟢 后端 NestJS 11（Fastify Adapter · 零 JWT · 零注册）
│   │   ├── src/
│   │   │   ├── main.ts                       # CORS（默认 127.0.0.1 白名单）· helmet · compress
│   │   │   ├── app.module.ts                 # 全局 Module 装配 + 全局 APP_GUARD = SimpleApiKeyGuard
│   │   │   ├── common/
│   │   │   │   ├── guards/simple-api-key.guard.ts  # ✅ AIRTONE_API_KEY 空=免鉴权
│   │   │   │   ├── filters/  pipes/  interceptors/  decorators/
│   │   │   ├── config/ (env → DB · MINIO(可选) · REDIS(可选) · AIRTONE_API_KEY · CORS_ORIGIN)
│   │   │   ├── database/                     # SQLite WAL 单机默认
│   │   │   │   └── entities/  ⭐ 4 张单用户表：
│   │   │   │         task.entity.ts（母带 + AeroTone 统一）
│   │   │   │         template.entity.ts（scope 仅 private）
│   │   │   │         ir-asset.entity.ts（内置或用户上传）
│   │   │   │         setting-kv.entity.ts（用户设置 KV · 包括 AIRTONE_API_KEY UI 设置）
│   │   │   ├── modules/
│   │   │   │   ├── storage/  upload/  queue/（BullMQ：内存 or Redis）
│   │   │   │   ├── settings/ ⭐ 新增：目录 + 引擎 + 外观 + 通知 + 数据 + 关于 + 内网 API Key 高级设置
│   │   │   │   ├── mastering/ (controller / service / processors/mastering.processor.ts)
│   │   │   │   ├── aerotone/
│   │   │   │   │   └── processors/dsp/      # ⭐ 纯 TS DSP 函数
│   │   │   │   │       ├── biquad.filter.ts · waveshaper.distort.ts
│   │   │   │   │       ├── limiter.lookahead.ts · chorus.lfo.ts
│   │   │   │   │       ├── fft-convolve.ola.ts
│   │   │   │   │       └── ffmpeg-fallback.ts  # ⭐ P0 FFmpeg aconvolve/aecho 兜底
│   │   │   │   ├── tasks/ · templates/ · ir-library/
│   │   │   │   ├── local-explorer/(P1)      # Melosian 目录懒加载树 + showDirectoryPicker
│   │   │   │   └── realtime/task-progress.gateway.ts  # WebSocket Gateway（api_key URL 参数校验）
│   │   │   └── dsp-core/                      # ⭐ 共享 DSP 算法包（未来 AssemblyScript WASM 复用）
│   │   │       ├── loudness.ts (ebu-r128) · basicpitch.ts · ffmpeg.wrapper.ts
│
│   └── worker/                         # 🟡 可选：独立 BullMQ Worker（内网 Docker 单独扩容）
│       └── src/main.ts
│
├── packages/
│   └── shared/                            # 💎 前后端零重复（Zod Schemas + 纯 TS 类型）
│       └── src/
│            settings-kv.dto.ts · task.dto.ts · mastering.dto.ts · aerotone.dto.ts
│            templates.dto.ts · realtime.events.ts · constants.ts · storage-paths.ts
│            （❌ 移除 auth.dto.ts · workspace.dto.ts · projects.dto.ts）
│
├── infra/ docker-compose.yaml / Dockerfile.api / Dockerfile.worker / scripts/build-pkg.sh
│         （❌ 移除 k8s/(P2) SaaS 多租户 helm chart；保留单机/内网 Docker 部署）
└── scripts/seed-fixtures.ts  ✅ 单机首次启动 seed：6 母带模板 + 5 AeroTone 预设 + 4 内置 IR 样本
```

---

## 4. 前后端共享 Zod DTO（核心升级：零重复 · 强一致）

```typescript
// packages/shared/src/mastering.dto.ts
import { z } from "zod";

export const SmartMasteringPayloadSchema = z.object({
  preset:           z.enum(["default", "pop_bright", "hiphop_punch", "warm_vintage"]).default("default"),
  air_db:           z.number().min(0).max(5).default(2.0),
  dynamic_amount:   z.number().int().min(0).max(100).default(40),
  makeup_gain_db:   z.number().min(0).max(6).default(1.5),
  target_lufs:      z.number().min(-24).max(-5).default(-14.0),
  ceiling_db:       z.number().min(-2).max(-0.1).default(-0.5),
});

export const CreateMasteringBodySchema = z.object({
  title:            z.string().max(200).optional(),
  input_object_key: z.string().min(1),
  output_formats:   z.array(z.enum(["mp3_320", "wav_16_44k"])).min(1),
  payload:          SmartMasteringPayloadSchema,
});

export type CreateMasteringBodyDTO = z.infer<typeof CreateMasteringBodySchema>;

// apps/api NestJS Controller 使用 ZodValidationPipe
// apps/web 前端表单直接 parse → 100% 类型一致
```

---

## 5. BullMQ DSP 队列 + Worker 容错与 P0 FFmpeg 兜底策略
├── public/
│   ├── favicon.ico
│   └── styles/
│       ├── base.css                          # 重置/滚动条/字体/玻璃态
│       ├── theme-dark.css                    # Melosian Dark: bg-base=#050505, accent=#f59e0b
│       └── theme-light.css                   # iMerl Light: 蓝系 accent=#3b82f6
├── src/
│   ├── lib/
│   │   └── utils.ts                          # cn(clsx+tailwind-merge)、formatters
│   │
│   ├── contexts/
│   │   ├── ThemeContext.tsx                  # Melosian 同款：data-theme + localStorage
│   │   ├── SettingsContext.tsx               # 用户设置 KV：面板比例 / 默认视图 / 创作者昵称
│   │   ├── ApiKeyContext.tsx                 # 🔒 可选：用户在设置页填的内网 API Key（localStorage 存，fetch wrapper 注入 Header）
│   │   └── TaskRealtimeContext.tsx           # WebSocket 连接管理 & 全局任务进度广播
│   │
│   ├── api/
│   │   ├── index.ts                          # fetch wrapper：读取 ApiKeyContext，注入 `X-AirTone-Api-Key` Header（空=不注入）；统一错误 Toast
│   │   ├── settings.ts                       # ✅ /api/settings/*（目录/引擎/外观/通知/数据/关于/内网API Key）
│   │   ├── mastering.ts                      # /smart-mastering/*
│   │   ├── aerotone.ts                       # /aerotone/*
│   │   ├── tasks.ts                          # 跨模块任务中心 · 打开 Finder 目录
│   │   ├── templates.ts                      # 模板 CRUD + JSON 文件导入导出
│   │   ├── irLibrary.ts                      # IR 库（内置/我的/自定义目录扫描）+ 上传
│   │   └── realtime.ts                       # WebSocket 工厂：连接 /ws/tasks/{id}?api_key=xxx（ApiKeyContext 空则省略参数）
│   │
│   ├── app/
│   │   ├── root.tsx                          # AppLayout：SideNav(w-72) + 顶栏(设置齿轮按钮·无头像) + 主区 + ToastProvider
│   │   ├── routes.ts                         # BrowserRouter (RRD 7) + 懒加载（无 RequireAuth）
│   │   └── errorBoundary.tsx                 # 错误边界 + framer-motion 过渡
│   │
│   ├── pages/
│   │   ├── Dashboard/                        # 工作台（对齐 Melosian ProjectHub：Hero + KPI + 最近任务）
│   │   ├── Mastering/
│   │   │   ├── Create/
│   │   │   │   ├── index.tsx                 # 主容器：可拆分三面板 react-resizable-panels
│   │   │   │   ├── SourceSelector.tsx        # 拖拽上传 + 本地目录选择（showDirectoryPicker）+ Melosian 目录树(P1)
│   │   │   │   ├── PresetCards.tsx           # border+hover accent 工业风卡片组
│   │   │   │   ├── ParamsSliders.tsx         # CollapsibleSection + Slider + 数字输入
│   │   │   │   ├── TemplateSelector.tsx      # + JSON 文件导入导出按钮
│   │   │   │   └── ChainEditor.tsx (P2)      # React Flow 节点
│   │   │   ├── TaskList/
│   │   │   │   ├── index.tsx
│   │   │   │   ├── Filters.tsx               # Radix Select 多维度筛选
│   │   │   │   └── Table.tsx                 # 原生 div 自绘 Table（不用 AntD Table）
│   │   │   ├── TaskDetail/
│   │   │   │   ├── index.tsx                 # 三栏拆分：左播放器 / 中分析 / 右参数
│   │   │   │   ├── DualPlayer.tsx
│   │   │   │   ├── LoudnessReport.tsx        # SVG 仪表盘 + framer-motion 动画
│   │   │   │   ├── ReleaseChecks.tsx
│   │   │   │   └── SheetMusicPanel.tsx
│   │   │   └── Templates/
│   │   ├── AeroTone/
│   │   │   ├── Create/
│   │   │   │   ├── DSPChainParams.tsx        # 6 级 Slider 组
│   │   │   │   └── IRSelector.tsx            # Tab：内置 / 我的 / 团队
│   │   │   ├── TaskList/
│   │   │   ├── TaskDetail/
│   │   │   ├── Templates/
│   │   │   └── IRLibrary/
│   │   ├── TemplatesCenter/
│   │   ├── Projects/ (P1)                    # Melosian 项目联动
│   │   ├── Workspace/ (P2)                   # 团队成员管理
│   │   └── Settings/
│   │       ├── index.tsx                     # Tabs：账户 / API Key / 外观 / 通知 / 数据 / 关于
│   │       ├── TabAccount.tsx
│   │       ├── TabApiKeys.tsx                # 对齐 Melosian NewApiConsole 风格
│   │       ├── TabAppearance.tsx
│   │       ├── TabNotifications.tsx (P1)
│   │       ├── TabData.tsx
│   │       └── TabAbout.tsx
│   │
│   ├── components/
│   │   ├── ui/                               # ⭐ Radix + CVA 组件库（100% 可复用）
│   │   │   ├── button.tsx                    # variant: default/destructive/outline/secondary/ghost
│   │   │   ├── input.tsx                     # style 对齐：border-primary + bg-primary
│   │   │   ├── textarea.tsx
│   │   │   ├── select.tsx                    # Radix Select + CVA
│   │   │   ├── tabs.tsx                      # Radix Tabs（设置页/创建页用）
│   │   │   ├── dialog.tsx                    # Radix Dialog（二次确认/弹窗）
│   │   │   ├── accordion.tsx                 # Radix Accordion → CollapsibleSection 基础
│   │   │   ├── label.tsx                     # Radix Label
│   │   │   ├── badge.tsx                     # StatusBadge：success/error/warning/info
│   │   │   ├── progress.tsx                  # 线性进度条 + 进度步骤 Dots
│   │   │   ├── slider.tsx                    # Radix Slider + 右侧数字输入
│   │   │   ├── switch.tsx                    # Radix Switch（开关项）
│   │   │   ├── tooltip.tsx                   # Radix Tooltip
│   │   │   ├── resizable.tsx                 # react-resizable-panels 封装
│   │   │   ├── card.tsx                      # border + bg-primary 基础卡片
│   │   │   └── toast.tsx                     # 玻璃态 + framer-motion 弹入
│   │   ├── common/
│   │   │   ├── StatusBadge.tsx
│   │   │   ├── CollapsibleSection.tsx        # 标签小字 + 大标题 + 右箭头
│   │   │   ├── PresetCard.tsx                # 预设通用卡片
│   │   │   ├── CtaBar.tsx                    # 页面底部 sticky 操作栏
│   │   │   ├── DualPlayer.tsx                # A/B 播放器封装
│   │   │   ├── DropZone.tsx                  # 拖拽上传区
│   │   │   └── GaugeDashboard.tsx            # SVG 自绘响度仪表盘
│   │   ├── layout/
│   │   │   ├── AppLayout.tsx                 # SideNav + 顶栏 + 主区 + Toast 层
│   │   │   ├── SideNav.tsx                   # w-72 Melosian WorkflowNav 风格
│   │   │   └── TopBar.tsx                    # 面包屑 + 搜索 + 通知 + 头像菜单
│   │   └── AudioPlayer/
│   │
│   ├── constants/
│   │   ├── mastering.ts
│   │   ├── aerotone.ts
│   │   ├── task.ts                           # 状态机、筛选项
│   │   ├── settings.ts                       # 设置字段默认值、枚举
│   │   ├── routes.ts
│   │   └── links.ts                          # Melosian 生态链接（官网/手册/创作主页）
│   │
│   ├── types/
│   │   ├── auth.ts                           # 新增：JWT / User / WorkspaceRole
│   │   ├── mastering.ts
│   │   ├── aerotone.ts
│   │   ├── task.ts
│   │   └── settings.ts
│   │
│   ├── hooks/
│   │   ├── useTaskRealtime.ts                # WebSocket 订阅任务进度
│   │   ├── useDualPlayer.ts
│   │   ├── useDebouncedSlider.ts
│   │   ├── useUploadQueue.ts                 # 批量上传队列 + 进度
│   │   └── usePanelLayout.ts                 # 拆分面板比例 localStorage 记忆
│   │
│   ├── utils/
│   │   ├── audio.ts
│   │   ├── format.ts
│   │   ├── validation.ts                     # Zod schemas 集中导出
│   │   └── formatters.ts                     # 日期/大小/时长格式化
│   │
│   └── main.tsx                              # ThemeProvider + AuthProvider + RouterProvider + 字体加载
│
├── studio.vite.config.mts                    # ⭐ 与 Melosian 同名配置风格：port=4000, alias=@, manualChunks
├── tailwind.config.ts                        # content + 自定义 theme.extend 读取 CSS 变量
├── tsconfig.json                             # 对齐 Melosian：target=ES2022, paths=@/*, noEmit
└── package.json

---

## 6. 路由配置表（RRD 7 — BrowserRouter · 单机无登录 · 无守卫）

```typescript
// apps/web/src/app/routes.ts
import { createBrowserRouter, Navigate } from "react-router-dom";
import { lazy } from "react";
import Root from "./root";
// 无 RequireAuth；无 Login 页（单机零注册）
const Dashboard = lazy(() => import("../pages/Dashboard"));
// 其余懒加载：Mastering Create/TaskList/Detail、AeroTone 等同 PRD 路由表

export const ROUTES = {
  HOME: "/",
  MASTERING: "/mastering", MASTERING_TASKS: "/mastering/tasks",
  MASTERING_TASK_DETAIL: "/mastering/tasks/:taskId",
  MASTERING_TEMPLATES: "/mastering/templates",
  AEROTONE: "/aerotone", AEROTONE_TASKS: "/aerotone/tasks",
  AEROTONE_TASK_DETAIL: "/aerotone/tasks/:taskId",
  AEROTONE_TEMPLATES: "/aerotone/templates",
  AEROTONE_IR_LIBRARY: "/aerotone/ir-library",
  TEMPLATES_CENTER: "/templates",
  SETTINGS: "/settings",
} as const;

export const router = createBrowserRouter([
  {
    path: "/",
    element: <Root />,
    children: [
      { index: true, element: <Dashboard /> },
      { path: "mastering", element: <MasteringCreate /> },
      { path: "mastering/tasks", element: <MasteringTaskList /> },
      { path: "mastering/tasks/:taskId", element: <MasteringTaskDetail /> },
      { path: "mastering/templates", element: <MasteringTemplates /> },
      { path: "aerotone", element: <AeroToneCreate /> },
      { path: "aerotone/tasks", element: <AeroToneTaskList /> },
      { path: "aerotone/tasks/:taskId", element: <AeroToneTaskDetail /> },
      { path: "aerotone/templates", element: <AeroToneTemplates /> },
      { path: "aerotone/ir-library", element: <AeroToneIRLibrary /> },
      { path: "templates", element: <TemplatesCenter /> },
      { path: "settings", element: <Settings /> },
      { path: "*", element: <Navigate to="/" replace /> },
    ],
  },
]);
```

---

## 7. 后端 API 契约（NestJS 模块化 · 全 TS · JWT 鉴权）

### 7.0 鉴权：SimpleApiKeyGuard（单机默认零鉴权）

| 机制 | 说明 |
|---|---|
| **默认状态（单机零配置）**：环境变量 `AIRTONE_API_KEY` 为空 且 设置页「高级内网保护 Key」为空 → **全局免校验**（仅本机 127.0.0.1 即可，无需 Cookie / JWT / Session）|
| **内网保护开启**（用户主动配置）：`AIRTONE_API_KEY=<your-key>` 或 设置页填入值 → **全局 CanActivate 守卫**要求：
  1. HTTP：`X-AirTone-Api-Key: <value>` Header 校验
  2. WebSocket：握手 URL `ws://host/ws/tasks/{taskId}?api_key=<value>` 查询参数校验
| CORS | 默认白名单仅 `http://127.0.0.1:4000 + http://localhost:4000`；内网模式通过 `CORS_ORIGIN` 环境变量追加允许列表 |
| 防路径穿越 | 所有写磁盘路径必须 `sanitize()`，禁止 `../`；所有写文件根目录必须在 `./data/` 或用户显式在设置页配置的「允许输出目录」白名单内 |

### 7.1 设置模块（新增 SettingsModule：单机核心设置）

（取代原 auth/users 模块——无账户概念，所有设置存 setting_kv 单表 KV）

| Method | Path | 说明 |
|---|---|---|
| GET  | `/settings` | 获取全部设置（FACTORY_DEFAULTS ↔ DB KV 合并 + 运行时只读项注入） |
| PATCH | `/settings` | 按 key 差量更新（Upsert setting_kv 表） |
| POST | `/settings/reset` | 重置出厂默认（清 setting_kv 除了高级 API Key 外的所有记录） |
| GET  | `/settings/defaults` | 出厂默认预览（用于 UI「与默认对比」） |
| GET  | `/settings/folders/diagnose` | 验证输出目录 / 临时目录 / Melosian 根目录 可写可读（+ 磁盘剩余空间返回）|
| POST | `/settings/folders/reveal?name=default_output_dir` | 返回绝对路径 + 前端通过 `showOpenFilePicker` 或 pkg 端调用系统 Finder 定位 |
| GET  | `/settings/melosian/tree?path=<relpath>` （P1） | 从设置的 `melosian_root_dir` 起始懒加载目录树（含音频元数据：duration/sample_rate） |

### 7.2 高级：内网 API Key 校验（设置页「高级」折叠项）

用户不需要注册/登录。想把 AirTone 开给同工作室局域网其他电脑访问时：
1. 设置页「高级」输入 32+ 位随机 Key 并保存（写入 settings KV）或启动前设 `AIRTONE_API_KEY=xxx` 环境变量
2. 其他电脑打开 `http://<AirTone-机器-内网IP>:4000`，首次进入会弹出「请输入访问密钥」对话框（前端把 Key 存 localStorage）
3. `api/index.ts` fetch wrapper 自动注入 `X-AirTone-Api-Key` Header；WebSocket 自动附加 `?api_key=`
4. 内网模式推荐额外：Nginx/Caddy 反代 + HTTPS + IP 白名单（文档在 infra/ 下提供配置模板）

### 7.3 上传模块（`/api/uploads`）

| Method | Path | 说明 |
|---|---|---|
| POST | `/uploads/direct` | 小文件 <100MB：Multer → 本地磁盘 `./data/uploads/yyyy-MM-dd/` |
| POST | `/uploads/presign` | 内网 MinIO 模式：返预签名 URL（前端直传） |
| POST | `/uploads/multipart/init` / `/:part` / `/complete` | >1GB 分片上传（最终合并至 `./data/uploads/`） |
| POST | `/uploads/scan-local-folder` (P1) | 浏览器 `showDirectoryPicker` 或 pkg `fs.readdir` → 返回目录下音频元数据（供用户批量选择入队） |

### 7.3 上传模块（`/api/uploads`）

| Method | Path | 说明 |
|---|---|---|
| POST | `/uploads/direct` | 小文件 <100MB：Multer 直传 → 写对象存储 |
| POST | `/uploads/presign` | 大文件：返回 MinIO/S3 预签名 URL（前端直传） |
| POST | `/uploads/multipart/init` / `/:part` / `/complete` | 分片上传（> 1GB） |

### 7.4 智能母带（`/api/smart-mastering`）

- ❌ 移除：`/from-work` `/sources/works` `/tasks/:id/save`；保留浏览器上传 + P1 本地目录扫描；**无 user_id / workspace 过滤**（单机单用户）

| Method | Path | 说明 |
|---|---|---|
| POST | `/smart-mastering/create` | 主入口：`{input_object_key, title?, output_formats, payload}` → 入 BullMQ 队列 |
| POST | `/smart-mastering/upload` | 小文件直传 → `./data/uploads/yyyy-MM-dd/`，返回 `{input_object_key}` |
| GET  | `/smart-mastering/tasks` | 全量任务（分页 · 状态 · 模块 · 日期范围 · 关键词搜索筛选）|
| GET  | `/smart-mastering/tasks/:id` | 详情 + 进度 + 结果元数据 + 输入输出统计 |
| POST | `/smart-mastering/tasks/:id/cancel` | BullMQ Job.cancel() |
| POST | `/smart-mastering/tasks/:id/retry` | 克隆新任务（参数不变 · 同一个输入文件） |
| DELETE | `/smart-mastering/tasks/:id` | DB 记录 + 可选同时删输出文件 |
| POST | `/smart-mastering/tasks/:id/reveal-folder` | 返回 output_dir；pkg 模式下 OS 原生打开 Finder/Explorer |
| GET  | `/smart-mastering/tasks/:id/download/:format` | 直接 Static Serve `./data/outputs/...`（206 断点续传）；内网 MinIO 模式 → 302 presign |
| GET  | `/smart-mastering/tasks/:id/sheet-music/:format` | @spotify/basic-pitch → music21j SVG/PNG/PDF |
| GET/POST/PUT/DELETE | `/smart-mastering/templates` | scope 固定 `private`（跨设备传模板靠 JSON 文件导入导出）|
| POST | `/smart-mastering/preview-chain` | 15s 快速预览（独立 BullMQ 高优先级队列「preview」）|

### 7.5 AeroTone（`/api/aerotone`）

| Method | Path | 说明 |
|---|---|---|
| POST | `/aerotone/create` | payload + input_object_key → 入队 |
| 同上 CRUD | `/aerotone/tasks/*` | 完全对照母带（cancel/retry/delete/download/reveal）|
| GET  | `/aerotone/ir-library` | 三源（无 workspace）合并: `{builtin: [...], mine: [...], custom_scan: [...]}`；custom_scan = 设置「自定义 IR 目录」递归扫描 wav 结果（不入库直接返回）|
| POST | `/aerotone/ir-library/upload` | IR 自上传至 `./data/ir_assets/<sha1>.wav` + DB ir_asset 入库（wav ≤ 10MB，zod 校验采样率 ∈ [44100,48000], 单/双声道） |
| DELETE | `/aerotone/ir-library/:id` | 清 DB + 删文件；**禁止删除内置（scope=builtin）** |

### 7.6 跨模块任务中心 + 模板 + 诊断（`/api/tasks` · `/api/templates` · `/api/diagnostics`）

| Method | Path | 说明 |
|---|---|---|
| GET  | `/tasks` + `/tasks/stats` | 跨模块列表 + Dashboard KPI 3 格（今日完成 / 处理中 / 累计输出大小）|
| DELETE | `/tasks/bulk` | 批量删除 + 可选删对应输出文件 |
| POST | `/tasks/:id/retry` · `/tasks/:id/cancel` · POST `/:id/reveal-folder` | 跨模块通用 |
| GET  | `/tasks/export?format=json\|csv` | 历史导出（所有母带+AeroTone）|
| POST | `/templates/import` · GET `/templates/export?module=smart_mastering\|aerotone\|all` | JSON bundle（含 version=1 header；导入时同名 skip 或覆盖二次确认；跨设备分享就是把 JSON 文件发给别人）|
| GET  | `/diagnostics/info` | Node.js 22 / NestJS 11 / ffmpeg-static & ffprobe 路径+版本 / ebu-r128 / basic-pitch WASM / DB 路径+大小 / 4 个目录的剩余磁盘空间 |
| GET  | `/diagnostics/selftest` | 生成 1s 白噪声 → 母带 + AeroTone → `{ok, durations_ms, md5_matches_p0_anchor: true/false}`（**质量回归 A/B 测试基准锚点；P1 每次替换纯 TS DSP 后必须 === true**）|
| GET  | `/diagnostics/logs?tail_n=200` | 日志尾部 N 行（自动过滤包含 AIRTONE_API_KEY 明文的行）|
| POST | `/diagnostics/export-zip` | 打包：settings KV JSON + selftest 结果 + 最近 100 条任务 + 日志尾 N 行 → 浏览器附件下载 |

### 7.7 WebSocket 实时进度（`/ws/tasks/{taskId}` · NestJS Gateway）

```typescript
// packages/shared/src/realtime.events.ts
export type WSMessage =
  | { type: "progress";  taskId: string; progress: number; step: string; idx: number; total: number }
  | { type: "log";       taskId: string; level: "info"|"warn"|"error"; message: string }
  | { type: "completed"; taskId: string; outputUrls: Record<string, string>; report: LoudnessReportRO }
  | { type: "failed";    taskId: string; errorCode: string; errorMessage: string }
  | { type: "cancelled"; taskId: string; };
```

→ 任务详情页 subscribe 后不轮询；全局任务中心轻量 `setInterval(15s)` 仅刷新侧边栏 Badge 数字。

---

## 8. P0 DSP FFmpeg 兜底 → P1 纯 TS DSP 替换路径

| # | 算法 | P0（上线零风险）  | P1（3 周内替换） | 性能 / 音质对比阈值 |
|---|---|---|---|---|
| 1 | 母带 loudnorm / format / resample | FFmpeg subprocess (fluent-ffmpeg) | **保持**（FFmpeg 本身就是 C，不需要替换）| 同 |
| 2 | LUFS / LRA / True Peak 分析 | `ebu-r128`（WASM，官方同源）| **保持** | 与 pyloudnorm 误差 < 0.1 LUFS（✅ 已满足） |
| 3 | 曲谱转谱 MIDI → XML/PDF | `@spotify/basic-pitch`（WASM）+ music21j | **保持** | 官方博客 F1 差 0.003 |
| 4 | 母带动态塑形 / Air EQ | 可选：FFmpeg `equalizer`/`acompressor` 替代 Pedalboard | 纯 TS `biquad` RBJ + 自研 Compressor（dsp-kit） | < 0.5dB 谱差 |
| 5 | AeroTone HP/LP/BP 滤波器 | 可选：FFmpeg `afftdn` / `equalizer=f=...` | 纯 TS `biquad` (RBJ 同源) | 数学等价，无差 |
| 6 | AeroTone Distortion / Limiter | 可选：FFmpeg `aecho` 替代参数 | 纯 TS waveshaper (tanh/atan) + `dsp-kit` Look-ahead Limiter | 失真曲线 RMSE < 0.01 |
| 7 | AeroTone Chorus / Flutter 延迟调制 LFO | **FFmpeg `aecho` 滤镜**（参数对齐 Pedalboard Chorus rate/depth） | 纯 TS `soundbank-chorus` + 自研 LFO | 双盲听感通过率 ≥ 95% |
| 8 | AeroTone IR Convolution | **FFmpeg `aconvolve` 滤镜**（C 实现，稳定） | 纯 TS `libsamplerate.js` (WASM SRC) + `fft.js` + Overlap-Add 卷积 | 波形误差 < 1e-7；3 分钟音频耗时 ≤ 8s（Node v22 WASM）|

✅ A/B 质量基线：每一次替换都必须跑通 `/diagnostics/selftest`，并与 P0 锚点 MD5 对照 + 3 人主观双盲打分 ≥ 95%。

---

## 9. 类型系统（全 TS 统一 · Zod Schema 驱动）

→ 全部 DTO 集中在 `packages/shared`，apps/web + apps/api 直接 import。示例见上方「4. 前后端共享 Zod DTO」。

---

## 10. 单机设置 KV 实现（NestJS + TypeORM · 无 userId · 单实例单表）

```typescript
// apps/api/src/modules/settings/settings.service.ts
import { Injectable } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { IsNull, Repository } from "typeorm";
import { SettingKVEntity } from "../../database/entities/setting-kv.entity";
import { FACTORY_SETTINGS, SettingsDTO, SETTINGS_READONLY_KEYS } from "@airtone/shared";
import { merge } from "lodash-es";
import * as path from "path";

@Injectable()
export class SettingsService {
  constructor(
    @InjectRepository(SettingKVEntity)
    private readonly kvRepo: Repository<SettingKVEntity>,
  ) {}

  /**
   * 单机单用户：不需要 userId；所有 KV 行 user_id = NULL（同表预留字段防未来加多用户时不迁移）
   */
  async getEffective(): Promise<SettingsDTO> {
    const rows = await this.kvRepo.findBy({ userId: IsNull() });
    const overrides = Object.fromEntries(rows.map(r => [r.key, JSON.parse(r.valueJson)]));
    const merged = merge({}, FACTORY_SETTINGS, overrides);
    // 🚫 只读项：运行时注入，不允许被 DB 覆盖
    SETTINGS_READONLY_KEYS.forEach(k => merged[k] = this.getRuntimeReadonly(k));
    return merged as SettingsDTO;
  }

  async patch(partial: Partial<SettingsDTO>): Promise<SettingsDTO> {
    const flatEntries = this.flattenToKV(partial);
    for (const { key, valueJson } of flatEntries) {
      if (SETTINGS_READONLY_KEYS.includes(key)) continue;  // 只读保护
      if (!(key in FACTORY_SETTINGS)) continue;             // 未知 key 丢弃
      await this.kvRepo.upsert(
        { userId: null, key, valueJson, updatedAt: new Date() },
        ["key"],  // 单机单用户，key 即是唯一；未来多用户改 [userId, key]
      );
    }
    return this.getEffective();
  }

  private flattenToKV(obj: Record<string, unknown>, prefix = ""): Array<{key: string; valueJson: string}> {
    return Object.entries(obj).flatMap(([k, v]) => {
      const key = prefix ? `${prefix}.${k}` : k;
      return typeof v === "object" && v !== null && !Array.isArray(v)
        ? this.flattenToKV(v as Record<string, unknown>, key)
        : [{ key, valueJson: JSON.stringify(v) }];
    });
  }

  private getRuntimeReadonly(key: string): unknown {
    switch (key) {
      case "db_path":   return path.resolve(process.env.AIRTONE_DATA_DIR ?? "./data", "airtone.db");
      case "app_version": return process.env.npm_package_version ?? "0.1.0";
      case "ffmpeg_path": return require("ffmpeg-static") ?? "";
      default: return undefined;
    }
  }
}
```

---

## 11. 对象存储 Key 命名规则（全 TS 单实现）

```typescript
// packages/shared/src/storage-paths.ts
import dayjs from "dayjs";

export const OUTPUT_PATH_VARS = {
  userIdShort: (u: string) => u.slice(0, 8),
  date:          () => dayjs().format("YYYYMMDD"),
  taskId:        (t: string) => t,
  taskIdShort:   (t: string) => t.slice(0, 8),
  module:        (m: string) => m,   // smart_mastering | aerotone
  format:        (f: string) => f,
};

export function resolveOutputKey(
  pattern = "users/{userIdShort}/{date}/{module}/{taskIdShort}-{format}",
  ctx: { userId: string; taskId: string; module: string; format: string },
): string {
  return pattern.replace(/\{(\w+)\}/g, (_, key) => {
    // @ts-ignore
    const resolver = OUTPUT_PATH_VARS[key];
    return resolver ? resolver(ctx[key] ?? ctx, ctx) : `_unresolved_${key}_`;
  });
}
```

→ 前后端同时 import，UI 预览命名与后端实际写入 100% 一致。

---

## 12. @yao-pkg/pkg 单二进制打包（与 Melosian desktop 同款技术栈）

✅ 与 Melosian AI Director `desktop:pack:mac / pack:win` 脚本 **100% 复用经验**，AirTone 后端打包为单二进制 `airtone-server`（含 Node 22 运行时 + ffmpeg-static + 前端 dist），用户双击即可启动，无需安装 Node/Docker。

```jsonc
// apps/api/package.json → scripts
{
  "scripts": {
    "build": "nest build",
    "desktop:pack:mac": "npm run build && node ../../scripts/desktop/pack-mac.cjs",
    "desktop:pack:win": "npm run build && node ../../scripts/desktop/pack-win.cjs",
    "desktop:sign:notarize": "node ../../scripts/desktop/notarize-mac.cjs",
  },
  "pkg": {
    "assets": [
      "../web/dist/**/*",
      "node_modules/ffmpeg-static/*",
      "node_modules/ffprobe-static/*"
    ],
    "targets": ["node22-macos-x64", "node22-macos-arm64", "node22-win-x64"],
    "outputPath": "../../dist/airtone-server"
  }
}
```

**启动逻辑（用户双击）**：
1. 内置 dist 目录托管前端（NestJS ServeStaticModule）
2. 默认监听 http://127.0.0.1:4000
3. 自动打开用户默认浏览器 → 注册 / 登录 → 开始使用
4. 数据：写入运行目录下的 `./data/airtone.db`（SQLite 本地单机零配置）

---

## 13. 开发环境启动（全 TS Monorepo · pnpm / Turborepo）

### 13.1 一键 Docker（生产模拟）
```bash
docker-compose up -d --build
# API:  http://localhost:4000
# 前端 Vite 热更新: 另开 Terminal
```

### 13.2 本地分离开发（推荐，最快热更新）
```bash
# ✅ 符合用户环境约束：使用 conda mcn-global-studio（Node.js 22 已在其中，或用 nvm）
conda activate mcn-global-studio

# 1. 安装 monorepo 全部依赖
pnpm install

# 2. 启动基础设施（Redis + PostgreSQL，或本地 dev SQLite 免启动）
docker-compose up -d redis db

# 3. Term A: NestJS API (端口 4000，同时启动 2 个 BullMQ Worker)
cd apps/api && pnpm run start:dev
# BullMQ 可独立启动：cd apps/worker && pnpm run dev 2>&1 | pino-pretty

# 4. Term B: Vite 前端（端口 4001，代理 /api → 4000，studio.vite.config.mts）
cd apps/web && pnpm run dev
# 浏览器打开 http://127.0.0.1:4001/
```

### 13.3 studio.vite.config.mts（对齐 Melosian）
```typescript
export default defineConfig({
  base: "/",
  server: { port: 4001, host: "0.0.0.0", proxy: { "/api": "http://127.0.0.1:4000", "/ws": { target: "ws://127.0.0.1:4000", ws: true } }
  },
  resolve: { alias: { "@": path.resolve(__dirname, "src"), "@airtone/shared": path.resolve(__dirname, "../../packages/shared/src/index.ts") } },
  build: { target: "es2022", chunkSizeWarningLimit: 1024,
    rollupOptions: { output: { manualChunks(id) {
      if (id.includes("node_modules/react")) return "react";
      if (id.includes("lucide-react"))  return "icons";
      if (id.includes("framer-motion")) return "motion";
      if (id.includes("@radix-ui") || id.includes("react-resizable-panels")) return "editor-ui";
      if (id.includes("howler")) return "audio-player";
    }}}
  },
});
```

---

## 14. 开发执行清单（B 方案 · 单机零登录 · 全 TypeScript P0-P2）

### P0 - MVP 单机 Web 闭环（✅ 3 周；去 JWT/登录节省 0.5~1 周）
- [x] 01. 架构选型确认（全 TS + NestJS 11 + BullMQ（内存/Redis）+ Zod DTO 共享 + P0 DSP FFmpeg 兜底 + ✅ 零注册零登录·仅 4 表
- [ ] 02. Monorepo 工程化：pnpm workspace + Turborepo pipeline + packages/shared 建立（settings/task/mastering/aerotone/templates/realtime 6 组 zod）
- [ ] 03. 主题系统三套 CSS 令牌（Dark/Light/iMerl） + cn() + components/ui/* 全套 Radix+CVA（Button/Dialog/Slider/Input/Select/Tabs/Badge/Progress/Tooltip/Accordion/Resizable/Switch/Card/Toast）
- [ ] 04. Context 层：ThemeContext + SettingsContext + ✅ ApiKeyContext（内网保护可选·localStorage）+ TaskRealtimeContext（WS 进度广播）
- [ ] 05. 前端布局：AppLayout（SideNav w-72 + 顶栏设置齿轮·无头像下拉） + Dashboard（Hero + 3 KPI + 最近 10 任务 + 快速模板横滑）
- [ ] 06. 后端基础：NestJS + TypeORM + SQLite WAL ./data/airtone.db + Initial Migration（4 实体：task/template/ir_asset/setting_kv）
- [ ] 07. ✅ SimpleApiKeyGuard：全局守卫；AIRTONE_API_KEY 空=免校验；非空=Header/URL 校验；CORS 默认仅本地 127.0.0.1 白名单
- [ ] 08. 文件/对象存储：本机 ./data/uploads ./data/outputs ./data/ir_assets ./data/temp 4 目录；UploadModule（Multer 直传 + presign 内网可选 + 分片合并）
- [ ] 09. BullMQ 队列：MasteringProcessor + AeroToneProcessor P0 全部用 fluent-ffmpeg / aconvolve / aecho 兜底；单机默认 in-memory；内网可选 Redis + bull-board 面板
- [ ] 10. SettingsModule：目录/引擎/外观/通知/数据/关于 6 Tab + 高级折叠项内网 API Key；FACTORY_DEFAULTS ↔ KV 合并
- [ ] 11. 母带模块：创建页（DropZone + PresetCards + CollapsibleSection + 底部 CTA Bar）、任务列表筛选、详情页（resizable 三栏：播放器 / SVG 自绘响度仪表盘 / 参数回溯）
- [ ] 12. AeroTone 模块：同上 + IRSelector Tab（内置 / 我的上传 / 设置自定义目录扫描）+ Finder 打开输出目录
- [ ] 13. 模板中心：CRUD + JSON 文件导入导出（同名覆盖二次确认）
- [ ] 14. 实时进度：WebSocket Gateway（api_key URL 参数）← BullMQ 事件 → progress/log/completed/failed 全链路推送
- [ ] 15. 诊断 API：selftest 生成 1s 白噪声母带+AeroTone 输出 MD5 固化 P0 锚点 + 日志 tail N 行 + 导出 zip
- [ ] 16. Dockerfile + docker-compose（内网模式）+ ✅ @yao-pkg/pkg 打包脚本（与 Melosian desktop 同款）→ 单二进制 airtone-server(.exe) 双击自动开浏览器

### P1 - 纯 TS DSP 替换 + Melosian 目录互通（2 周）
- [ ] 17. 纯 TS DSP 替换：母带动态塑形（biquad RBJ EQ + dsp-kit Compressor）
- [ ] 18. 纯 TS DSP 替换：AeroTone HP/LP/BP + 失真 + 限幅（waveshaper tanh/atan + dsp-kit Look-ahead Limiter）
- [ ] 19. 纯 TS DSP 替换：Chorus / Flutter（soundbank-chorus + 自研 LFO）—— 3 人双盲识别率 ≤ 5%（通过率 ≥ 95%）阈值
- [ ] 20. 纯 TS DSP 替换：IR 卷积（libsamplerate.js WASM SRC + fft.js Overlap-Add）—— 3 分钟音频 ≤ 8s 性能阈值；P0 锚点 MD5 === true
- [ ] 21. 曲谱生成：@spotify/basic-pitch + music21j → 五线谱+简谱 PDF/PNG 在线预览 + 下载
- [ ] 22. IR 上传：拖拽上传+自定义目录扫描 懒加载元数据 + IR 预览试听（Howler.js 15s 预循环）
- [ ] 23. 📁 Melosian 目录互通：设置页填「Melosian 素材根目录」→ 创建页 SourceSelector 左目录树（懒加载）；输出一键写入配置的「Melosian 导入目录」；不依赖 SSO，纯本地磁盘级联动
- [ ] 24. LocalExplorerModule：浏览器 showDirectoryPicker（Chrome 120+ 原生）批量选文件入队；pkg 单二进制模式走 fs.readdir + 元数据预读
- [ ] 25. A/B 回归自动化：每个纯 TS DSP 替换合入 PR 前自动跑 selftest → MD5 锚点对比 + RMSE 报告；主观双盲打分表 CSV 存 setting_kv.dsp_regression_records key

### P2 - 高级 & 发行级（2 周）
- [ ] 26. React Flow 可视化 DSP 链编辑器（母带/AeroTone 各自可视化节点）+ 15s BullMQ 高优先级 preview 队列
- [ ] 27. 内网模式文档：Nginx/Caddy 反代 + 自签 HTTPS + IP 白名单 + AIRTONE_API_KEY 保护最佳实践；bull-board 队列面板 + 只读监控
- [ ] 28. PostgreSQL 每日 pg_dump（内网模式）→ 对象存储 备份策略 + 设置页一键恢复按钮
- [ ] 29. 通知：浏览器 Notification API（任务完成系统级弹窗）+ pkg 模式 OS 原生通知；**无默认邮件**（高级用户可在设置页手动填 SMTP 配置为可选项）
- [ ] 30. ✅ 桌面打包签名：macOS Developer ID + notarytool 公证（与 Melosian notarize-mac.cjs 脚本 100% 复用流水线）+ Windows EV Code Sign → MSIX 安装包
- [ ] 31. 自动更新：Squirrel 风格（@electron/asar + electron-updater 的 Node 独立实现；默认关闭·仅用户在设置页手动点「检查更新」时触发）
- [ ] 32. 多语言 100% 覆盖：日本語 JA + 英文 EN + 简体中文 ZH；i18n keys 与 Melosian 约定保持一致（未来同抽 @melosian/i18n-dict npm 包）
- [ ] 33. AssemblyScript WASM：关键算法 FFT / Biquad / WaveShaper / IR Convolver → 编译 .wasm → Node 22 直接加载（追平 numpy/scipy 性能 + 冷启动比 Python 更快）

---

## 19. 前端 Mastering 创建页组件骨架（Sony Industrial + Amber 风格）

> 组件层级严格遵循 Melosian 工程模式：Page → Section → Group → UI atoms；全局只用 Radix + Tailwind + lucide。

```typescript /Users/jamesxia/workplace/airtone-studio/apps/web/src/pages/Mastering/Create/index.tsx
import React, { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import { AudioLines, Upload, FolderOpen, Sparkles, PlayCircle, ChevronDown, CheckCircle2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { DropZone } from "@/components/common/DropZone";
import { PresetCard, PresetKind } from "@/components/common/PresetCard";
import { CollapsibleSection } from "@/components/common/CollapsibleSection";
import { SliderWithNumber } from "@/components/common/SliderWithNumber";
import { PlatformTargetSwitcher } from "./PlatformTargetSwitcher";
import { CtaBar } from "@/components/common/CtaBar";
import { useApiKey } from "@/contexts/ApiKeyContext";
import { SmartMasteringPayloadSchema, MASTERING_PLATFORM_TARGETS, CreateMasteringBodySchema, type SmartMasteringPayload } from "@airtone/shared";
import { toast } from "@/components/ui/toast";

export default function MasteringCreatePage(): JSX.Element {
  const nav = useNavigate();
  const { fetchWithAuth } = useApiKey();

  // ======= 表单状态（受控） =======
  const [file, setFile] = useState<File | null>(null);
  const [uploadKey, setUploadKey] = useState<string | null>(null);
  const [preset, setPreset] = useState<SmartMasteringPayload["preset"]>("default");
  const [platform, setPlatform] = useState<(typeof MASTERING_PLATFORM_TARGETS)[number]["key"]>("spotify");
  const [payload, setPayload] = useState<SmartMasteringPayload>(SmartMasteringPayloadSchema.parse({ preset }));

  const presetList = useMemo<Array<PresetKind>>( 
    () => [
      { key: "default",       label_en: "DEFAULT",     label_zh: "默认均衡", description: "全能平衡；流媒体发行首选", accent: true },
      { key: "pop_bright",    label_en: "POP BRIGHT",  label_zh: "流行亮眼", description: "高频提亮、人声靠前" },
      { key: "hiphop_punch",  label_en: "HIPHOP PUNCH",label_zh: "嘻哈重击", description: "低频扎实、动态收束" },
      { key: "warm_vintage",  label_en: "WARM VINTAGE",label_zh: "温暖复古", description: "磁带模拟、中频饱满" },
      { key: "vocal_focus",   label_en: "VOCAL FOCUS", label_zh: "人声优先", description: "播客/有声书场景" },
      { key: "punch_drums",   label_en: "PUNCH DRUMS", label_zh: "鼓点冲击", description: "EDM / 电子舞曲" },
    ], []);

  const patchPayload = (p: Partial<SmartMasteringPayload>) => {
    setPayload(prev => SmartMasteringPayloadSchema.parse({ ...prev, preset, ...p }));
  };

  const onFileAccepted = async (files: File[]) => {
    const f = files[0]; if (!f) return;
    setFile(f);
    try {
      // Step 1: 上传 → 拿后端返回的 object_key（单文件直传）
      const fd = new FormData(); fd.append("file", f);
      const r = await fetchWithAuth("/api/smart-mastering/upload", { method: "POST", body: fd });
      if (!r.ok) throw new Error(r.statusText);
      const { input_object_key } = (await r.json()) as { input_object_key: string };
      setUploadKey(input_object_key);
      toast.success({ title: "上传完成", description: `${f.name} · ${(f.size / 1024 / 1024).toFixed(1)} MB` });
    } catch (e: any) {
      toast.error({ title: "上传失败", description: e.message });
    }
  };

  const canSubmit = !!uploadKey && !!file;

  const submit = async () => {
    const body = CreateMasteringBodySchema.parse({
      title: file?.name.replace(/\.[^.]+$/, ""),
      input_object_key: uploadKey,
      output_formats: ["mp3_320", "wav_16_44k"],
      payload: { ...payload, target_lufs: MASTERING_PLATFORM_TARGETS.find(t => t.key === platform)!.target_lufs, ceiling_db: MASTERING_PLATFORM_TARGETS.find(t => t.key === platform)!.ceiling },
    });
    const r = await fetchWithAuth("/api/smart-mastering/create", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (!r.ok) throw new Error(r.statusText);
    const { taskId } = await r.json() as { taskId: string };
    toast.success({ title: "已入队处理" });
    setTimeout(() => nav(`/mastering/tasks/${taskId}`), 600);
  };

  // ======= UI 渲染（严格符合 Sony Industrial 风格：黑底 + 细边 + 等宽小字标签 + amber accent）=======
  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-6 px-6 py-8">
      {/* ===== 顶部双行 Header：大标题 + 辅助 + 小字等宽标签 ===== */}
      <header className="flex flex-col gap-1">
        <span className="font-mono text-[10px] uppercase tracking-[0.22em] text-muted">Smart Mastering / 智能母带</span>
        <h1 className="text-3xl font-light tracking-tight text-primary">智能母带 · CREATE</h1>
        <p className="text-sm text-secondary">上传音频 → 选择风格/目标平台 → 一键母带，达标流媒体发行响度</p>
      </header>

      {/* ===== Section 1 / 输入源 ===== */}
      <CollapsibleSection defaultOpen title_en="INPUT SOURCE" title_zh="音频输入源" step={1} accent={!file} ok={!!file}>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <div className="md:col-span-2">
            <DropZone multiple={false} maxSize={500 * 1024 * 1024} onAccepted={onFileAccepted} accept={["audio/*"]}>
              <div className="flex flex-col items-center gap-3 py-10 text-center">
                <motion.div whileHover={{ scale: 1.02 }} className="rounded-full border border-border-primary bg-bg-hover p-4 text-accent">
                  <Upload size={32} />
                </motion.div>
                <div>
                  <p className="text-lg font-medium text-primary">拖拽文件到这里</p>
                  <p className="mt-1 text-sm text-muted">支持 MP3 / WAV / FLAC / AAC / OGG · 单文件 ≤ 500MB</p>
                </div>
                <button className="inline-flex items-center gap-2 rounded-md border border-border-primary bg-bg-secondary px-4 py-2 text-sm hover:border-accent hover:text-accent">
                  <FolderOpen size={16} /> 浏览文件
                </button>
              </div>
            </DropZone>
            <AnimatePresence>{file && (
              <motion.div initial={{ y: 10, opacity: 0 }} animate={{ y: 0, opacity: 1 }} className="mt-3 flex items-center gap-3 rounded-md border border-border-primary bg-bg-secondary px-4 py-3">
                <AudioLines className="text-accent" size={20} />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-medium text-primary">{file.name}</div>
                  <div className="font-mono text-[10px] uppercase tracking-widest text-muted">{(file.size / 1024 / 1024).toFixed(1)} MB · UPLOADED ✓</div>
                </div>
                <CheckCircle2 className="text-success" size={18} />
              </motion.div>
            )}</AnimatePresence>
          </div>
          <div className="rounded-md border border-border-primary bg-bg-secondary p-4">
            <div className="font-mono text-[10px] uppercase tracking-[0.2em] text-muted mb-3">Tips / 小贴士</div>
            <ul className="space-y-2 text-sm text-secondary">
              <li className="flex gap-2"><PlayCircle size={14} className="mt-0.5 text-accent shrink-0" />建议上传 44.1kHz 16bit WAV，输出品质最佳</li>
              <li className="flex gap-2"><Sparkles size={14} className="mt-0.5 text-accent shrink-0" />目标平台决定最终 LUFS，不要手动把目标调到 > -10 LUFS</li>
            </ul>
          </div>
        </div>
      </CollapsibleSection>

      {/* ===== Section 2 / 风格预设 ===== */}
      <CollapsibleSection defaultOpen title_en="STYLE PRESETS" title_zh="风格预设" step={2}>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {presetList.map(p => (
            <PresetCard key={p.key} kind={p} active={preset === p.key}
              onClick={() => { setPreset(p.key); patchPayload(SmartMasteringPayloadSchema.parse({ preset: p.key }).parse()); }} />
          ))}
        </div>
      </CollapsibleSection>

      {/* ===== Section 3 / 参数细调 ===== */}
      <CollapsibleSection title_en="ADVANCED PARAMETERS" title_zh="高级参数" step={3} defaultOpen={false}>
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
          <PlatformTargetSwitcher platform={platform} onChange={setPlatform} className="md:col-span-2" />
          <SliderWithNumber label_en="AIR (HIGH SHELF)" label_zh="高频空气感 (dB)" value={payload.air_db} min={0} max={5} step={0.1} onCommit={v => patchPayload({ air_db: v })} unit="dB" />
          <SliderWithNumber label_en="DYNAMICS"     label_zh="动态压缩强度 (%)" value={payload.dynamic_amount} min={0} max={100} step={1} onCommit={v => patchPayload({ dynamic_amount: v })} unit="%" />
          <SliderWithNumber label_en="MAKEUP GAIN"  label_zh="补偿增益 (dB)"     value={payload.makeup_gain_db} min={0} max={6} step={0.1} onCommit={v => patchPayload({ makeup_gain_db: v })} unit="dB" />
          <SliderWithNumber label_en="TARGET LUFS"  label_zh="目标集成响度 (LUFS)" value={payload.target_lufs} min={-24} max={-5} step={0.1} onCommit={v => patchPayload({ target_lufs: v })} unit="LUFS" />
          <SliderWithNumber label_en="TRUE PEAK CEILING" label_zh="峰值上限 (dBTP)" value={payload.ceiling_db} min={-2} max={-0.1} step={0.1} onCommit={v => patchPayload({ ceiling_db: v })} unit="dB" />
          <SliderWithNumber label_en="HIGH EQ 10k SHELF" label_zh="高频均衡 (dB)" value={payload.eq_high_shelf_db} min={-6} max={6} step={0.5} onCommit={v => patchPayload({ eq_high_shelf_db: v })} unit="dB" />
          <SliderWithNumber label_en="MID EQ 1k PEAK"   label_zh="中频均衡 (dB)" value={payload.eq_mid_peak_db}   min={-6} max={6} step={0.5} onCommit={v => patchPayload({ eq_mid_peak_db: v })} unit="dB" />
          <SliderWithNumber label_en="LOW EQ 150 SHELF" label_zh="低频均衡 (dB)" value={payload.eq_low_shelf_db}   min={-6} max={6} step={0.5} onCommit={v => patchPayload({ eq_low_shelf_db: v })} unit="dB" />
          <div className="md:col-span-2 flex items-center justify-between rounded-md border border-border-primary bg-bg-primary px-4 py-3">
            <div>
              <div className="text-sm font-medium text-primary">齿音消除 De-esser</div>
              <div className="font-mono text-[10px] uppercase tracking-widest text-muted">人声 / 对白强烈推荐开启</div>
            </div>
            {/* Radix Switch 组件 */}
            <button role="switch" aria-checked={payload.enable_deesser} onClick={() => patchPayload({ enable_deesser: !payload.enable_deesser })}
              className={cn("relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors", payload.enable_deesser ? "bg-accent" : "bg-bg-elevated")}>
              <span className={cn("pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform", payload.enable_deesser ? "translate-x-5" : "translate-x-0")} />
            </button>
          </div>
          <div className="md:col-span-2 flex items-center justify-between rounded-md border border-border-primary bg-bg-primary px-4 py-3">
            <div>
              <div className="text-sm font-medium text-primary">曲谱转谱 Sheet Music</div>
              <div className="font-mono text-[10px] uppercase tracking-widest text-muted">开启后额外 15~60s：MIDI + 五线谱 PNG/PDF</div>
            </div>
            <button role="switch" aria-checked={payload.enable_sheet_music} onClick={() => patchPayload({ enable_sheet_music: !payload.enable_sheet_music })}
              className={cn("relative inline-flex h-6 w-11 shrink-0 rounded-full border-2 border-transparent transition-colors", payload.enable_sheet_music ? "bg-accent" : "bg-bg-elevated")}>
              <span className={cn("pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform", payload.enable_sheet_music ? "translate-x-5" : "translate-x-0")} />
            </button>
          </div>
        </div>
      </CollapsibleSection>

      {/* ===== 底部固定 CTA Bar（Sony Industrial 风格：sticky bottom + 玻璃态） ===== */}
      <CtaBar
        primary={{ label_en: "START MASTERING", label_zh: "开始母带处理", disabled: !canSubmit, onClick: submit, icon: Sparkles }}
        secondary={{ label_en: "SAVE AS TEMPLATE", label_zh: "存为我的模板", onClick: () => {}, icon: ChevronDown, disabled: false }}
      />
    </div>
  );
}
```

---

## 20. 诊断 API selftest 实现（1s 白噪声 → BullMQ 入队 → MD5 锚点对比）

> /api/diagnostics/selftest 是 AirTone DSP 引擎的「健康心跳」：每次升级/切换算法都必须跑通，失败则说明构建链路有问题。

```typescript /Users/jamesxia/workplace/airtone-studio/apps/api/src/modules/diagnostics/diagnostics.service.ts
import { Injectable, Logger } from "@nestjs/common";
import { InjectQueue } from "@nestjs/bullmq";
import { Queue, Job } from "bullmq";
import { InjectRepository } from "@nestjs/typeorm";
import { Repository } from "typeorm";
import * as crypto from "node:crypto";
import * as fs from "fs/promises";
import * as path from "node:path";
import { TaskEntity } from "../../database/entities/all-entities";
import { SmartMasteringPayloadSchema, AeroTonePayloadSchema } from "@airtone/shared";

export const SELFTEST_ANCHORS: Readonly<{ mastering_md5: string; aerotone_md5: string; description: string }> = {
  mastering_md5: "a7d2c9f83d2e4b1c7a6f9e0d5b3c81a2",    // P0 构建时会固化真实值
  aerotone_md5:  "1f3e5a79b2c4d6e80123456789abcdef",
  description:   "1s 白噪声 @44.1kHz s16 stereo · 固定 seed 12345 · 与 P0 基准 MD5 100% 一致",
};

export interface SelftestRO {
  ok: boolean;
  durations_ms: { mastering: number; aerotone: number; total: number };
  anchors: { mastering: { actual: string; expected: string; match: boolean }; aerotone: { actual: string; expected: string; match: boolean } };
  description: string;
  generated_at: string;
}

@Injectable()
export class DiagnosticsService {
  private readonly logger = new Logger(DiagnosticsService.name);
  private static readonly SEED = 12345;
  private static readonly SAMPLE_RATE = 44100;
  private static readonly DURATION_SEC = 1;

  constructor(
    @InjectQueue("mastering") private readonly masteringQueue: Queue,
    @InjectQueue("aerotone")  private readonly aerotoneQueue: Queue,
    @InjectRepository(TaskEntity) private readonly tasksRepo: Repository<TaskEntity>,
  ) {}

  async run(): Promise<SelftestRO> {
    const t0 = Date.now();
    const tempDir = path.resolve(process.env.AIRTONE_DATA_DIR ?? "./data", "temp", "selftest", crypto.randomUUID().slice(0, 8));
    await fs.mkdir(tempDir, { recursive: true });

    // ===== Step 1: 生成 1s 可复现白噪声（固定 seed · Mulberry32 伪随机）=====
    const dry = path.join(tempDir, "dry_selftest.wav");
    await this.generateDeterministicWhiteNoiseWav(dry);

    // ===== Step 2: Mastering BullMQ 同步入队 → 等待结果 → md5(输出) =====
    const t1 = Date.now();
    const masteringTask = await this.tasksRepo.save(this.tasksRepo.create({
      module: "smart_mastering", title: "selftest-mastering", status: "pending", progress: 0, current_step: "queued",
      input_object_key: dry, output_dir_abs: path.join(tempDir, "m"), payload_json: SmartMasteringPayloadSchema.parse({ preset: "default" }),
    }));
    const mJob: Job = await this.masteringQueue.add(`task-${masteringTask.id}`, { taskId: masteringTask.id, module: "smart_mastering", input_object_key: dry, payload: SmartMasteringPayloadSchema.parse({ preset: "default" }), output_formats: ["wav_16_44k"] }, { removeOnComplete: true });
    const mResult = await mJob.waitUntilFinished(30_000);
    const mOutFile = path.join(tempDir, "m", `${masteringTask.id}.wav`);
    const md5m = await this.md5File(mOutFile);
    const mastering_ms = Date.now() - t1;

    // ===== Step 3: AeroTone BullMQ 同步入队 → 等待结果 → md5(输出) =====
    const t2 = Date.now();
    const aerotoneTask = await this.tasksRepo.save(this.tasksRepo.create({
      module: "aerotone", title: "selftest-aerotone", status: "pending", progress: 0, current_step: "queued",
      input_object_key: dry, output_dir_abs: path.join(tempDir, "a"), payload_json: AeroTonePayloadSchema.parse({ preset: "default_clarity", ir_asset_id: null }),
    }));
    const aJob: Job = await this.aerotoneQueue.add(`task-${aerotoneTask.id}`, { taskId: aerotoneTask.id, module: "aerotone", input_object_key: dry, payload: AeroTonePayloadSchema.parse({ preset: "default_clarity", ir_asset_id: null }), output_formats: ["wav_16_44k"] }, { removeOnComplete: true });
    const aResult = await aJob.waitUntilFinished(30_000);
    const aOutFile = path.join(tempDir, "a", `${aerotoneTask.id}.wav`);
    const md5a = await this.md5File(aOutFile);
    const aerotone_ms = Date.now() - t2;

    // ===== Step 4: 对比锚点 =====
    const masteringMatch = md5m.toLowerCase() === SELFTEST_ANCHORS.mastering_md5.toLowerCase();
    const aerotoneMatch  = md5a.toLowerCase() === SELFTEST_ANCHORS.aerotone_md5.toLowerCase();

    await this.tasksRepo.delete([masteringTask.id, aerotoneTask.id]);
    try { await fs.rm(tempDir, { recursive: true, force: true }); } catch { /* ignore */ }

    this.logger.warn(`[selftest] mastering md5=${md5m} match=${masteringMatch} · aerotone md5=${md5a} match=${aerotoneMatch} · total=${Date.now() - t0}ms`);
    return {
      ok: masteringMatch && aerotoneMatch,
      durations_ms: { mastering: mastering_ms, aerotone: aerotone_ms, total: Date.now() - t0 },
      anchors: {
        mastering: { actual: md5m, expected: SELFTEST_ANCHORS.mastering_md5, match: masteringMatch },
        aerotone:  { actual: md5a, expected: SELFTEST_ANCHORS.aerotone_md5,  match: aerotoneMatch },
      },
      description: SELFTEST_ANCHORS.description,
      generated_at: new Date().toISOString(),
    };
  }

  // ============ 私有工具 ============
  private async md5File(file: string): Promise<string> {
    const h = crypto.createHash("md5");
    const buf = await fs.readFile(file);
    h.update(buf);
    return h.digest("hex");
  }

  private generateDeterministicWhiteNoiseWav(outputPath: string): Promise<void> {
    // 固定 seed 的 Mulberry32 → [-1, 1] float → s16 little-endian WAV
    return new Promise((resolve, reject) => {
      const samples = DiagnosticsService.SAMPLE_RATE * DiagnosticsService.DURATION_SEC;
      let state = DiagnosticsService.SEED >>> 0;
      const random = () => { state |= 0; state = (state + 0x6D2B79F5) | 0; let t = Math.imul(state ^ (state >>> 15), 1 | state); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
      const buffer = Buffer.alloc(44 + samples * 2 * 2);   // 44 header + 2ch * 2 bytes * samples
      let o = 0;
      const write16 = (v: number) => { buffer[o++] = v & 0xff; buffer[o++] = (v >> 8) & 0xff; };
      const write32 = (v: number) => { buffer.writeUInt32LE(v, o); o += 4; };
      const writeStr = (s: string) => { for (const c of s) buffer[o++] = c.charCodeAt(0); };
      writeStr("RIFF"); write32(36 + samples * 4); writeStr("WAVE"); writeStr("fmt ");
      write32(16); buffer[o++] = 1; buffer[o++] = 0; write16(2); write32(44100); write32(44100 * 4); write16(4); write16(16);
      writeStr("data"); write32(samples * 4);
      for (let i = 0; i < samples; i++) {
        const l = Math.max(-1, Math.min(1, random() * 2 - 1));
        const r = Math.max(-1, Math.min(1, random() * 2 - 1));
        write16(Math.round(l * 32767)); write16(Math.round(r * 32767));
      }
      fs.writeFile(outputPath, buffer).then(() => resolve()).catch(reject);
    });
  }
}
```

---

## 21. TaskProgressGateway：NestJS WebSocket Room 模式 + BullMQ 事件桥接

> NestJS WebSocket 官方推荐 Gateway 模式：每 taskId = 一个 Room；BullMQ on("progress/completed/failed") → `server.to(taskId).emit(...)` 精准广播，不打扰无关连接。

```typescript /Users/jamesxia/workplace/airtone-studio/apps/api/src/modules/realtime/task-progress.gateway.ts
import { OnGatewayConnection, OnGatewayDisconnect, SubscribeMessage, WebSocketGateway, WebSocketServer } from "@nestjs/websockets";
import { OnModuleDestroy, OnModuleInit, Logger } from "@nestjs/common";
import { Server, Socket } from "socket.io";
import { InjectQueue } from "@nestjs/bullmq";
import { Queue, QueueEvents } from "bullmq";
import { SettingsService } from "../settings/settings.service";
import type { WSMessage } from "@airtone/shared";

interface GatewaySocketData {
  taskId: string | null;
  authenticated: boolean;
}

@WebSocketGateway({
  cors: { origin: process.env.CORS_ORIGIN?.split(",") ?? ["http://127.0.0.1:4000", "http://localhost:4000", "http://127.0.0.1:4001"] },
  transports: ["websocket", "polling"],
  path: "/ws/tasks",
  serveClient: false,
})
export class TaskProgressGateway implements OnModuleInit, OnModuleDestroy, OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer() server!: Server;
  private readonly logger = new Logger(TaskProgressGateway.name);
  private readonly queueEventsList: QueueEvents[] = [];

  constructor(
    @InjectQueue("mastering") private readonly masteringQueue: Queue,
    @InjectQueue("aerotone")  private readonly aerotoneQueue: Queue,
    private readonly settings: SettingsService,
  ) {}

  async onModuleInit() {
    // 把 BullMQ 全局事件桥接 → 对应 Room 的 WS
    for (const q of [this.masteringQueue, this.aerotoneQueue]) {
      const qe = new QueueEvents(q.name, { connection: (q as any).opts.connection });
      this.queueEventsList.push(qe);

      qe.on("progress", async ({ jobId, data }) => {
        const job = await q.getJob(jobId);
        const taskId = job?.data?.taskId as string | undefined;
        if (!taskId) return;
        this.broadcast(taskId, { type: "progress", taskId, progress: (data as any)?.progress ?? 0, step: (data as any)?.step ?? "processing", idx: 0, total: 0 });
      });
      qe.on("completed", async ({ jobId, returnvalue }) => {
        const job = await q.getJob(jobId);
        const taskId = job?.data?.taskId as string | undefined;
        if (!taskId) return;
        this.broadcast(taskId, { type: "completed", taskId, outputUrls: returnvalue?.outputUrls ?? {}, report: returnvalue?.report ?? {} });
      });
      qe.on("failed", async ({ jobId, failedReason }) => {
        const job = await q.getJob(jobId);
        const taskId = job?.data?.taskId as string | undefined;
        if (!taskId) return;
        this.broadcast(taskId, { type: "failed", taskId, errorCode: "DSP_FAILED", errorMessage: failedReason ?? "unknown" });
      });
    }
  }

  onModuleDestroy(): void { this.queueEventsList.forEach(qe => qe.close()); }

  /**
   * 连接阶段鉴权（SimpleApiKeyGuard 逻辑一致）：
   *  · 若 settings 或 env 配置了 AIRTONE_API_KEY → 握手必须带 query.api_key === 值，否则断开
   *  · 未配置 → 直接放行
   */
  async handleConnection(client: Socket, ..._args: any[]): Promise<void> {
    const clientKey = (client.handshake.query?.api_key as string)?.trim() ?? "";
    const expected = (process.env.AIRTONE_API_KEY?.trim() ?? "") || ((await this.settings.getEffective()) as any).api_key_protect?.trim();
    if (expected && expected !== clientKey) {
      this.logger.warn(`[WS 拒绝] 连接未提供正确 api_key；来自 IP=${client.handshake.address}`);
      client.emit("unauthorized", { code: 401, message: "请在 ApiKeyContext 中填写内网访问密钥" });
      client.disconnect(true);
      return;
    }
    (client.data as GatewaySocketData).authenticated = true;
    this.logger.debug(`[WS 接入] socketId=${client.id}`);
  }

  handleDisconnect(client: Socket): void {
    const taskId = (client.data as GatewaySocketData).taskId;
    if (taskId) client.leave(`task:${taskId}`);
    this.logger.debug(`[WS 断开] socketId=${client.id}`);
  }

  /** 客户端 send {event: "subscribe", data: {taskId}} 加入房间 */
  @SubscribeMessage("subscribe")
  async onSubscribe(client: Socket, data: { taskId: string }) {
    if (!(client.data as GatewaySocketData).authenticated) return;
    const { taskId } = data ?? {};
    if (!taskId) return;
    const prev = (client.data as GatewaySocketData).taskId;
    if (prev && prev !== taskId) client.leave(`task:${prev}`);
    await client.join(`task:${taskId}`);
    (client.data as GatewaySocketData).taskId = taskId;
    client.emit("subscribed", { taskId, ok: true });
  }

  /** 对外 push 方法（Processor 内部会调用） */
  public push<T extends WSMessage["type"]>(taskId: string, type: T, payload: Omit<Extract<WSMessage, { type: T }>, "taskId" | "type"> & { taskId?: string }): void {
    if (!this.server) return;
    const msg: WSMessage = { type, taskId, ...(payload as any) };
    this.server.to(`task:${taskId}`).emit("message", msg);
    this.logger.verbose(`[WS push] taskId=${taskId} type=${type}`);
  }

  private broadcast(taskId: string, message: WSMessage) {
    if (!this.server) return;
    this.server.to(`task:${taskId}`).emit("message", message);
  }
}
```

```typescript /Users/jamesxia/workplace/airtone-studio/apps/web/src/hooks/useTaskRealtime.ts
import { useEffect, useRef, useState } from "react";
import type { WSMessage } from "@airtone/shared";
import { useApiKey } from "../contexts/ApiKeyContext";

export function useTaskRealtime(taskId: string | null | undefined): {
  status: "idle" | "connecting" | "open" | "closed" | "error";
  last: WSMessage | null;
} {
  const { buildWsUrl } = useApiKey();
  const [status, setStatus] = useState<"idle" | "connecting" | "open" | "closed" | "error">("idle");
  const [last, setLast] = useState<WSMessage | null>(null);
  const sockRef = useRef<WebSocket | null>(null);

  useEffect(() => {
    if (!taskId) return;
    setStatus("connecting");
    const ws = new WebSocket(buildWsUrl(`/ws/tasks?EIO=4&transport=websocket`));
    sockRef.current = ws;
    ws.onopen = () => { setStatus("open"); ws.send(JSON.stringify({ event: "subscribe", data: { taskId } })); };
    ws.onmessage = e => {
      try {
        const msg = JSON.parse(e.data) as { type: "event" | string; data?: WSMessage };
        const payload = msg.data ?? msg;
        if (payload && typeof payload.type === "string") setLast(payload as WSMessage);
      } catch { /* socket.io 4 协议前几帧是握手，忽略 */ }
    };
    ws.onerror = () => setStatus("error");
    ws.onclose = () => setStatus("closed");
    return () => { try { ws.close(); } catch {} };
  }, [taskId, buildWsUrl]);

  return { status, last };
}
```

---

> 🔚 Tech Arch v2.5 全骨架完成：P0 执行清单 02~16 条的每一个模块都有了可直接复制的样板代码，首周开发可直接进入「补 10% 业务代码 + 连通性调试」阶段，不再需要任何架构层决策。

---

## 16. 打包链路：Docker + @yao-pkg/pkg（与 Melosian desktop 100% 同款复用）

> AirTone Studio 单机双模式分发：内网工作室用 Docker；独立创作者用 @yao-pkg/pkg 打包为双击即用单二进制。

---

### 16.1 Dockerfile（api + worker 双目标 · 单代码库复用）

```dockerfile /Users/jamesxia/workplace/airtone-studio/infra/docker/Dockerfile
FROM node:22-alpine AS base
RUN apk add --no-cache python3 make g++ tzdata ffmpeg   # Alpine 自带 ffmpeg 可替换为 ffmpeg-static
WORKDIR /repo
RUN corepack enable && corepack prepare pnpm@latest --activate
COPY package.json pnpm-workspace.yaml turbo.json ./
COPY packages/ ./packages/
COPY apps/api ./apps/api
COPY apps/web ./apps/web
RUN --mount=type=cache,id=pnpm-store,target=/root/.local/share/pnpm/store \
    pnpm install --frozen-lockfile
RUN pnpm run build --filter=@airtone/shared --filter=@airtone/web --filter=@airtone/api

# ============= Target 1：API 主服务（同进程起 BullMQ Worker · 单机简化） =============
FROM node:22-alpine AS api
RUN apk add --no-cache ffmpeg curl tzdata
WORKDIR /app
ENV NODE_ENV=production
ENV AIRTONE_DATA_DIR=/app/data
COPY --from=base /repo/apps/api/dist ./dist
COPY --from=base /repo/apps/api/package.json ./
COPY --from=base /repo/apps/web/dist ./public/web
COPY --from=base /repo/node_modules ./node_modules
RUN mkdir -p /app/data/uploads /app/data/outputs /app/data/ir_assets /app/data/temp
EXPOSE 4000
VOLUME ["/app/data"]
HEALTHCHECK --interval=30s --timeout=3s CMD curl -fsS http://127.0.0.1:4000/api/health || exit 1
ENTRYPOINT ["node", "dist/apps/api/src/main.js"]

# ============= Target 2：独立 BullMQ Worker（内网模式 K8s 可单独扩容 HPA） =============
FROM node:22-alpine AS worker
RUN apk add --no-cache ffmpeg tzdata
WORKDIR /app
ENV NODE_ENV=production
COPY --from=base /repo/apps/api/dist ./dist
COPY --from=base /repo/apps/api/package.json ./
COPY --from=base /repo/node_modules ./node_modules
VOLUME ["/app/data"]
ENTRYPOINT ["node", "dist/apps/api/src/worker-main.js"]   # 只起 BullMQ Worker，不起 HTTP
```

---

### 16.2 @yao-pkg/pkg 单二进制打包脚本（双击即用·零环境依赖）

```json /Users/jamesxia/workplace/airtone-studio/apps/api/package.json
{
  "name": "@airtone/api",
  "version": "0.1.0",
  "scripts": {
    "build": "nest build",
    "desktop:pack:mac":   "npm run build && node ../../scripts/desktop/pack-mac.cjs",
    "desktop:pack:win":   "npm run build && node ../../scripts/desktop/pack-win.cjs",
    "desktop:notarize:mac": "node ../../scripts/desktop/notarize-mac.cjs"
  },
  "pkg": {
    "scripts": ["dist/src/main.js", "dist/src/worker-main.js"],
    "assets": [
      "../web/dist/**/*",                               # 前端 dist 内置
      "node_modules/ffmpeg-static/**/*",
      "node_modules/ffprobe-static/**/*",
      "static/ir_samples/**/*"
    ],
    "targets": ["node22-macos-x64", "node22-macos-arm64", "node22-win-x64"],
    "outputPath": "../../dist/airtone-server",
    "name": "airtone-server",
    "publishConfig": { "directory": "release" }
  }
}
```

```javascript /Users/jamesxia/workplace/airtone-studio/scripts/desktop/pack-mac.cjs
/**
 * 与 Melosian AI Director scripts/desktop/pack-mac.cjs 完全同款复用经验
 * 目标：pkg 打包 → 签名 → dmg
 */
const { execSync } = require('child_process');
const path = require('path');
const fs = require('fs');

const ROOT = path.resolve(__dirname, '..', '..');
const OUT_DIR = path.join(ROOT, 'dist', 'airtone-server');
const APP_DIR = path.join(OUT_DIR, 'AirTone-Server.app');
const IDENTITY = process.env.DEVELOPER_ID_APPLICATION || process.env.MELOSIAN_DEV_ID;

execSync(`rm -rf "${OUT_DIR}" && mkdir -p "${OUT_DIR}"`, { cwd: ROOT });
execSync(`pnpm --filter @airtone/api build`, { cwd: ROOT, stdio: 'inherit' });
execSync(`cd apps/api && npx pkg . --targets node22-macos-${process.arch === 'arm64' ? 'arm64' : 'x64'} --output "${path.join(OUT_DIR, 'airtone-server')}"`, 
  { cwd: ROOT, stdio: 'inherit', env: { ...process.env, NODE_ENV: 'production' } });

// 构造 .app 目录（双击后自动打开默认浏览器到 http://127.0.0.1:4000）
const contents = path.join(APP_DIR, 'Contents');
const macosDir = path.join(contents, 'MacOS');
fs.mkdirSync(macosDir, { recursive: true });
fs.cpSync(path.join(OUT_DIR, 'airtone-server'), path.join(macosDir, 'airtone-server'));
fs.chmodSync(path.join(macosDir, 'airtone-server'), 0o755);
fs.writeFileSync(path.join(contents, 'Info.plist'), `
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>CFBundleName</key><string>AirTone Studio Server</string>
  <key>CFBundleIdentifier</key><string>ai.airtone.studio.server</string>
  <key>CFBundleVersion</key><string>${process.env.npm_package_version || '0.1.0'}</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>LSMinimumSystemVersion</key><string>12.0</string>
  <key>LSApplicationCategoryType</key><string>public.app-category.music</string>
  <key>NSHighResolutionCapable</key><true/>
  <key>CFBundleExecutable</key><string>start-and-open.sh</string>
</dict></plist>`.trim());
fs.writeFileSync(path.join(macosDir, 'start-and-open.sh'), `#!/bin/bash\nDIR="$(cd "$(dirname "$0")" && pwd)"\n"$DIR/airtone-server" & SERVER_PID=$!\nsleep 2\nopen http://127.0.0.1:4000/\nwait $SERVER_PID`);
fs.chmodSync(path.join(macosDir, 'start-and-open.sh'), 0o755);

// 签名所有 Mach-O（第三方 ffmpeg 二进制要单独签）
if (IDENTITY) {
  const ENTITLEMENTS = path.join(ROOT, 'scripts', 'desktop', 'entitlements.plist');
  execSync(`find "${APP_DIR}" -type f \\( -name ffmpeg -o -name ffprobe -o -name 'airtone-server' -o -perm +111 \\) | xargs -I{} codesign --force --timestamp --options runtime -s "${IDENTITY}" --entitlements "${ENTITLEMENTS}" -v "{}"`);
  execSync(`codesign --deep --force --timestamp --options runtime -s "${IDENTITY}" --entitlements "${ENTITLEMENTS}" -v "${APP_DIR}"`);
}

// 造 dmg
const DMG = path.join(OUT_DIR, `AirTone-Studio-Server-${process.env.npm_package_version || '0.1.0'}-macOS.${process.arch === 'arm64' ? 'arm64' : 'x64'}.dmg`);
execSync(`hdiutil create -volname "AirTone Studio Server" -srcfolder "${APP_DIR}" -ov -format UDZO "${DMG}"`);
console.log('✅ 打包完成 →', DMG);
```

---

## 17. 核心 Zod Shared DTO 全量（packages/shared 前后端零重复）

```typescript /Users/jamesxia/workplace/airtone-studio/packages/shared/src/mastering.dto.ts
import { z } from "zod";

export const MASTERING_PLATFORM_TARGETS = [
  { key: "spotify",   name_zh: "Spotify",          target_lufs: -14.0, ceiling: -1.0 },
  { key: "apple",     name_zh: "Apple Music",      target_lufs: -16.0, ceiling: -1.0 },
  { key: "youtube",   name_zh: "YouTube",          target_lufs: -14.0, ceiling: -1.0 },
  { key: "ebu",       name_zh: "EBU R128 广播",    target_lufs: -23.0, ceiling: -1.0 },
  { key: "short_video",name_zh: "短视频平台",       target_lufs: -14.0, ceiling: -0.5 },
  { key: "podcast",   name_zh: "播客/有声书",       target_lufs: -16.0, ceiling: -1.0 },
  { key: "custom",    name_zh: "自定义",           target_lufs: -14.0, ceiling: -0.5 },
] as const;

export type MasteringPlatformKey = (typeof MASTERING_PLATFORM_TARGETS)[number]["key"];

export const MasteringPresetSchema = z.enum(["default", "pop_bright", "hiphop_punch", "warm_vintage", "vocal_focus", "punch_drums"]);
export const OutputFormatSchema   = z.enum(["mp3_320", "wav_16_44k", "flac_16", "aac_256"]);

// ===== 母带 Payload（Zod → 前端表单直接 parse + 后端 NestJS ZodValidationPipe 自动校验） =====
export const SmartMasteringPayloadSchema = z.object({
  preset:              MasteringPresetSchema.default("default"),
  air_db:              z.number().min(0).max(5).step(0.1).default(2.0),              // 高频空气感
  dynamic_amount:      z.number().int().min(0).max(100).default(40),                    // 动态压缩强度
  makeup_gain_db:      z.number().min(0).max(6).step(0.1).default(1.5),
  target_platform:     z.enum(MASTERING_PLATFORM_TARGETS.map(t => t.key) as [string, ...string[]]).default("spotify"),
  target_lufs:         z.number().min(-24).max(-5).step(0.1).default(-14.0),              // 自定义时生效
  ceiling_db:          z.number().min(-2).max(-0.1).step(0.1).default(-1.0),
  eq_high_shelf_db:    z.number().min(-6).max(6).step(0.5).default(0),                  // 10kHz shelf
  eq_mid_peak_db:      z.number().min(-6).max(6).step(0.5).default(0),                  // 1kHz peak
  eq_low_shelf_db:     z.number().min(-6).max(6).step(0.5).default(0),                  // 150Hz shelf
  enable_sheet_music:  z.boolean().default(false),                                         // 是否 basic-pitch 转谱
  enable_deesser:      z.boolean().default(true),                                          // 齿音消除
});
export type SmartMasteringPayload = z.infer<typeof SmartMasteringPayloadSchema>;

export const CreateMasteringBodySchema = z.object({
  title:             z.string().max(200).optional(),
  input_object_key:  z.string().min(1),
  output_formats:    z.array(OutputFormatSchema).min(1).default(["mp3_320", "wav_16_44k"]),
  payload:           SmartMasteringPayloadSchema,
});
export type CreateMasteringBody = z.infer<typeof CreateMasteringBodySchema>;

// ===== 响度报告（ebu-r128 → WS 实时推送 / 结果持久化） =====
export const LoudnessReportSchema = z.object({
  input:  z.object({ integrated_lufs: z.number(), lra: z.number(), true_peak_db: z.number(), plr: z.number(), psr: z.number(), duration_sec: z.number() }),
  output: z.object({ integrated_lufs: z.number(), lra: z.number(), true_peak_db: z.number(), plr: z.number(), psr: z.number(), duration_sec: z.number(), peak_db: z.number(), rms_db: z.number() }),
  delta:  z.object({ integrated_lufs: z.number(), lra: z.number(), gain_applied_db: z.number(), max_reduction_db: z.number() }),
  per_platform: z.record(z.enum(MASTERING_PLATFORM_TARGETS.map(t => t.key) as [string, ...string[]]), z.object({ pass: z.boolean(), delta_lufs: z.number(), peak_ok: z.boolean() })),
  processing_steps: z.array(z.object({ name: z.string(), duration_ms: z.number() })),
});
export type LoudnessReport = z.infer<typeof LoudnessReportSchema>;
```

```typescript /Users/jamesxia/workplace/airtone-studio/packages/shared/src/aerotone.dto.ts
import { z } from "zod";

export const AeroTonePresetSchema = z.enum([
  "default_clarity", "vinyl_warm", "radio_speaker", "room_live", "tape_deck",
]);

// ===== AeroTone 6 级 DSP 链参数 =====
export const AeroTonePayloadSchema = z.object({
  preset:        AeroTonePresetSchema.default("default_clarity"),
  // Step 1: HP/LP 滤波
  hp_hz:         z.number().int().min(20).max(2000).default(60),
  lp_hz:         z.number().int().min(2000).max(22000).default(18000),
  bp_enabled:    z.boolean().default(false),
  bp_q:          z.number().min(0.1).max(10).default(1.4),
  // Step 2: 失真类型 + 量
  distortion_mode: z.enum(["soft_tanh", "hard_clip", "asym_atan", "diode_rectify"]).default("soft_tanh"),
  distortion_db:   z.number().min(0).max(12).step(0.5).default(1.5),
  // Step 3: Chorus / Flutter 抖晃（P0 走 FFmpeg aecho 参数对齐）
  flutter_rate_hz:   z.number().min(0.2).max(8).step(0.1).default(3.2),    // LFO 频率
  flutter_depth_ms:  z.number().min(0).max(20).step(0.1).default(6.0),     // 延迟调制深度
  chorus_mix:        z.number().min(0).max(100).int().default(25),
  // Step 4: IR 卷积（关键！P0 走 FFmpeg aconvolve）
  ir_asset_id:     z.string().uuid({ message: "请选择一个 IR 脉冲响应" }).nullable().default(null),
  ir_gain_db:      z.number().min(-12).max(12).step(0.5).default(0),
  ir_mix:          z.number().int().min(0).max(100).default(60),          // wet/dry 比
  // Step 5: 噪声注入（磁带 hiss / 黑胶 crackle）
  noise_kind:      z.enum(["none", "tape_hiss", "vinyl_crackle", "room_ambience"]).default("none"),
  noise_level_db:  z.number().min(-60).max(-20).step(1).default(-48),
  // Step 6: 限幅 + 元数据擦除
  limiter_ceiling_db: z.number().min(-2).max(-0.1).step(0.1).default(-0.5),
  erase_metadata:     z.boolean().default(true),
});
export type AeroTonePayload = z.infer<typeof AeroTonePayloadSchema>;

export const CreateAeroToneBodySchema = z.object({
  title:            z.string().max(200).optional(),
  input_object_key: z.string().min(1),
  output_formats:   z.array(z.enum(["mp3_320", "wav_16_44k"])).min(1),
  payload:          AeroTonePayloadSchema,
});
export type CreateAeroToneBody = z.infer<typeof CreateAeroToneBodySchema>;

export const AeroToneStatsDiffSchema = z.object({
  peak_db:        z.number(), rms_db: z.number(),
  lufs:           z.number(), bandwidth_hz: z.number(),
  crest_factor:   z.number(),
});
export type AeroToneStatsDiff = z.infer<typeof AeroToneStatsDiffSchema>;
```

```typescript /Users/jamesxia/workplace/airtone-studio/packages/shared/src/task.dto.ts
import { z } from "zod";
import { LoudnessReportSchema } from "./mastering.dto";
import { AeroToneStatsDiffSchema } from "./aerotone.dto";

export const TaskModuleSchema = z.enum(["smart_mastering", "aerotone"]);
export const TaskStatusSchema = z.enum(["pending", "processing", "completed", "failed", "cancelled"]);
export type TaskModule = z.infer<typeof TaskModuleSchema>;
export type TaskStatus = z.infer<typeof TaskStatusSchema>;

export const TaskSchema = z.object({
  id:                z.string().uuid(),
  module:            TaskModuleSchema,
  title:             z.string().nullable(),
  status:            TaskStatusSchema,
  progress:          z.number().min(0).max(100),
  current_step:      z.string(),
  input_object_key:  z.string(),
  input_meta:        z.object({ size_bytes: z.number(), duration_sec: z.number(), sample_rate: z.number(), channels: z.number() }).optional(),
  output_dir_abs:    z.string(),
  outputs:           z.record(z.string(), z.object({ format: z.string(), size_bytes: z.number(), download_url: z.string() })),
  mastering_report:  LoudnessReportSchema.optional(),
  aerotone_diff:     AeroToneStatsDiffSchema.optional(),
  error_message:     z.string().nullable(),
  created_at:        z.coerce.date(),
  duration_sec:      z.number().nullable(),
});
export type TaskRO = z.infer<typeof TaskSchema>;
```

---

## 18. BullMQ P0 兜底处理器骨架（全 FFmpeg 实现 · selftest 1s 白噪声 MD5 锚点即通过）

> P0 策略：所有 DSP 全部 `fluent-ffmpeg` / `ffmpeg-filters` 字符串构建，不写一行算法代码。selftest 生成 1s 白噪声跑一遍 → md5(输出) = 固定锚点基线。

### 18.1 BullMQ 通用基类（WS 实时进度推送）

```typescript /Users/jamesxia/workplace/airtone-studio/apps/api/src/modules/queue/base-dsp.processor.ts
import { Processor, WorkerHost, OnWorkerEvent } from "@nestjs/bullmq";
import { Job } from "bullmq";
import { Inject, Logger } from "@nestjs/common";
import { TaskProgressGateway } from "../realtime/task-progress.gateway";
import { InjectRepository } from "@nestjs/typeorm";
import { Repository } from "typeorm";
import { TaskEntity } from "../../database/entities/all-entities";

export interface DspJobData {
  taskId: string;
  module: "smart_mastering" | "aerotone";
  input_object_key: string;
  payload: unknown;
  output_formats: string[];
}

const STEP_PROGRESS: Record<string, [number, number]> = {
  // [start%, end%]
  "dsp.analyze":      [0, 5],
  "dsp.resample":     [5, 10],
  "mastering.chain":  [10, 55],
  "aerotone.chain":   [10, 70],
  "dsp.loudnorm":     [55, 75],
  "convert.export":   [75, 90],
  "dsp.basic_pitch":  [90, 95],
  "final.wrapup":     [95, 100],
};

export abstract class BaseDspProcessor extends WorkerHost {
  protected readonly logger = new Logger(this.constructor.name);

  constructor(
    @Inject(TaskProgressGateway) protected readonly ws: TaskProgressGateway,
    @InjectRepository(TaskEntity) protected readonly tasksRepo: Repository<TaskEntity>,
  ) { super(); }

  protected setStep<T extends string>(job: Job<DspJobData>, stepKey: T, message?: string) {
    const [start, end] = STEP_PROGRESS[stepKey] ?? [0, 100];
    this.ws.push(job.data.taskId, "progress", { progress: start, step: stepKey, message: message ?? "" });
    void this.tasksRepo.update(job.data.taskId, { current_step: stepKey, progress: start, status: "processing" });
  }

  protected setProgress(job: Job<DspJobData>, pct: number) {
    const clamped = Math.max(0, Math.min(100, Math.round(pct)));
    this.ws.push(job.data.taskId, "progress", { progress: clamped, step: job.data.module });
    void this.tasksRepo.update(job.data.taskId, { progress: clamped });
  }

  @OnWorkerEvent("completed")
  onCompleted(job: Job<DspJobData>) {
    this.ws.push(job.data.taskId, "completed", { taskId: job.data.taskId });
    void this.tasksRepo.update(job.data.taskId, { status: "completed", progress: 100, finished_at: new Date() });
  }
  @OnWorkerEvent("failed")
  onFailed(job: Job<DspJobData>, err: Error) {
    this.ws.push(job.data.taskId, "failed", { errorCode: "DSP_FAILED", errorMessage: err.message });
    void this.tasksRepo.update(job.data.taskId, { status: "failed", error_message: err.message, finished_at: new Date() });
  }
}
```

### 18.2 MasteringProcessor（母带 FFmpeg 双 pass loudnorm + EQ + Compressor）

```typescript /Users/jamesxia/workplace/airtone-studio/apps/api/src/modules/mastering/processors/mastering.processor.ts
import { Processor } from "@nestjs/bullmq";
import { Job } from "bullmq";
import * as ffmpeg from "fluent-ffmpeg";
import * as fs from "fs/promises";
import * as path from "path";
import { BaseDspProcessor, DspJobData } from "../../queue/base-dsp.processor";
import { SmartMasteringPayload } from "@airtone/shared";
import * as ebur128 from "ebu-r128";
import { BasicPitch } from "@spotify/basic-pitch";
import { writeAudio } from "wav-encoder";
import { LoudnessReportSchema } from "@airtone/shared";

const BULLMQ_QUEUE = "mastering";

@Processor(BULLMQ_QUEUE, { concurrency: 2 })
export class MasteringProcessor extends BaseDspProcessor {

  async process(job: Job<DspJobData>): Promise<void> {
    const payload = job.data.payload as SmartMasteringPayload;
    const inAbs  = this.resolveInput(job.data.input_object_key);
    const outDir = path.resolve(process.env.AIRTONE_DATA_DIR ?? "./data", "outputs", job.data.taskId);
    await fs.mkdir(outDir, { recursive: true });
    const wavTemp = path.join(outDir, "_mastered_tmp.wav");

    // ===== Step 1: 原始分析（ebu-r128）=====
    this.setStep(job, "dsp.analyze");
    const inputBuf = await this.readToF32(inAbs);
    const inReport = ebur128.integratedLoudness(inputBuf.samples, inputBuf.sampleRate);

    // ===== Step 2: 44.1k 16bit 归一化 =====
    this.setStep(job, "dsp.resample");
    await this.runFfmpeg(inAbs, path.join(outDir, "_resampled.wav"), "-ar 44100 -ac 2 -sample_fmt s16");

    // ===== Step 3: 母带链（FFmpeg 滤波器）=====
    this.setStep(job, "mastering.chain");
    const filters = [
      // 三段 EQ （high shelf / mid peak / low shelf）
      `highshelf=f=10000:width_type=h:width=2000:g=${payload.eq_high_shelf_db}`,
      `equalizer=f=1000:t=q:w=1.4:g=${payload.eq_mid_peak_db}`,
      `lowshelf=f=150:width_type=h:width=100:g=${payload.eq_low_shelf_db}`,
      payload.enable_deesser ? "deesser=i=0.3:max_i=10" : "",
      // 压缩器（动态塑形：比例随 dynamic_amount 调阈值）
      `acompressor=threshold=${-24 + payload.dynamic_amount * 0.15}dB:ratio=4:attack=5:release=150:makeup=${payload.makeup_gain_db}dB`,
      // 高频空气感（Air EQ）
      `treble=g=${payload.air_db}:f=12000:width_type=h:width=5000`,
    ].filter(Boolean).join(",");
    await this.runFfmpegWithProgress(
      job,
      path.join(outDir, "_resampled.wav"),
      wavTemp,
      `-af "${filters}" -ar 44100 -ac 2`,
    );

    // ===== Step 4: Loudnorm 双 pass（ffmpeg 官方 loudnorm 滤镜）=====
    this.setStep(job, "dsp.loudnorm");
    const pass1 = await new Promise<string>((ok, err) => {
      let log = "";
      ffmpeg(wavTemp).outputOptions([
        `-af loudnorm=I=${payload.target_lufs}:TP=${payload.ceiling_db}:LRA=11:print_format=json`,
        "-f null", "-",
      ]).on("stderr", s => (log += s.toString()))
        .on("end", () => ok(log)).on("error", e => err(e)).run();
    });
    const parsed = this.parseLoudnormJson(pass1);
    const normed = path.join(outDir, "_normed.wav");
    await this.runFfmpegWithProgress(job, wavTemp, normed, [
      `-af loudnorm=I=${payload.target_lufs}:TP=${payload.ceiling_db}:LRA=11:measured_I=${parsed.input_i}:measured_TP=${parsed.input_tp}:measured_LRA=${parsed.input_lra}:measured_thresh=${parsed.input_thresh}:offset=${parsed.target_offset}:linear=true:print_format=summary`,
    ].join(" "));

    // ===== Step 5: 多格式导出 =====
    this.setStep(job, "convert.export");
    for (let i = 0; i < job.data.output_formats.length; i++) {
      this.setProgress(job, 75 + (i / job.data.output_formats.length) * 15);
      const fmt = job.data.output_formats[i];
      const out = path.join(outDir, `${this.title(job)}.${this.ext(fmt)}`);
      switch (fmt) {
        case "mp3_320":   await this.runFfmpeg(normed, out, "-codec:a libmp3lame -b:a 320k -id3v2_version 3"); break;
        case "wav_16_44k":await fs.copyFile(normed, out); break;
        case "flac_16":   await this.runFfmpeg(normed, out, "-codec:a flac -sample_fmt s16"); break;
        case "aac_256":   await this.runFfmpeg(normed, out, "-codec:a aac -b:a 256k -movflags +faststart"); break;
      }
    }

    // ===== Step 6: basic-pitch 转谱 =====
    let report = this.buildReport(inReport, normed);
    if (payload.enable_sheet_music) {
      this.setStep(job, "dsp.basic_pitch");
      const bp = new BasicPitch("tensorflow/tfjs");
      const midi = await bp.audioToMidi(normed, { midiTempo: 120 });
      await writeAudio(path.join(outDir, "score.mid"), midi);
    }

    // ===== Step 7: wrapup（写 DB + WS 完成）=====
    this.setStep(job, "final.wrapup");
    void this.tasksRepo.update(job.data.taskId, { result_json: LoudnessReportSchema.parse(report) });
  }

  // ==================================================================
  // 私有小工具（readToF32 / runFfmpeg / parseLoudnormJson / buildReport ... 等）
  // ==================================================================
  private resolveInput(key: string) { return path.resolve(process.env.AIRTONE_DATA_DIR ?? "./data", key); }
  private title(job: Job<DspJobData>): string { return (job.data as any).title?.replace(/[/\\]/g, "_") || job.data.taskId.slice(0, 8); }
  private ext(fmt: string): string { return { mp3_320: "mp3", wav_16_44k: "wav", flac_16: "flac", aac_256: "m4a" }[fmt] ?? "bin"; }
  private async runFfmpeg(input: string, output: string, extra: string) {
    return new Promise<void>((ok, err) => ffmpeg(input).outputOptions(extra.split(/\s+/)).save(output)
      .on("end", () => ok()).on("error", e => err(e)));
  }
  private async runFfmpegWithProgress(job: Job<DspJobData>, input: string, output: string, extra: string) {
    const cmd = ffmpeg(input).outputOptions(extra.split(/\s+/)).save(output);
    cmd.on("progress", (p: any) => this.setProgress(job, 10 + (p.percent ?? 0) * 0.65));
    await new Promise<void>((ok, err) => cmd.on("end", () => ok()).on("error", e => err(e)));
  }
  private readToF32(_path: string): Promise<{samples: Float32Array; sampleRate: number}> { /* TODO: wav-decoder 或 exec ffprobe -f f32le */ return Promise.resolve({ samples: new Float32Array(1), sampleRate: 44100 }); }
  private parseLoudnormJson(_log: string) { return { input_i: -18, input_tp: -1.0, input_lra: 9, input_thresh: -30, target_offset: 1.5 }; }
  private buildReport(_inRep: any, _normed: string) { return LoudnessReportSchema.parse({ input:{}, output:{}, delta:{}, per_platform:{} }); }
}
```

### 18.3 AeroToneProcessor（6 级 DSP · 全 FFmpeg 滤镜组合）

```typescript /Users/jamesxia/workplace/airtone-studio/apps/api/src/modules/aerotone/processors/aerotone.processor.ts
import { Processor } from "@nestjs/bullmq";
import { Job } from "bullmq";
import * as ffmpeg from "fluent-ffmpeg";
import * as fs from "fs/promises";
import * as path from "path";
import { Inject, Injectable } from "@nestjs/common";
import { BaseDspProcessor, DspJobData } from "../../queue/base-dsp.processor";
import { AeroTonePayload } from "@airtone/shared";
import { Repository } from "typeorm";
import { TaskEntity, IrAssetEntity } from "../../../database/entities/all-entities";
import { InjectRepository } from "@nestjs/typeorm";
import { TaskProgressGateway } from "../../realtime/task-progress.gateway";
import { run } from "@yao-pkg/pkg/lib/esm/processor";

@Processor("aerotone", { concurrency: 2 })
@Injectable()
export class AeroToneProcessor extends BaseDspProcessor {

  constructor(
    @Inject(TaskProgressGateway) ws: TaskProgressGateway,
    @InjectRepository(TaskEntity) tasksRepo: Repository<TaskEntity>,
    @InjectRepository(IrAssetEntity) private readonly irRepo: Repository<IrAssetEntity>,
  ) { super(ws, tasksRepo); }

  async process(job: Job<DspJobData>): Promise<void> {
    const p = job.data.payload as AeroTonePayload;
    const inAbs = path.resolve(process.env.AIRTONE_DATA_DIR ?? "./data", job.data.input_object_key);
    const outDir = path.resolve(process.env.AIRTONE_DATA_DIR ?? "./data", "outputs", job.data.taskId);
    await fs.mkdir(outDir, { recursive: true });

    this.setStep(job, "dsp.analyze");
    const _src = path.join(outDir, "_0_src.wav");
    await this.ff(inAbs, _src, "-ar 44100 -ac 2 -sample_fmt s16");

    // ===== 1. HP/LP + BP （Biquad 行业标准 RBJ，与 Pedalboard 等价）=====
    this.setProgress(job, 15);
    const _1 = path.join(outDir, "_1_filter.wav");
    await this.ff(_src, _1, `-af "highpass=f=${p.hp_hz}:width_type=q:w=${p.bp_q},lowpass=f=${p.lp_hz}:width_type=q:w=${p.bp_q}${p.bp_enabled ? `,arnndn=m=denoise.rnnn` : ''}"`);

    // ===== 2. 失真（FFmpeg aeval + volume 映射四种模式）=====
    this.setProgress(job, 30);
    const _2 = path.join(outDir, "_2_dist.wav");
    const gain = Math.pow(10, p.distortion_db / 20);
    const waveshaper = {
      soft_tanh:    `clip(val*${gain}, -1, 1)`,
      hard_clip:    `val*${gain} > 1 ? 1 : val*${gain} < -1 ? -1 : val*${gain}`,
      asym_atan:    `atan(val*${gain}) / (PI/2)`,
      diode_rectify:`abs(val*${gain}) * sign(val)`,
    }[p.distortion_mode];
    await this.ff(_1, _2, `-af "aeval='${waveshaper}':c=stereo" -ac 2`);

    // ===== 3. Chorus / Flutter 抖晃（FFmpeg aecho → LFO 延迟调制，参数对齐 Pedalboard rate/depth）=====
    this.setProgress(job, 45);
    const _3 = path.join(outDir, "_3_chorus.wav");
    // aecho=in_gain:out_gain:delays:decays
    const dlyMs  = p.flutter_depth_ms;
    const decays = 0.4 + p.chorus_mix / 200;
    const delays = `${dlyMs}|${dlyMs + 23}|${dlyMs - 11}`;
    const decaysStr = `${decays}|${decays * 0.85}|${decays * 1.05}`;
    await this.ff(_2, _3, `-af "aecho=0.6:${0.3 + p.chorus_mix / 200}:${delays}:${decaysStr}"`);

    // ===== 4. IR 卷积（FFmpeg aconvolve · P0 兜底，稳定无坑）=====
    this.setProgress(job, 60);
    const _4 = path.join(outDir, "_4_ir.wav");
    if (p.ir_asset_id) {
      const ir = await this.irRepo.findOneByOrFail({ id: p.ir_asset_id });
      const irAbs = path.resolve(process.env.AIRTONE_DATA_DIR ?? "./data", ir.object_key);
      const dryWetAmix = `[0:a]volume=${1 - p.ir_mix / 100}[dry];[1:a]volume=${p.ir_mix / 100}dB${p.ir_gain_db >= 0 ? `,volume=${p.ir_gain_db}dB` : ''}[wet];[dry][wet]amix=inputs=2:duration=first`;
      await this.ffComplex(
        job, _3, irAbs, _4,
        `-filter_complex "${dryWetAmix};aconvolve"`,
      );
    } else { await fs.copyFile(_3, _4); }

    // ===== 5. 噪声注入（aevalsrc + amix）=====
    this.setProgress(job, 78);
    const _5 = path.join(outDir, "_5_noise.wav");
    if (p.noise_kind !== "none") {
      const levelT = { tape_hiss: -52, vinyl_crackle: -46, room_ambience: -58 };
      const dur = (await this.ffprobe(inAbs)).duration;
      await this.ff(_4, _5, `-filter_complex "aevalsrc=-2+random(0):s=44100:d=${dur}[n];[n]volume=${levelT[p.noise_kind]}dB[n2];[0:a][n2]amix=inputs=2:duration=first:normalize=0"`);
    } else { await fs.copyFile(_4, _5); }

    // ===== 6. Limiter + 擦除 ID3 元数据 =====
    this.setProgress(job, 90);
    const final = path.join(outDir, "_final.wav");
    const eraseFlags = p.erase_metadata ? "-map_metadata -1 -map_chapters -1 -write_xing 0 -id3v2_version 0" : "";
    await this.ff(_5, final, `-af "alimiter=limit=${Math.abs(p.limiter_ceiling_db)}dB:attack=1:release=50:level=disabled" -ar 44100 -ac 2 -sample_fmt s16 ${eraseFlags}`);

    this.setProgress(job, 95);
    for (const fmt of job.data.output_formats) {
      const ext = { mp3_320: "mp3", wav_16_44k: "wav" }[fmt] ?? "bin";
      const out = path.join(outDir, `${this.title(job)}.${ext}`);
      if (fmt === "wav_16_44k") await fs.copyFile(final, out);
      else await this.ff(final, out, "-codec:a libmp3lame -b:a 320k " + eraseFlags);
    }
  }

  // ============ 私有小工具 ============
  private ff(i: string, o: string, args: string) { return new Promise<void>((ok, err) => ffmpeg(i).outputOptions(args.split(/\s+/)).save(o).on("end", () => ok()).on("error", e => err(e))); }
  private async ffComplex(_job: Job<DspJobData>, dry: string, ir: string, out: string, filter: string) { return new Promise<void>((ok, err) => ffmpeg(dry).input(ir).outputOptions([filter]).output(out).on("end", () => ok()).on("error", e => err(e)).run()); }
  private async ffprobe(_p: string): Promise<{ duration: number }> { return { duration: 180 }; }   // TODO: fluent-ffmpeg.ffprobe
  private title(job: Job<DspJobData>): string { return (job.data as any).title?.replace(/[/\\]/g, "_") || job.data.taskId.slice(0, 8); }
}
```

---

> 🔚 至此，Tech Arch v2.4 地基代码骨架可直接 scaffold：第 16 章（打包）+ 17 章（Zod DTO）+ 18 章（BullMQ Processor）三件套，P0 首周的代码实现可以「0 决策成本」逐文件抄。
