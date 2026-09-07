# AirTone Studio · 桌面应用打包方案 v1.0（草案 / Proposal）

> 起草时间：2026-09-06
> 状态：**待确认**，确认后进入执行阶段
> 参考基准：`ai-director-melosian-20260510-allapi-one-EX/scripts/desktop`

---

## 一、项目现状 vs 参考项目差异

| 维度 | 参考项目 (ai-director) | 本项目 (AirTone Studio) |
|---|---|---|
| 架构 | 纯前端 SPA + Express 代理到外部 API | **Monorepo：NestJS API (Fastify) + React Web** |
| 本地计算 | 无，全部代理到云端 | **全部本地：Demucs(ONNX) / FFmpeg / 母带 DSP** |
| 存储 | 无本地持久化 | **sql.js（WASM）+ workspace 目录** |
| 原生模块 | 无 | **onnxruntime-node**（.node）；sql.js 为 WASM（零原生） |
| 外部二进制 | 无 | **ffmpeg / ffprobe** 必须静态打包 |
| 通信 | HTTP 代理 | **HTTP + Socket.IO (WebSocket)** |
| 任务队列 | 无 | **BullMQ + ioredis-mock** |

**核心结论**：参考项目的「前端 + 外部 API 代理」模型不能直接复用，本项目 launcher 必须同时拉起 **NestJS 后端子进程** 并做统一反向代理。

---

## 二、打包技术选型

沿用参考项目的 **`@yao-pkg/pkg` + 自定义 launcher** 方案，放弃 Electron（体积太大 + 二次 Chromium 冗余）。

### 2.1 打包产物结构

```
release/
├── pkg-cache/                                                # pkg 下载的 node 基础二进制缓存
│
├── AirTone-Studio-20260906-macOS-AppleSilicon-arm64.zip    # Mac arm64 最终产物（含日期 YYYYMMDD）
├── AirTone-Studio-20260906-macOS-Intel-x64.zip             # Mac x64 最终产物
└── AirTone-Studio-20260906-Windows-x64.zip                 # Win x64 最终产物
```

> **命名规范**：`AirTone-Studio-{YYYYMMDD}-{Platform}-{Variant}.zip`，日期由打包脚本按打包当日本地时区自动生成（如 2026-09-06 → `20260906`），便于分发方归档与版本追溯。

### 2.2 Mac .app Bundle 结构

```
AirTone Studio-arm64.app/
└── Contents/
    ├── Info.plist                   # CFBundleIdentifier=com.airtone.studio
    ├── MacOS/
    │   └── AirTone Studio           # pkg 编译出的 launcher 可执行文件
    └── Resources/
        ├── app.icns                 # 图标（已有 apps/api/assets/icons/icon.icns）
        ├── runtime/                 # ★ 运行时静态资源（pkg 不打入 snapshot 的部分）
        │   ├── api/                 # NestJS 编译产物 dist/
        │   ├── web/                 # Vite 前端 dist/
        │   ├── bin/
        │   │   ├── ffmpeg           # 静态 ffmpeg 二进制
        │   │   └── ffprobe          # 静态 ffprobe 二进制
        │   ├── models/              # Demucs ONNX 模型文件
        │   └── ir/                  # 已有 apps/api/assets/ir/*.wav
        └── (workspace 运行时创建在用户目录或 .app 同级)
```

### 2.3 Win 产物结构（便携版，非 NSIS 安装包）

```
AirTone-Studio-Win/
├── AirTone-Studio.exe               # pkg 编译 launcher
├── icon.ico
├── runtime/
│   ├── api/
│   ├── web/
│   ├── bin/
│   │   ├── ffmpeg.exe
│   │   └── ffprobe.exe
│   ├── models/
│   └── ir/
└── (workspace 在此目录同级创建)
```

---

## 三、Launcher 设计（核心差异点）

### 3.1 Launcher 职责

相比参考项目的纯静态代理，新增：

