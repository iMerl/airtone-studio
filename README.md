# AirTone Studio

> **单机 / 内网版音频处理与发行工作站** — 智能母带 & AeroTone 音色增强 & 音乐分轨 & 本地歌词转录 & AI 音乐取证 & 全球 DSP 发行

[简体中文](README.md) · [English](README.en.md) · [日本語](README.ja.md)

![Version](https://img.shields.io/badge/version-0.3.1-amber)
![Architecture](https://img.shields.io/badge/architecture-B%2FS-amber)
![Stack](https://img.shields.io/badge/stack-TypeScript-amber)
![License](https://img.shields.io/badge/license-EULA%20v1.0.0-amber)
![Platform](https://img.shields.io/badge/platform-Desktop%20%7C%20Intranet-amber)

---

## 项目定位

AirTone Studio 面向 AIGC 创作者、MCN 机构与独立音乐人，覆盖 **制作 → 质检 → 发行** 的完整链路：上传、智能母带（Mastering）、AeroTone 物理音色增强、Demucs 音乐分轨、本地歌词转录、AI 音乐取证与提示音净化，以及对接 Melosian Workplace 的全球 DSP 发行工作流。

基于 B/S 架构，既可单机本地运行，也可部署于内网多端协作；桌面端采用单二进制分发，无需额外运行时依赖。

- **版权归属**：Melosian Creation（软件本体）
- **分发方**：IMERL NETWORK LIMITED
- **许可模式**：EULA v1.0.0（单机本地使用，禁止再分发 / SaaS 化）
- **视觉规范**：Sony Industrial · 琥珀金 `#f59e0b`

---

## 下载与在线地址

| 渠道 | 地址 |
|------|------|
| GitHub 仓库 | https://github.com/iMerl/airtone-studio |
| GitHub Releases（安装包） | https://github.com/iMerl/airtone-studio/releases |
| GitHub Pages（站点镜像） | https://imerl.github.io/airtone-studio/ |
| 官方下载页 | https://airtone.melosian.com/download.html |

- 当前版本：**v0.3.1**（macOS Apple Silicon 安装包已发布，Windows 包按需构建）
- 官网 `version.json` 为更新检查的权威清单；GitHub Release 作为镜像分发渠道
- 站点目录 [airtone.melosian.com](airtone.melosian.com) 通过 [.github/workflows/pages.yml](.github/workflows/pages.yml) 自动发布到 GitHub Pages

---

## 技术栈

| 层级 | 技术选型 |
|------|----------|
| **后端框架** | NestJS 11 + Fastify |
| **前端框架** | React 19 + Vite 6 · React Router 7 |
| **样式体系** | Tailwind CSS v4 · Radix UI · Framer Motion · lucide-react |
| **类型共享** | Zod DTO · `@airtone/shared`（tsup 构建） |
| **任务调度** | BullMQ（`redis` 模式）；`memory` 模式（单机/桌面版）用进程内队列直接执行处理器 |
| **持久化** | SQLite（`sql.js` · WASM，零原生 ABI 依赖）· TypeORM migrations |
| **DSP 引擎** | 纯 TS DSP（RBJ biquad / Compressor / Limiter / IR 卷积 / EBU R128 / De-esser）+ FFmpeg |
| **音乐分轨** | Meta HT-Demucs（`onnxruntime-node` · fp32 本地推理，零 Python） |
| **歌词转录** | Xenova Transformers.js + Whisper ONNX INT8（WASM SIMD 本地推理） |
| **音乐取证** | 7 类声学特征分析（高频截止 / 立体声相关性 / 瞬态微时序 / 结构重复度 / 响度动态 / 首尾淡化 / 容器元数据） |
| **发行集成** | Melosian Workplace API（后端代理模式，凭证不出本机） |
| **实时通信** | WebSocket（task-progress 实时推送） |
| **构建编排** | Turborepo · pnpm workspaces |
| **桌面分发** | `@yao-pkg/pkg` 单二进制（macOS / Windows） |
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
│   ├── api/                   # NestJS 后端（:4000 · BullMQ + SQLite + FFmpeg）
│   │   ├── src/
│   │   │   ├── dsp/           # 纯 TS DSP：mastering / aerotone / demucs / forensics / cleanup
│   │   │   ├── database/      # TypeORM data-source + migrations
│   │   │   └── modules/       # mastering / aerotone / stem / lyrics / forensics
│   │   │                      # distribution / app-info / license / queue / realtime ...
│   │   └── .env.example
│   ├── web/                   # React 前端（:4001）
│   │   └── src/
│   │       ├── components/    # AppLayout · EulaModal · UpdateChecker · DropZone ...
│   │       ├── contexts/      # Theme / Settings / ApiKey / License / Distribution
│   │       ├── i18n/          # zh / en / ja 三语字典
│   │       └── pages/         # Dashboard / Mastering / AeroTone / Stem / Lyrics
│   │                          # Forensics / Distribution / Tasks / Settings
│   └── model/                 # Demucs 模型目录（htdemucs.onnx，运行时资源，git 忽略）
├── packages/
│   └── shared/                # Zod DTO · 前后端类型共享
├── airtone.melosian.com/      # 官网静态站点（GitHub Pages 同源发布）
├── scripts/                   # 启动 / 自检 / 桌面打包脚本
├── tools/                     # 激活码签发工具（内部）
├── docs/                      # PRD · 技术架构 · 发行设计文档
└── .github/workflows/         # GitHub Pages 部署工作流
```

---

## 快速开始

### 1. 安装依赖

```bash
pnpm install
```

> 安装完成后会自动执行 `postinstall`，运行 [scripts/patch-deps.cjs](scripts/patch-deps.cjs) 对 `ioredis-mock` / `bullmq` 打内存队列补丁，保证 BullMQ 的 Lua 脚本在 `memory` 模式下可运行。

### 2. 配置环境变量

```bash
cp apps/api/.env.example apps/api/.env
```

关键配置项（详见 [apps/api/.env.example](apps/api/.env.example)）：

| 变量 | 说明 | 默认值 |
|------|------|--------|
| `PORT` | API 服务端口 | `4000` |
| `AIRTONE_DATA_DIR` | 数据根目录（SQLite + 上传 + 输出） | `{WORKSPACE}/workspace/data` |
| `BULLMQ_MODE` | 队列模式：`memory` / `redis` | `memory` |
| `AIRTONE_API_KEY` | 内网 API Key（留空 = 单机免校验） | — |
| `FFMPEG_PATH` / `FFPROBE_PATH` | FFmpeg 可执行路径（留空 = PATH 查找） | — |
| `AIRTONE_UPDATE_GITHUB_REPO` | 使用 GitHub Releases 作为更新源时填 `owner/repo` | — |

#### 下载分轨模型（仅「音乐分轨」需要）

```bash
mkdir -p apps/model
curl -L -o apps/model/htdemucs.onnx \
  https://huggingface.co/StemSplitio/htdemucs-onnx/resolve/main/htdemucs.onnx
```

> `apps/model/` 已被 `.gitignore` 忽略；桌面打包时模型作为资源文件一并携带。

### 3. 启动开发环境

```bash
# 一键全栈（API :4000 + Web :4001，Ctrl-C 一起关闭）
pnpm dev

# 仅后端（launcher 会注入 onnx PATH / builtin models / shared 三个环境）
pnpm dev:api

# 仅前端（Vite 代理 /api → :4000）
pnpm dev:web
```

**访问地址**：

- Web UI：`http://127.0.0.1:4001`
- API：`http://127.0.0.1:4000/api`
- WebSocket 进度：`ws://127.0.0.1:4000/task-progress`
- 状态 / 自检：`pnpm status` · `pnpm selftest-once`

> ⚠️ 禁止使用 `nest start --watch` 或 `turbo run dev --parallel` 启动 API。转录歌词依赖 `AIRTONE_BUILTIN_MODELS_DIR`、onnxruntime DLL `PATH` 与 `NODE_PATH` 三项注入，统一由 [scripts/launch-api-wrapper.cjs](scripts/launch-api-wrapper.cjs) 处理。

### 4. 首次启动用户协议

本软件受 **EULA v1.0.0** 约束：

- 首次打开自动弹出协议全屏弹窗
- 需滚动阅读到底部并手动勾选同意，双条件满足后方可进入
- 确认信息持久化至 localStorage（`airtone.eula.accepted`，版本号绑定）
- 协议版本升级后，已接受用户下次启动会重新弹出

撤销同意：「偏好设置 → 关于 → 撤销协议同意并重启应用」。

---

## 核心模块

### 音频处理 AUDIO PIPELINE

| 模块 | 路由 | 说明 |
|------|------|------|
| **物理音色 AeroTone** | `/aerotone/create` | 6 DSP 链：Pre-amp → RBJ 4-band EQ → Tape Warmth → De-esser → Tube Saturation → IR 卷积 |
| **智能母带 Smart Mastering** | `/mastering/create` | 预设 + 目标平台 → EBU R128 响度对齐 + True Peak 限幅 + Meta 剥离 |
| **音乐分轨 Stem Separation** | `/stem/create` | Demucs 本地推理 → 鼓组 / 贝斯 / 其他 / 人声四条 WAV |
| **转录歌词 Lyrics** | `/lyrics/create` | Whisper 本地离线转写 → LRC / SRT / VTT / JSON / TXT |
| **AI 音乐取证 Forensics** | `/forensics/create` | 7 类声学特征分析 → 疑似度、置信度与证据明细 |
| **提示音净化 Cleanup** | `/forensics/cleanup` | 窄带提示音（beep）自动/手动定位 + 谱修补 |
| **任务列表 Tasks** | `/mastering/tasks` · `/tasks/:id` | 状态、下载、播放预览与报告 |

### 音乐发行 DISTRIBUTION

对接 Melosian Workplace，所有请求经后端代理，凭证与业务数据在本地持久化后建立映射。

| 子模块 | 路由 | 说明 |
|--------|------|------|
| **发行账户** | `/distribution/account` | Workplace 账户关联与连接状态 |
| **额度与充值** | `/distribution/quota` | 发行额度查询、充值跳转与消费流水导出 |
| **发行收益** | `/distribution/revenue` | 收益数据与结算视图 |
| **我的实体** | `/distribution/entities` | 艺人 / 厂牌 / 发行商实体管理与 DSP 关联同步 |
| **发行列表** | `/distribution/releases` | 发行草稿与审核/分发进度 |
| **新建发行** | `/distribution/release/new` | 四步工作流：核心标识 → 元数据与实体 → 素材上传 → 提交与预检 |
| **YouTube 白名单** | `/distribution/youtube-whitelist` | 白名单提交与状态跟踪 |
| **通知中心** | `/distribution/notifications` | 审核、分发与系统通知（未读提醒） |

**发行进度口径**：进度条以 MMD 状态为准（`offline → ready → approval → locked → delivering → distributed → live`），仅在失败态或无上游状态时回退本地轨道。

### 系统 SYSTEM

- **偏好设置**：目录 / DSP 引擎 / 主题 / 通知 / 数据维护 / 关于（EULA 版本管理 + 更新检查）

---

## 核心技术详解

### Mastering — 智能母带

- 链路：EQ 三段 → 压缩器 → De-esser → High-shelf Air → EBU R128 loudnorm → True Peak 限幅 → Metadata Strip
- v0.3.0 修复响度计算，新增 4 个母带预设，支持批量音频上传与任务进度实时刷新
- BullMQ 异步调度，WebSocket 实时推送进度
- 实现：[mastering-chain.ts](apps/api/src/dsp/mastering-chain.ts) · [lufs.ts](apps/api/src/dsp/lufs.ts) · [deesser.ts](apps/api/src/dsp/deesser.ts)

### AeroTone — 物理音色增强

1. Pre-amp 增益 + 软削波
2. RBJ BiQuad 4 段参数均衡
3. Tape Warmth（低频 THD + 15kHz 滚降）
4. De-esser（5kHz+ 分频 + 包络衰减）
5. Tube Saturation（偶次谐波 + 软限幅）
6. IR 卷积（CC0 真实箱体脉冲响应，默认关闭，手动启用）

### Stem Separation — 音乐分轨

- Meta HT-Demucs fp32，纯 TS 推理（零 Python）
- Chunked overlap-add 分块推理，支持长曲
- 输出 4 条 stem WAV + 原始备份
- 实现：[demucs.ts](apps/api/src/dsp/demucs.ts) · [modules/stem](apps/api/src/modules/stem)

### Lyrics — 转录歌词

- 本地离线 ASR（Transformers.js + Whisper ONNX INT8，WASM SIMD）
- 内置 Tiny / Base 开箱即用，其余模型可下载或手动导入
- 输出带时间戳的 LRC / SRT / VTT / JSON / TXT
- 支持 20 种语言（含拉美西语、巴西葡语）与自动检测
- 与分轨联动：优先对 `vocals.wav` 转写

### Forensics & Cleanup — 音乐取证与净化

- 7 类特征：`hf_rolloff` / `stereo_coherence` / `transient_microtiming` / `structure_repetition` / `loudness_dynamics` / `edge_fade` / `container_meta`
- 输出 `suspicion`（疑似度）、置信度与 `human_leaning / inconclusive / ai_leaning` 倾向；只提供证据，不构成创作归属认定
- 支持 `quick` / `full` 两种分析模式
- 净化支持 `auto_narrowband`（自动定位窄带提示音）与 `manual_region`（手动框选频谱修补）

### Distribution — 发行集成

- 后端代理 Workplace API，凭证不回写上游、不暴露给前端
- 实体通过 `canonical_id` 绑定规范实体，DSP 关联持久化在 `notes.dsp`
- ACR 内容识别告警、曲目音频上传、批量演职员继承与流派继承
- 提交前 QC：歌曲数量、门店规则、声明与封面等强制校验

### EULA 用户协议（v1.0.0）

- 双条件交互：滚动到底部 + 勾选同意
- 版本化存储 `{ version, acceptedAt, signature }`，签名校验防篡改
- 常量：[eula.ts](apps/web/src/constants/eula.ts) · Hook：[useEula.tsx](apps/web/src/hooks/useEula.tsx)

### Diagnostics — 诊断自检

固定 `seed=12345` 生成白噪声贯穿 DSP 链，对比 MD5 锚点验证确定性。

```bash
pnpm selftest
```

---

## 路由清单（Web UI）

```
/                                      → /dashboard
/dashboard                             → 总览中心
/mastering/create                      → 智能母带 Smart Mastering
/mastering/tasks                       → 母带任务列表
/mastering/tasks/:taskId               → 母带任务详情
/aerotone/create                       → 物理音色 AeroTone
/stem/create                           → 音乐分轨 Stem
/lyrics/create                         → 转录歌词 Lyrics
/forensics/create                      → AI 音乐取证
/forensics/tasks                       → 取证任务列表
/forensics/tasks/:taskId               → 取证任务详情
/forensics/cleanup                     → 提示音净化 Cleanup
/tasks/:taskId                         → 通用任务详情
/distribution/account                  → 发行账户
/distribution/quota                    → 额度与充值
/distribution/revenue                  → 发行收益
/distribution/entities                 → 我的实体
/distribution/releases                 → 发行列表
/distribution/releases/:id             → 发行详情
/distribution/release/new              → 新建发行（四步工作流）
/distribution/youtube-whitelist        → YouTube 白名单
/distribution/notifications            → 通知中心
/settings                              → 偏好设置
*                                      → 404 Not Found
```

路由入口：[App.tsx](apps/web/src/App.tsx)，含 `RouteErrorBoundary` 防止渲染期异常整页白屏。

---

## 常用命令

```bash
# ================ 开发 ================
pnpm dev                 # 一键全栈（API :4000 + Web :4001）
pnpm dev:api             # 仅后端（走 launcher 注入环境）
pnpm dev:web             # 仅前端
pnpm status              # 进程 + 端口 + 模型 + selftest 概览
pnpm stop                # 干净关闭（同时校验端口释放）

# ================ 构建 / 检查 ================
pnpm build               # 全量构建（shared → api → web）
pnpm typecheck           # 类型检查
pnpm lint                # 代码检查
pnpm clean               # 清理产物

# ================ 数据库迁移 ================
pnpm --filter @airtone/api run migration:generate -- src/database/migrations/<Name>
pnpm --filter @airtone/api run migration:run
pnpm --filter @airtone/api run migration:revert

# ================ 自检 ================
pnpm selftest            # 等 API 就绪后执行 14 项检查
pnpm selftest-once       # 立即执行
pnpm diagnose-models --warmup

# ================ 桌面打包 / 发布 ================
pnpm desktop:pack:mac -- --arm64   # 构建 macOS Apple Silicon 安装包
pnpm desktop:pack:win              # 构建 Windows 安装包
gh release upload v0.3.1 release/AirTone-Studio-*-macOS-AppleSilicon-arm64.zip
```

---

## 架构约束与经验

| 约束 / 经验 | 说明 |
|------|------|
| **单用户模式** | 免登录，可选 `SimpleApiKeyGuard` 内网保护（`X-API-KEY`） |
| **DTO 零成本共享** | 前后端类型统一由 `@airtone/shared` Zod Schema 推导 |
| **确定性 DSP** | 相同输入 + 相同参数必须输出相同 MD5，作为 selftest 锚点 |
| **BullMQ memory 模式** | 单机版由 memory-runner 进程内直接执行，绕过阻塞消费；补丁由 `postinstall` 维护 |
| **队列依赖勿升级** | `bullmq` / `ioredis-mock` 版本锁定，升级前需核对 `patch-deps.cjs` 锚点 |
| **TypeORM 仅扫描 .js** | 生产运行时限定 `.js` 迁移文件，避免 dist 残留 `.ts` 触发 SyntaxError |
| **SQLite WASM** | `sql.js` 在 `main.ts` 完成 WASM 初始化，规避原生模块 ABI 冲突 |
| **渲染期防御** | 页面级 Zod 解析使用 `safeParse` + fallback，顶层 `RouteErrorBoundary` 兜底 |
| **版本唯一口径** | 版本号由 API `app-version.ts` 统一解析，UI 不硬编码 |
| **发行模块代理模式** | 所有上游请求经后端代理，凭证不出本机；本地数据先落库并建立 ID 映射 |
| **公开仓库安全** | `.env`、模型、打包产物、内部记录均在 `.gitignore` 中排除 |

---

## 打包与分发

桌面端使用 `@yao-pkg/pkg` 将 NestJS 后端、Vite 构建产物、Node 运行时、IR 资源与模型打包为单二进制：

- **macOS**：`.app` + zip，ad-hoc 签名（可替换 Developer ID + notarize）
- **Windows**：`.exe` + zip，可选 SHA-256 签名
- 启动后拉起 `127.0.0.1:4000` 并自动打开浏览器

产物命名包含架构与日期，例如 `AirTone-Studio-20261209-macOS-AppleSilicon-arm64.zip`。

更新检查：桌面端请求 `/api/app/update-check`，读取官方清单 `https://airtone.melosian.com/version.json`；如需改用 GitHub Releases，打包时设置 `AIRTONE_UPDATE_GITHUB_REPO=iMerl/airtone-studio`。

---

## 文档索引

| 文档 | 路径 |
|------|------|
| 产品需求文档 v2.0 | [docs/AirTone-Studio-PRD-v2.0.md](docs/AirTone-Studio-PRD-v2.0.md) |
| 技术架构文档 v2.0 | [docs/AirTone-Studio-Tech-Arch-v2.0.md](docs/AirTone-Studio-Tech-Arch-v2.0.md) |
| 发行模块 PRD | [docs/AirTone-Studio-Distribution-PRD-v1.0.md](docs/AirTone-Studio-Distribution-PRD-v1.0.md) |
| 发行模块技术设计 | [docs/AirTone-Studio-Distribution-Tech-Design-v1.0.md](docs/AirTone-Studio-Distribution-Tech-Design-v1.0.md) |
| 桌面打包手册 | [docs/AirTone-Studio-Desktop-Packaging-Handbook-v1.0.md](docs/AirTone-Studio-Desktop-Packaging-Handbook-v1.0.md) |
| 授权与激活规范 | [docs/AirTone-Studio-License-Auth-Spec-v1.0.md](docs/AirTone-Studio-License-Auth-Spec-v1.0.md) |
| 母带预设说明 | [docs/AirTone-Studio-Mastering-Presets.md](docs/AirTone-Studio-Mastering-Presets.md) |

---

## 版权说明

AirTone Studio 是 **Melosian Creation** 系统的一部分，涵盖音乐创作、优化、版权注册、全球 DSP 发行、YouTube 音乐资产管理与收益统计等能力。

- 软件版权（DSP / UI / 预设）：Melosian Creation
- 分发主体：IMERL NETWORK LIMITED
- 许可：EULA v1.0.0（单机本地非独占、不可转让、不可再分发、不可 SaaS 化）
- 第三方资源：CC0 箱体 IR 样本；HT-Demucs ONNX 模型版权归 Meta 所有

© AirTone Studio · Melosian Creation · IMERL NETWORK LIMITED
