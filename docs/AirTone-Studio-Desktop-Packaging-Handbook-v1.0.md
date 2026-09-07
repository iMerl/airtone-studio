# AirTone Studio · 桌面打包操作手册（v1.0）

> 最后更新：2026-09-07 · 架构：`@yao-pkg/pkg@6.6.0` + 自定义 CJS launcher + **@vercel/ncc 单文件 Nest 主 bundle** + `Contents/Resources/runtime` 静态放置外部 native/模型/ffmpeg 二进制。

---

## 1. 目录结构速览

```
airtone-studio/
├── scripts/desktop/
│   ├── vendor/                  # 【打包前物料】外部二进制物料目录（放 ffmpeg/ffprobe/htdemucs.onnx）
│   │   ├── ffmpeg-mac-arm64/    #   macOS Apple Silicon：ffmpeg + ffprobe（bootstrap 自动从系统 PATH 复制）
│   │   ├── ffmpeg-mac-x64/      #   macOS Intel：        ffmpeg + ffprobe
│   │   ├── ffmpeg-win-x64/      #   Windows x64：        ffmpeg.exe + ffprobe.exe（Win 打包前手动放入）
│   │   └── model/               #   全局模型目录：      htdemucs.onnx（301.8MB）
│   ├── bootstrap-vendor.cjs     # Step 1: 从系统 PATH / 默认目录 自动收集 ffmpeg/ffprobe + 全局搜索 htdemucs.onnx → vendor/
│   ├── prepare-runtime.cjs      # Step 2: 把 apps/api/dist 用 @vercel/ncc 打成单文件 main.js + 外部化 sql.js/onnxruntime 重包并递归复制其子依赖 + sql-wasm.wasm；复制 web dist + IR + ffmpeg + model → release/runtime/
│   ├── launcher.cjs             # 桌面版运行入口（pkg 打包后的单二进制）：Express 静态托管 + /api/static/socket.io/ws 反向代理 + Nest 子进程拉起 + env 注入
│   ├── pack-mac.cjs             # Step 3 (Mac): pkg 打包 launcher → 组装 .app bundle → ad-hoc codesign → 压缩成 带YYYYMMDD 的 zip
│   └── pack-win.cjs             # Step 3 (Win): pkg 打包 launcher → rcedit 注入 exe 版本/图标 → 压缩 zip
├── release/
│   ├── pkg-cache/               # pkg-fetch 基础 Node 二进制缓存（避免每次下载/源码编译，目录段=pkg-fetch 自身版本 v3.5）
│   │   └── v3.5/
│   │       ├── fetched-v20.19.4-macos-arm64
│   │       └── fetched-v20.19.4-macos-x64
│   └── runtime/                 # 桌面版运行时文件目录（prepare-runtime 产物：api/ web/ bin/ models/ ir/）
│       └── AirTone-Studio-YYYYMMDD-macOS-AppleSilicon-arm64.zip   ← 最终产物
└── docs/AirTone-Studio-Desktop-Packaging-Proposal-v1.0.md  # 原始设计提案（6 决策项 / 差异对比 / launcher 架构）
```

---

## 2. 一键命令总览（`package.json scripts`）

| 命令 | 说明 |
|---|---|
| `pnpm desktop:bootstrap-vendor [--all]` | 从系统 PATH 收集 ffmpeg/ffprobe 到 vendor/；全局搜索 htdemucs.onnx 复制到 vendor/model/（**`--all` = 同时复制 mac-arm64 + mac-x64**） |
| `pnpm desktop:prepare-runtime [--win]` | 生成 release/runtime/ 目录（ncc bundle API + 复制 web + IR + ffmpeg + 模型）（**`--win` = 标记目标架构为 win-x64，复制 ffmpeg.exe/ffprobe.exe**） |
| `pnpm desktop:run` | 本地直接跑 launcher.cjs（源码调试，不打包 pkg），默认打开 http://localhost:4000/ |
| `pnpm desktop:pack:mac -- --arm64` | **Mac 一键出包**：bootstrap → build → prepare-runtime → pack-mac → zip（**`-- --arm64` = 只打 Apple Silicon；`-- --x64` = 只打 Intel；不加参数 = 双架构**） |
| `pnpm desktop:pack:win` | **Win 一键出包**（需在 Windows 环境跑；前置：把 ffmpeg.exe/ffprobe.exe 放进 vendor/ffmpeg-win-x64/） |
| `pnpm desktop:pack` | 等价于 `desktop:pack:mac`（Apple Silicon 开发机默认快捷命令） |