| 职责 | 说明 |
|---|---|
| **静态资源服务** | 提供 `runtime/web/` 前端静态文件，SPA fallback |
| **拉起 API 子进程** | `child_process.spawn()` 启动 NestJS API（同进程不现实，pkg 下 tsconfig-paths/原生模块路径解析极复杂） |
| **反向代理** | `/api/*`、`/static/*`、`/socket.io/*` → 本地 API server（含 WebSocket upgrade） |
| **端口管理** | 默认 4000 端口找空闲，API 内部用随机端口（由 launcher 分配 PORT 给子进程） |
| **工作区目录** | 默认设置 `AIRTONE_WORKSPACE_ROOT` 到用户可写位置（Mac：`~/Library/Application Support/AirTone Studio`；Win：`%APPDATA%/AirTone Studio`），而不是 .app 内部 |
| **环境变量注入** | 给 API 子进程注入：`FFMPEG_PATH`、`FFPROBE_PATH`、`AIRTONE_WORKSPACE_ROOT`、`PORT`、`CORS_ORIGIN=*`、`NODE_TLS_REJECT_UNAUTHORIZED=0` 等 |
| **启动日志** | 写入 `airtone-studio-desktop.log`，与 workspace 同级 |

### 3.2 前端打包适配

修改 `apps/web/vite.config.ts`：

- **桌面版生产构建**时，`VITE_API_BASE` 必须留空（即请求相对路径 `/api/...`），由 launcher 统一代理，避免跨域和端口变更问题。
- 保持 `base: "./"` 不变，SPA 路由 fallback 由 launcher 的 `express.static` + `sendFile(index.html)` 处理。
- `WebSocket` 连接地址在桌面模式下也走相对路径：`window.location.host` + `/socket.io/`。

### 3.3 API 子进程启动

```
spawn(process.execPath, [runtime/api/main.js], {
  env: {
    ...process.env,
    PORT: String(apiPort),   // launcher 分配的内部端口
    HOST: '127.0.0.1',
    CORS_ORIGIN: '*',
    AIRTONE_WORKSPACE_ROOT: userDataDir,
    FFMPEG_PATH: runtime/bin/ffmpeg,
    FFPROBE_PATH: runtime/bin/ffprobe,
    AIRTONE_API_KEY: '',     // 单机模式免鉴权
    BULLMQ_MODE: 'memory',   // 强制内存队列，不依赖 redis
  },
  stdio: 'pipe',
})
```

**关键技术点**：在 pkg 打包的二进制中，`process.execPath` 是自己；需要将 NestJS 整个 `dist/` 作为**外部文件**（不打入 snapshot），以 `spawn` 的方式启动。原生 .node 文件在同级 node_modules 下即可被解析。

### 3.4 代理层（替代 vite dev proxy）

launcher 使用 `express` + `http-proxy-middleware`：

- `GET/POST/PUT/DELETE /api/*` → `http://127.0.0.1:{apiPort}/api/*`
- `GET /static/*` → `http://127.0.0.1:{apiPort}/static/*`
- `WebSocket upgrade /socket.io/*` → `ws://127.0.0.1:{apiPort}/socket.io/*`（保留 Socket.IO 握手 query）
- `GET /*` → 静态文件 → SPA fallback `runtime/web/index.html`

---

## 四、物料清单（需要整理的打包输入）

### 4.1 现有物料

| 物料 | 位置 | 状态 |
|---|---|---|
| App 图标 icns | `apps/api/assets/icons/icon.icns` | ✅ 已有 |
| App 图标 ico | `apps/api/assets/icons/icon.ico` | ✅ 已有 |
| App 图标 png | `apps/api/assets/icons/icon-{512,1024}.png` | ✅ 已有 |
| IR 脉冲响应 wav | `apps/api/assets/ir/*.wav` | ✅ 已有（需复制到 runtime/ir） |

### 4.2 需要补充的物料