> 命令位置参考：[package.json L22-L27](file:///Users/jamesxia/workplace/airtone-studio/package.json#L22-L27)

---

## 3. Mac 桌面打包完整操作流程（Apple Silicon / Intel）

### 3.0 前置检查（1 分钟）

1. **确保仓库已安装依赖并打过补丁**
   ```bash
   cd /path/to/airtone-studio
   pnpm install
   # postinstall 自动调用 scripts/patch-deps.cjs，出现 ✅ ALL COMBINED PATCHES (v5) DONE 即可
   ```

2. **验证 pkg-fetch 基础二进制缓存是否就位（首次跑可跳过，失败会自动重试）**
   ```bash
   ls -la release/pkg-cache/v3.5/ 2>/dev/null
   # 期望存在：
   #   fetched-v20.19.4-macos-arm64  (2026/9/6 sha256: 103917dfe9e4f106…3420)
   #   fetched-v20.19.4-macos-x64    (sha256: f26530d2b3af9c7f…3587)
   ```
   如果目录缺失，pack-mac 首次执行时 pkg-fetch 会尝试 GitHub 下载；沙箱网络失败时可手动执行：
   ```bash
   mkdir -p release/pkg-cache/v3.5
   cd release/pkg-cache/v3.5
   # Mac arm64
   curl -L -o fetched-v20.19.4-macos-arm64 https://github.com/yao-pkg/pkg-fetch/releases/download/v3.5/node-v20.19.4-macos-arm64
   # Mac x64
   curl -L -o fetched-v20.19.4-macos-x64 https://github.com/yao-pkg/pkg-fetch/releases/download/v3.5/node-v20.19.4-macos-x64
   ```
   路径段说明：**缓存目录子段使用 pkg-fetch 自身版本 v3.5（不是 Node v20.19）**，来自 places.js L13-L16。

### 3.1 Step 1：bootstrap-vendor — 收集外部二进制物料

```bash
# 单架构（本机默认架构）
pnpm desktop:bootstrap-vendor

# 同时收集 mac-arm64 + mac-x64（出双架构 zip 前必跑）
pnpm desktop:bootstrap-vendor -- --all
```

**做了什么**（参考 [bootstrap-vendor.cjs](file:///Users/jamesxia/workplace/airtone-studio/scripts/desktop/bootstrap-vendor.cjs)）：
- **ffmpeg / ffprobe**：先看 `FFMPEG_PATH` / `FFPROBE_PATH` 环境变量，然后遍历系统 PATH + homebrew 常用目录 + `/usr/bin`，找到 `5.1.2 ≤ version ≤ 7.0` 的二进制，复制到对应 `vendor/ffmpeg-mac-{arm64,x64}/`
- **htdemucs.onnx**：按优先级 12 个常见目录全局搜索（apps/api/model/、apps/api/assets/models/、项目根 models/、`~/.airtone/`、`~/Downloads/` 等），找到后复制到 `vendor/model/htdemucs.onnx`
- 完成后终端打印 ✅ 列，缺物料会用红色 [warn] 标出

> ⚠️ **vendor 目录就是最终"离线物料备份"**，后续每次打包不再需要系统安装 ffmpeg 或额外拉模型。

### 3.2 Step 2：（内部）构建前后端 dist

```bash
pnpm run build
```

自动调用 turbo 并行构建：
- `apps/api/dist/` — NestJS 编译产物（TS → CJS）
- `apps/web/dist/` — Vite + React 前端静态（HTML/CSS/JS）

### 3.3 Step 3：prepare-runtime — 组装桌面运行时文件目录

```bash
# Mac 本机架构（默认）
pnpm desktop:prepare-runtime

# 显式指定目标架构（一般不需要，pack-mac 会在内部自动调用）
pnpm desktop:prepare-runtime -- --win   # 标记为 win-x64（复制 ffmpeg.exe/ffprobe.exe）
```

**做了什么**（参考 [prepare-runtime.cjs L83-L255](file:///Users/jamesxia/workplace/airtone-studio/scripts/desktop/prepare-runtime.cjs#L83-L255)）：

| 步骤 | 说明 |
|---|---|
| ① **ncc bundle Nest API 单文件**（L92-L183） | `@vercel/ncc build apps/api/dist/main.js --minify` 打成 4.9MB 的 `release/runtime/api/main.js`（100% CJS，reflect-metadata/@nestjs/rxjs 等内联，不再需要 node_modules 依赖） |
| ② **外部化 native/WASM 重包**（L141-L150） | `-e sql.js` / `-e onnxruntime-node` / `-e onnxruntime-common` / `-e sharp` — sql.js 为 WASM（零原生），onnxruntime 含平台原生 `.node` 二进制，**不打进 ncc**，整包复制进 `runtime/api/node_modules/*` |
| ③ **递归复制子依赖**（L191-L214） | 对 sql.js / onnxruntime-node / onnxruntime-common 等外部包，读取其 `package.json.dependencies`，通过 **pnpm store fallback**（匹配 `.pnpm/<name>@<ver>/node_modules/<name>`）把缺失的 transitive deps 补齐，避免启动时 `MODULE_NOT_FOUND` |
| ④ 复制前端静态 | `apps/web/dist/*` → `runtime/web/` |
| ⑤ 复制脉冲响应 IR | `apps/api/assets/ir/*` → `runtime/ir/` |
| ⑥ 复制 ffmpeg/ffprobe | vendor > 系统 PATH fallback → `runtime/bin/{ffmpeg,ffprobe}`（Mac）或 `runtime/bin/{ffmpeg.exe,ffprobe.exe}`（Win） |
| ⑦ 复制 Demucs 模型 | vendor/model > 项目默认目录 fallback → `runtime/models/htdemucs.onnx`（301.8MB） |

### 3.4 Step 4：pack-mac — 组装 .app + pkg 打包 + 签名 + zip

```bash
# 只打 Apple Silicon arm64（约 5~8 分钟，zip 大小 340MB 左右）
pnpm desktop:pack:mac -- --arm64

# 只打 Intel x64
pnpm desktop:pack:mac -- --x64

# 双架构都打（Mac 本机）
pnpm desktop:pack:mac
```

**做了什么**（参考 [pack-mac.cjs](file:///Users/jamesxia/workplace/airtone-studio/scripts/desktop/pack-mac.cjs)）：

1. `pkg -t node20-macos-${arch} -o <bin> scripts/desktop/launcher.cjs` — 把 launcher.cjs + 所有 CJS require 依赖打进单 Mach-O 二进制（48MB 左右）
   - `PKG_CACHE_PATH=release/pkg-cache` 优先读本地 base binary，命中缓存 = 无需下载/源码编译
   - 目标固定 `node20`（node22 pkg-fetch 官方没有预编译，会触发源码编译 + `<cstring> not found` 崩），见 pack-mac.cjs L180

2. 组装标准 Mac `.app` Bundle：
   ```
   AirTone Studio-AppleSilicon-arm64-YYYYMMDD.app/
   └── Contents/
       ├── Info.plist    ← CFBundleName / Identifier / Version / 最小 macOS 10.15
       ├── MacOS/
       │   └── AirTone Studio    ← pkg 打包出来的 launcher 二进制（chmod 755）
       └── Resources/
           ├── app.icns     ← public/app.icns 图标文件（如果缺失用默认图标）
           └── runtime/     ← 整个 release/runtime/ 目录 cp 进来（含 api/ web/ bin/ models/ ir/）
   ```

3. **ad-hoc 临时签名**：`codesign --force --deep --sign - <.app>`，跳过"不明开发者"Gatekeeper 阻止
   - 正式发布需要 Apple Developer ID 替换为 `codesign --sign "Developer ID Application: ..." --timestamp --deep`

4. **压缩 zip**：`zip -q -r AirTone-Studio-YYYYMMDD-macOS-AppleSilicon-arm64.zip <.app>`
   - 日期段 YYYYMMDD 使用 `new Date().toISOString().slice(0,10).replace(/-/g,'')`，保证每次出包文件名可追溯

### 3.5 产物验收（5 分钟，Mac 本机）

解压 zip 启动后，在 Terminal 跑下面 3 条健康检查：

```bash
# 1. 解压
unzip -q release/AirTone-Studio-20260907-macOS-AppleSilicon-arm64.zip -d /tmp/airtone-test
cd /tmp/airtone-test

# 2. 命令行启动（--no-open = 不自动打开浏览器，env 解决沙箱权限）
AIRTONE_WORKSPACE_ROOT=/tmp/airtone-ws LAUNCHED_IN_TERMINAL=1 \
  "./AirTone Studio-AppleSilicon-arm64-20260907.app/Contents/MacOS/AirTone Studio" --no-open &
# 等待 25 秒左右，终端打印 服务已启动：http://localhost:4000/

# 3. curl 验收
curl -sS -w "HTTP=%{http_code}\n" http://127.0.0.1:4000/api/license/info   # 必须 HTTP=200，非空 body
curl -sS -w "HTTP=%{http_code}\n" http://127.0.0.1:4000/                    # 必须 HTTP=200，含 <title>/<script>

# 4. 可选：WebSocket 握手
curl -sS -i -N \
  -H "Connection: Upgrade" \
  -H "Upgrade: websocket" \
  -H "Sec-WebSocket-Version: 13" \
  -H "Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==" \
  "http://127.0.0.1:4000/socket.io/?EIO=4&transport=websocket" | head -5
# 期望返回 HTTP/1.1 101 Switching Protocols（反向代理 ws:true 生效）

# 5. 清理
kill %1
rm -rf /tmp/airtone-test /tmp/airtone-ws
```

若 `curl /api/license/info` 返回 HTTP=200 + body 非空 + `/` 返回 200 + HTML，= **打包通过**。

---

## 4. Windows 桌面打包完整操作流程

### 4.0 前置（用户手动准备）

1. 把 **ffmpeg.exe** + **ffprobe.exe**（推荐 5.1.x win x64）手动复制到：
   ```
   scripts/desktop/vendor/ffmpeg-win-x64/ffmpeg.exe
   scripts/desktop/vendor/ffmpeg-win-x64/ffprobe.exe
   ```
   > 脚本不会在 Windows 上自动搜系统 PATH（避免误带 Cygwin 版本）。

2. 保证 `scripts/desktop/vendor/model/htdemucs.onnx` 已就位（301.8MB；Mac 端 bootstrap 后也可直接把该文件拷到 Win）。

3. Node.js ≥ 20 + pnpm ≥ 9.5 安装完成；在 PowerShell（管理员可选）执行。

### 4.1 一键出包

```powershell
cd C:\path\to\airtone-studio
pnpm install           # postinstall 跑 patch-deps.cjs（ioredis-mock / msgpack fengari 补丁）
pnpm desktop:pack:win  # 等价于 bootstrap → build → prepare-runtime --win → pack-win
```

**pack-win 附加项**：
- `rcedit` 给 exe 注入 `FileVersion=0.1.0.0` + `ProductName=AirTone Studio` + 可选图标 `public/app.ico`
- zip 命名格式：`AirTone-Studio-YYYYMMDD-Windows-x64.zip`
- 解压后 AirTone Studio.exe 双击即启动；若 SmartScreen 阻止 → 右键 → 属性 → 解除锁定

---

## 5. 桌面版运行原理（运维/调试必看）

### 5.1 运行时工作目录

| 平台 | 默认工作区根 |
|---|---|
| macOS | `~/Library/Application Support/AirTone Studio` |
| Windows | `%APPDATA%\AirTone Studio` |

可通过 **环境变量 `AIRTONE_WORKSPACE_ROOT=/absolute/path` 覆盖**（CI 冒烟 / 多开场景常用）。launcher 会自动：
- 在该目录下创建 `projects/`、`exports/`、`cache/` 子目录
- 写入日志 `airtone-studio-desktop.log`（Nest stdout/stderr + launcher 反代日志）

### 5.2 launcher 反向代理 + Nest 子进程架构（核心）

```
双击 .app/.exe
    │
    └─► pkg 解压后的 AirTone Studio 单二进制（launcher.cjs）
            │
            ├─ 1. 读 env（AIRTONE_WORKSPACE_ROOT / AIRTONE_API_KEY / …）
            │
            ├─ 2. 找可用端口（host=127.0.0.1，默认 4000；被占用自动 +1）
            │
            ├─ 3. 随机分配内部 API 端口（默认 4000+1000=5000，被占用自动 +1）
            │
            ├─ 4. Express 服务启动：
            │      ├─ express.static(<runtime/web>)         前端静态
            │      ├─ createProxyMiddleware('/api/**')     → 127.0.0.1:<API端口>  (changeOrigin + xfwd)
            │      ├─ createProxyMiddleware('/static/**')  → 同上
            │      ├─ createProxyMiddleware('/socket.io')  → 同上 (ws:true)
            │      └─ createProxyMiddleware('/ws/**')      → 同上 (ws:true)
            │
            ├─ 5. spawn Nest 子进程（= pkg 自己 = process.execPath，运行 <runtime/api/main.js>），注入：
            │      ├─ PORT=<API端口>  HOST=127.0.0.1  NODE_ENV=production  CORS_ORIGIN=*
            │      ├─ BULLMQ_MODE=memory      （内嵌内存队列，不依赖 Redis；任务消费由 memory-runner.ts 进程内直接执行，绕过 BullMQ Worker）
            │      ├─ FFMPEG_PATH / FFPROBE_PATH  （<runtime/bin/{ffmpeg,ffprobe}> 绝对路径）
            │      ├─ DEMUCS_MODEL_PATH              （<runtime/models/htdemucs.onnx>，fluent-ffmpeg 原生支持 env 优先）
            │      └─ AIRTONE_WORKSPACE_ROOT / AIRTONE_IR_DIR
            │
            ├─ 6. 监听 stdout 匹配 /(?:listening|Nest application successfully started|AirTone Studio API listening)/ → 视为启动成功
            │
            └─ 7. 默认 open http://127.0.0.1:<port>/ （传 --no-open 则跳过；Darwin pkg+非TTY 时自动用 AppleScript 在 Terminal.app 重新拉起自己）
```

参考实现核心位置：
- 参数解析 / 默认端口：[launcher.cjs L145-L158](file:///Users/jamesxia/workplace/airtone-studio/scripts/desktop/launcher.cjs#L145-L158)
- 子进程拉起 + env 注入：[launcher.cjs L169-L246](file:///Users/jamesxia/workplace/airtone-studio/scripts/desktop/launcher.cjs#L169-L246)
- Express + 反代 + ws:true：[launcher.cjs L248-L450](file:///Users/jamesxia/workplace/airtone-studio/scripts/desktop/launcher.cjs#L248-L450)
- Darwin 非 TTY 时 Terminal.app 拉起：[launcher.cjs L249-L268](file:///Users/jamesxia/workplace/airtone-studio/scripts/desktop/launcher.cjs#L249-L268)

---

## 6. 常见问题与排障（FAQ · Troubleshooting）

### ❌ 6.1 打包阶段：pkg 退化为源码编译，`<cstring> not found` 崩

**原因**：pkg-fetch 基础二进制未命中缓存，且沙箱网络失败无法下载。

**修复**：手动下载并放入 `release/pkg-cache/v3.5/` 目录（目录段是 **pkg-fetch v3.5**，不是 Node v20.19！），参考 3.0 第 2 步。

### ❌ 6.2 打包阶段：4 条 "Cannot find module 'express/http-proxy-*'" 警告

**原因**：launcher.cjs 依赖装在 apps/api 下，pnpm 不提升到根；pkg 在 project 根解析时找不到。

**修复**：确保这 5 个在根 `package.json devDependencies` 里（已加入，pnpm install 后必存在）：
```json
"@yao-pkg/pkg": "6.6.0",
"express": "^4.22.2",
"http-proxy": "^1.18.1",
"http-proxy-middleware": "^2.0.10",
"rcedit": "5.0.2",
"@vercel/ncc": "^0.38"
```
> **版本重要**：http-proxy-middleware 必须 ≤ 3.x（v4 是纯 ESM，pkg snapshot CJS 环境下 ESM 相对路径解析会崩 factory.js）；express 4 仍为 CJS。

### ❌ 6.3 launcher.cjs `node --check` 报语法错（未闭合括号）

**已修复 3 处**（历史）：L138 path.join 补右括号、L215 regex 补右括号、L247 Promise 构造器收尾删多余 `;`。若再出现可执行：
```bash
node --check scripts/desktop/launcher.cjs
node --check scripts/desktop/prepare-runtime.cjs
node --check scripts/desktop/pack-mac.cjs
```

### ❌ 6.4 启动 .app 立刻崩：`ERR_MODULE_NOT_FOUND: Cannot find module 'reflect-metadata' / 'onnxruntime-common'`

**原因**：早期方案直接 copy apps/api/dist，没带 node_modules；或者 sql.js/onnxruntime-node 的 transitive deps 未复制完整。

**修复（已内建）**：
- prepare-runtime 用 `@vercel/ncc` 把 Nest 打成单文件；
- 外部化 sql.js / onnxruntime 等包，**递归复制其 package.json.dependencies**（pnpm store fallback 扫 `.pnpm/<name>@<ver>` 前缀）；
- 如果还缺，在 prepare-runtime.cjs `externals` 数组里加包名即可。

### ❌ 6.5 启动 .app 立刻崩：`EPERM: mkdir '~/Library/Application Support/AirTone Studio'`

**原因**：CI 沙箱没有 `~/Library` 写入权限。

**绕过**：
```bash
AIRTONE_WORKSPACE_ROOT=/tmp/airtone-smoke LAUNCHED_IN_TERMINAL=1 ./AirTone\ Studio --no-open
```
真实 Mac 用户机器不会出现；默认目录就是用户级。

### ❌ 6.6 Mac 启动："`Terminal` 遇到一个错误：发生权限违例。(-10004)"

**原因**：launcher.cjs Darwin 分支在非 TTY 下，想用 AppleScript 让 Terminal.app 重新拉起自己，但 Automation 权限被拒。

**绕过**：命令行调用时加 `LAUNCHED_IN_TERMINAL=1` 跳过该分支（已在 3.5 验收命令、CI 冒烟中内置）。

### ❌ 6.7 Mac 启动："无法打开"，提示不明开发者

**修复（任选 1）**：
1. 右键 `.app` → 打开（仅首次）
2. xattr 全局移除隔离标记：
   ```bash
   xattr -dr com.apple.quarantine "/Applications/AirTone Studio.app"
   ```

### ❌ 6.8 Demucs 模型找不到（启动任务日志 DEMUCS_MODEL_PATH empty）

**排查**：
```bash
# 1. 看 prepare-runtime 输出是否包含 [prepare-runtime] copied model: htdemucs.onnx
ls -la release/runtime/models/htdemucs.onnx   # 应该 ~301MB，2026/9/6 23:10 修改时间

# 2. 检查 vendor 源
ls -la scripts/desktop/vendor/model/htdemucs.onnx
```
缺失就把 htdemucs.onnx 丢到上述 2 个目录任意一个，重新 `pnpm desktop:prepare-runtime`。

### ❌ 6.9 ffmpeg/ffprobe 二进制缺失（fluent-ffmpeg 报 "ffmpeg cannot be found"）

**排查**：
```bash
ls -la release/runtime/bin/
```
Mac 上 bootstrap-vendor 找不到时会 fallback 到系统 PATH；Win 上**必须手动放** `vendor/ffmpeg-win-x64/ffmpeg.exe`。

### ❌ 6.10 任务卡在 queued 不执行（上传音频后前端轮询正常，但任务一直不跑）

**现象**：任务列表能看到任务，`status=queued`、`started_at` 为空，长时间无进度、无 `[XxxProcessor]` 日志。

**原因**：BullMQ 5.x 的 Worker 依赖 Redis 的 `BZPOPMIN` 阻塞命令来消费任务，而桌面版 `BULLMQ_MODE=memory` 用的是 `ioredis-mock`，不支持阻塞语义。结果是任务能入队（`queue.add` 正常）但 Worker 永远取不到任务。

**修复（已内建）**：`memory` 模式下的任务消费不再走 BullMQ Worker，改由 [memory-runner.ts](file:///Users/jamesxia/workplace/airtone-studio/apps/api/src/modules/queue/memory-runner.ts) 在进程内直接调用对应 Processor 的 `process()`（`setImmediate` 异步执行）。任务状态流转与进度推送仍由 `BaseDspProcessor.runJob` 完成。`redis` 模式（服务器部署）保持 BullMQ Worker 不变。

---

## 7. 生产发布 checklist（建议）

出正式版本前，按下面清单逐项过：

- [ ] 版本号更新：`package.json version` → `pack-mac.cjs generateInfoPlist CFBundleShortVersionString` / pack-win.cjs rcedit 参数
- [ ] Mac：Apple Developer ID 替换 ad-hoc 签名；公证 `xcrun notarytool submit` + `stapler staple`
- [ ] Win：购买代码签名证书，signtool 签 exe；或提交微软 Store 做 EV 签名
- [ ] Changelog 写入 release 说明；zip 额外校验 sha256：
  ```bash
  shasum -a 256 release/AirTone-Studio-*.zip
  ```
- [ ] 最终产物本机 + 干净虚拟机各启动一次，跑本手册 3.5 三条 curl

---

## 8. 核心参考文件清单（跳转链接）

| 文件 | 作用 |
|---|---|
| [AirTone-Studio-Desktop-Packaging-Proposal-v1.0.md](file:///Users/jamesxia/workplace/airtone-studio/docs/AirTone-Studio-Desktop-Packaging-Proposal-v1.0.md) | 桌面打包原始设计提案（6 决策项 / 架构对比 / 原理解释） |
| [package.json L11-L40](file:///Users/jamesxia/workplace/airtone-studio/package.json#L11-L40) | 5 条 desktop:* 一键脚本 + 6 个根级 devDeps（pkg/express/http-proxy-*/rcedit/ncc） |
| [launcher.cjs](file:///Users/jamesxia/workplace/airtone-studio/scripts/desktop/launcher.cjs) | 桌面版主入口；Express + 反代 + Nest 子进程 |
| [prepare-runtime.cjs L83-L255](file:///Users/jamesxia/workplace/airtone-studio/scripts/desktop/prepare-runtime.cjs#L83-L255) | 关键：`resolvePkgDir` pnpm store fallback + `bundleApiDistWithNcc` ncc + 递归 transitive dep 复制 |
| [bootstrap-vendor.cjs](file:///Users/jamesxia/workplace/airtone-studio/scripts/desktop/bootstrap-vendor.cjs) | 物料收集（ffmpeg/ffprobe + htdemucs.onnx） |
| [pack-mac.cjs](file:///Users/jamesxia/workplace/airtone-studio/scripts/desktop/pack-mac.cjs) | Mac 流水线（pkg + .app 组装 + codesign + zip） |
| [pack-win.cjs](file:///Users/jamesxia/workplace/airtone-studio/scripts/desktop/pack-win.cjs) | Win 流水线（pkg + rcedit） |
| [patch-deps.cjs L110-L181](file:///Users/jamesxia/workplace/airtone-studio/scripts/patch-deps.cjs#L110-L181) | postinstall 注入 fengari nil guard（找不到 fengari 静默 return，不再误导日志） |