| 物料 | 说明 | 建议方案 |
|---|---|---|
| **ffmpeg / ffprobe 静态二进制**（Mac x64 + arm64） | fluent-ffmpeg 依赖，pkg 内必须带 | 从 evermeet.cx 或 official ffmpeg static build 下载；Mac 两个架构分别下载，放到 `scripts/desktop/vendor/ffmpeg-mac-{arm64,x64}/` |
| **ffmpeg / ffprobe 静态二进制**（Win x64） | 同上 | 从 gyan.dev 下载 essentials 版 |
| **Demucs ONNX 模型文件** | `apps/api/src/dsp/demucs.ts` 加载的模型 | 需确认模型存放路径 → 打包到 `runtime/models/`，并注入环境变量指定模型根路径 |
| **onnxruntime-node 的 .node 文件 / sql.js 的 wasm** | pkg 需显式声明 assets | pkg 配置 `"assets": ["node_modules/onnxruntime-node/bin/**", "node_modules/sql.js/dist/sql-wasm.wasm"]` 或直接复制到 runtime 目录 |
| **版本号** | Info.plist / exe 元数据 | 根 `package.json` 中 `version: 0.1.0`，打包脚本自动读取 |
| **Mac Bundle ID** | Info.plist | 建议 `com.airtone.studio` |

### 4.3 需要确认的项目问题

执行打包前请确认：

1. **Demucs ONNX 模型文件现在在哪里？** 代码中加载路径是？
2. **fluent-ffmpeg 现在如何找到 ffmpeg？** 是否已经支持 `FFMPEG_PATH` 环境变量？如果没有，需要改造。
3. **Mac 工作区目录偏好**：默认放在 `~/Library/Application Support/AirTone Studio/`（推荐，避免写 .app 内部）还是放在 `.app` 同级 `workspace/`？
4. **Win 工作区目录偏好**：`%APPDATA%/AirTone Studio/` 还是 exe 同级 `workspace/`？
5. **是否需要 demo/试用期的桌面版过期拦截？** 参考项目有硬编码 `DESKTOP_EXPIRES_AT_MS` 强制升级逻辑。
6. **打包目标版本**：`node22-macos-arm64` / `node22-macos-x64` / `node22-win-x64`（匹配 package.json `"engines": ">=22"`）

---

## 五、脚本清单 & 命令入口

### 5.1 新增文件

```
airtone-studio/
├── scripts/
│   └── desktop/
│       ├── launcher.cjs              # ★ launcher 主脚本（Express + 代理 + 拉 API 子进程）
│       ├── pack-mac.cjs              # Mac 打包 arm64 + x64 → zip
│       ├── pack-win.cjs              # Win x64 打包 → zip
│       ├── prepare-runtime.cjs       # 【可选】统一：复制 web dist、api dist、ffmpeg、ir、models 到 runtime 目录
│       └── vendor/                   # .gitignore，存放 ffmpeg 静态二进制
│           ├── ffmpeg-mac-arm64/{ffmpeg,ffprobe}
│           ├── ffmpeg-mac-x64/{ffmpeg,ffprobe}
│           └── ffmpeg-win-x64/{ffmpeg.exe,ffprobe.exe}
```

### 5.2 package.json 新增 scripts

```json
{
  "desktop:run": "node scripts/desktop/launcher.cjs",
  "desktop:pack:mac": "pnpm run build && node scripts/desktop/pack-mac.cjs",
  "desktop:pack:win": "pnpm run build && node scripts/desktop/pack-win.cjs",
  "desktop:pack": "pnpm run desktop:pack:mac && pnpm run desktop:pack:win"
}
```

### 5.3 根 package.json 新增 devDependencies（或打包脚本内临时安装）

```json
{
  "@yao-pkg/pkg": "^6.6.0",
  "express": "^5.2.1",
  "http-proxy-middleware": "^3.0.3",
  "rcedit": "^5.0.2"
}
```

---

## 六、打包流程总览

### 6.1 Mac 流程

> 打包开头生成 `BUILD_DATE = localtime.strftime('%Y%m%d')`，贯穿全程。

1. `pnpm run build` → turbo 编译：
   - `apps/api/dist/`（NestJS JS 产物）
   - `apps/web/dist/`（Vite 前端静态资源）
2. 准备 `release/runtime/`：
   - 复制 `apps/api/dist/` → `runtime/api/`
   - 复制 `apps/api/assets/ir/` → `runtime/ir/`
   - 复制 `apps/web/dist/` → `runtime/web/`
   - 复制 `scripts/desktop/vendor/ffmpeg-mac-{arch}/{ffmpeg,ffprobe}` → `runtime/bin/`，`chmod +x`
   - 复制模型文件 → `runtime/models/`
   - 复制 onnxruntime-node / sql.js 模块到 `runtime/api/node_modules/` 对应路径（或 pkg assets 声明）
3. `@yao-pkg/pkg` 编译 `launcher.cjs` → 可执行文件，target=`node22-macos-{arch}`
4. 组装 `.app` bundle（**中间目录名不带日期，zip 名带**）：
   - `Contents/MacOS/AirTone Studio`（chmod 755）
   - `Contents/Resources/app.icns`
   - `Contents/Resources/runtime/` ← 整个 runtime 目录
   - `Contents/Info.plist`（含 LSMinimumSystemVersion=12.0，`CFBundleShortVersionString` 追加日期段，如 `0.1.0+20260906`）
5. `codesign --force --deep --sign -` ad-hoc 签名（避免右键才能打开）
6. `zip -q -r` → `AirTone-Studio-{BUILD_DATE}-macOS-{archLabel}.zip`（archLabel ∈ `AppleSilicon-arm64` / `Intel-x64`）

### 6.2 Win 流程（在 Win 机器或 CI 执行，Mac 无法交叉签名 .exe 图标）

> 同样开头生成 `BUILD_DATE = localtime.strftime('%Y%m%d')`。

1. 同 Mac，准备 runtime（ffmpeg 用 win 版本）
2. 第一次 pkg 预编译 → 触发下载 `node22-win-x64` base binary 到 pkg-cache
3. 找到 pkg-cache 中的 base `.exe`，用 `rcedit` 注入 `icon.ico`（替换默认 node 图标）+ 产品信息（FileDescription / ProductName / CompanyName / **FileVersion = 0.1.0.{BUILD_DATE}**）
4. 第二次 pkg 编译 launcher → `AirTone-Studio.exe`（此时使用改好图标的 base binary）
5. 组装目录 `AirTone-Studio-{BUILD_DATE}-Win-x64/`：
   - `AirTone-Studio.exe` + `icon.ico` + `runtime/`
6. zip 打包 → `AirTone-Studio-{BUILD_DATE}-Windows-x64.zip`（zip 内含上面带日期的目录，解压即得）

---

## 七、风险 & 已知坑（提前声明）

| 风险 | 应对策略 |
|---|---|
| **pkg 不支持 ES module entry** | launcher 必须写 `.cjs` 后缀 + `require()`（参考项目做法） |
| **原生模块 onnxruntime-node / sql.js（WASM）** | 不打进 pkg，放在 `runtime/api/node_modules/**` 外部目录，API 子进程从外部路径加载（更稳） |
| **pkg snapshot 中 NestJS 的 tsconfig-paths** | API 构建后用 `nest build` 产出的纯 JS 路径映射问题，先确认 nest build 后无 `require('@airtone/shared')` 这种 runtime alias；若有需要手动 resolve 成相对路径或把 shared 产出物一同打包 |
| **ffmpeg 二进制 Mac 公证/隔离属性** | 首次运行若提示损坏，需要 `xattr -dr com.apple.quarantine`；或后续购买 Developer ID 做公证（非 MVP 必须） |
| **Mac arm64 vs x64 ffmpeg 不能混用** | 打包脚本严格按 arch 复制 vendor 目录下对的二进制 |
| **工作区目录跨平台** | launcher `getRuntimeBaseDir()` 参考项目实现 + 本项目 `AIRTONE_WORKSPACE_ROOT` 注入 |
| **Socket.IO WebSocket 代理** | `http-proxy-middleware` 需显式监听 `upgrade` 事件，launcher.cjs 中处理；Socket.IO 默认轮询+升级，需要设置 changeOrigin+ws:true |

---

## 八、需要确认的 6 个决策项

1. ✅ **打包工具**：沿用 `@yao-pkg/pkg`（非 Electron），是否同意？
2. ✅ **产品名**：`AirTone Studio`，Bundle ID `com.airtone.studio`，是否同意？
3. 🟡 **Demucs 模型** · **[事实补全]**
   - 当前代码：`apps/api/src/dsp/demucs.ts` 第 16-17 行定义：
     ```ts
     export const DEMUCS_MODEL_PATH =
       process.env.DEMUCS_MODEL_PATH ?? path.resolve(__dirname, "../../../model/htdemucs.onnx");
     ```
   - 即：**优先读环境变量 `DEMUCS_MODEL_PATH`；否则回退到 `apps/api/model/htdemucs.onnx`**。
   - 现状：项目仓库中 **未包含** `apps/api/model/htdemucs.onnx`（Glob 搜索无结果）。
   - 结论：打包落地时，launcher 子进程注入 `DEMUCS_MODEL_PATH={runtimeRoot}/models/htdemucs.onnx`；需要运营另行提供 `htdemucs.onnx` 文件放入 `scripts/desktop/vendor/model/htdemucs.onnx`（.gitignore），pack 脚本自动复制。**执行阶段默认按此约定处理，请你确认该模型文件来源或单独提供。**
4. ✅ **fluent-ffmpeg 环境变量** · **[事实补全：已原生支持，无需改造！]**
   - 现有机制：`apps/api/src/modules/settings/settings.service.ts` 第 9-29 行的 `findBin(name)`：
     - 环境变量名：`FFMPEG_PATH` / `FFPROBE_PATH`（按 `name.toUpperCase().replace(/-/g,"_")+"_PATH"` 自动生成）。
     - 优先级：**先检查环境变量**（且必须 `fs.existsSync`），然后遍历 `PATH` 及 `/usr/local/bin` 等常见目录。
   - 消费链路：`readonlyKeys()` → `getEffective()` 输出 `eff.ffmpeg_path / eff.ffprobe_path` → 三个 Processor（`aerotone.processor.ts` / `mastering.processor.ts` / `stem.processor.ts`）通过 `ctx._ffmpeg = eff.ffmpeg_path` 配合 fluent-ffmpeg 的 `setFfmpegPath` / `setFfprobePath`。
   - 结论：**打包落地时 launcher 注入 `FFMPEG_PATH={runtimeRoot}/bin/ffmpeg` + `FFPROBE_PATH={runtimeRoot}/bin/ffprobe` 即可，零代码改造。**
5. 🔴 **工作区目录**：Mac 放 `~/Library/Application Support/AirTone Studio/`，Win 放 `%APPDATA%/AirTone Studio/`，是否同意？还是坚持放在 exe/.app 同级？
6. 🔴 **过期拦截**：桌面版是否需要硬编码一个过期时间强制升级？（参考项目做法，适合测试版分发）

---

## 附录 A · 参考项目脚本回顾

参考项目 `scripts/desktop/` 三文件分工：

- **launcher.cjs**：纯前端静态服务 + new-api 代理；使用 `express` + `undici ProxyAgent`；CLI 参数 `--port --dist --host --proxy --no-open`；pkg 运行时自动识别 `.app/Contents/MacOS` 结构找 Resources/dist；Mac 双击无终端时用 AppleScript 拉起 Terminal；加载同级 `.env`；`DESKTOP_EXPIRES_AT_MS` 硬拦截。
- **pack-mac.cjs**：`@yao-pkg/pkg@6.6.0` 编译 `node20-macos-{arm64,x64}` → `.app` bundle（Info.plist + app.icns + dist → Resources）；`codesign --force --deep --sign -`；输出 zip。
- **pack-win.cjs**：首次 pkg → 取 pkg-cache 中的 fetched base binary → `rcedit` 注入 ico；再次 pkg 得到改好图标的 exe；输出 exe + dist/ + icon.ico 目录。
