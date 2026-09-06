# AirTone Studio · License Keygen Web 端方案 v1.0

> 文档日期：20260907
> 状态：待确认 → 开发
> 关联：tools/license-keygen/cli.mjs（现有 CLI 核心逻辑）
> 部署模式：本地内网部署（监听 0.0.0.0:4004），信任办公网范围 + 访问口令双重保障

---

## 一、产品方案

### 1.1 目标用户与核心诉求

| 角色 | 核心诉求 |
|---|---|
| **运营同学** | 不用记命令、不用开终端、不用手改 PEM 路径；内网任意办公机打开浏览器 → 粘贴机器码 → 点按钮 → 出激活码，复制就能发 |
| **技术维护者** | 私钥仍安全存储在部署机本地磁盘（不进数据库、不上传、不外泄）；Web 服务仅在**可信办公内网**暴露；复用 CLI 核心加密逻辑，不引入新依赖；非授权人员即使在内网也因无访问口令无法签发 Key |

### 1.2 端口规划

| 端口 | 用途 | 说明 |
|---|---|---|
| **4004** | HTTP 服务 | 主 Web 界面 + REST API，运营同学日常使用；**监听 0.0.0.0**（内网任意 IP 可达） |
| **4005** | 预留 HTTPS | 未来如需自签证书 + 内网域名启用，可跳过 v1.0 |

### 1.3 功能模块（v1.0 MVP）

#### 🎯 模块 A：激活码签发（日常 99% 使用场景）

- **访问口令输入**：首次进入页面必须先输入启动时下发的 `ACCESS_TOKEN`（或启动时随机生成的一次性密码），正确后才能看到签发界面；错误 3 次后该来源 IP 临时拉黑 5 分钟
- **输入框**：粘贴用户发来的机器码（支持带横杠/不带横杠/小写，自动规范化）
- **私钥状态检测**：自动检测 `~/.airtone/license-keygen-private.pem` 是否存在，不存在则醒目提示并引导"上传/选择 PEM 文件"
- **签发按钮**：点击后调用 `issueLicenseKey()`，1 秒内出结果
- **结果展示**：
  - ✅ 机器码（格式化显示，供运营确认没粘错）
  - ✅ 签发时间
  - ✅ **激活码·分段显示版**（大字号、带「一键复制」按钮）
  - ✅ **激活码·紧凑版**（小字号、带「一键复制」按钮）
- **历史记录（服务端内存，重启清）**：本次服务启动后签发过的记录（最多 200 条），方便"刚发了又找不着"回查

#### 🔧 模块 B：密钥工具（首次部署 / 运维用；**仅限部署机本机 127.0.0.1 可访问**，入口隐藏给非本机；进入需再次输入访问口令）

> 🔒 **访问权限红线**：模块 B 下所有功能，**必须同时满足 3 条**才会显示 / 可调用：
> ① 客户端来源 IP = `127.0.0.1`（或 `::1`）
> ② ACCESS_TOKEN 鉴权通过
> ③ 高风险操作（生成密钥对 / 上传 PEM / 下载审计 CSV）再次输入访问口令重校验
>
> 内网其他运营机器即使有访问口令，也**看不到「密钥工具」Tab**，后端模块 B 接口对非 127.0.0.1 一律返回 `403 FORBIDDEN (LOCALHOST_ONLY)`。

| 子功能 | 说明 |
|---|---|
| **B1 检测私钥状态** | 显示：私钥文件路径、是否存在、文件权限、最近修改时间；一键复制公钥 Hex（如果能从备份 txt 读到） |
| **B2 生成新密钥对**（一生一次，红色警告按钮 + 三次确认弹窗） | 调用 `generateKeypair()` → 下载 `密钥对-正式生成-YYYYMMDD-HHMMSS.txt` + 自动写入 `~/.airtone/license-keygen-private.pem`（权限 600）+ 同时弹出"请立刻打印备份！"的强制弹窗（点 3 次"我知道了"才关闭） |
| **B3 公钥 Hex → TypeScript 数组** | 读取最近备份 txt，输出 `const LICENSE_ED25519_PUBLIC_KEY_HEX_PARTS = ["a","b",...];` 一键复制 |
| **B4 闭环自测** | 本机机器码 → 签发 → verify → 显示 🎉 通过 / ❌ 失败 |
| **B5 上传私钥 PEM**（迁移场景） | 选择本地 PEM 文件 → 写入 `~/.airtone/license-keygen-private.pem`（chmod 600） |

#### 🔍 模块 C：激活码校验（客服排查用）

- 输入：激活码 + 用户机器码 + 公钥 Hex（公钥 Hex 自动从最近备份 txt 预填）
- 输出：`ok: true/false` + 具体 `reason`（中文翻译对照表，如 `MACHINE_MISMATCH` → "❌ 机器码不匹配：该激活码绑定的不是这台电脑"）

#### 🔐 模块 D：访问鉴权（内网部署的必要补充）

- **启动时访问口令（ACCESS_TOKEN）**：
  - 优先读取环境变量 `LICENSE_WEB_ACCESS_TOKEN`；未设置则**启动时自动生成 16 位随机密码**，打印在终端日志里（运营截图 / 拷贝下来发给其他运营同事）
  - 前端输入正确口令后，写入 `localStorage`，30 天内免输
- **内网 IP 白名单（默认关，可配置）**：
  - 启动参数 `--allow-subnet 192.168.1.0/24,10.0.0.0/8` 可仅允许指定网段访问；不配置时默认全内网可访问（但仍需 ACCESS_TOKEN）
- **错误次数 & 临时拉黑**：
  - 同一来源 IP，口令错误 ≥ 3 次 → 拒绝该 IP 所有请求 5 分钟，审计日志追加「口令错误拉黑」记录
- **Referer / Origin 校验**：
  - 仅接受 Referer / Origin 为以下之一：
    - `http://127.0.0.1:4004`
    - `http://localhost:4004`
    - `http://<内网IP>:4004`（如 `http://192.168.1.100:4004`，服务启动时自动探测本机所有内网 IPv4 加入白名单）

### 1.4 安全设计（红线，不可逾越）

| 规则 | 实现方式 |
|---|---|
| 🔴 **私钥永远不通过 HTTP 响应返回前端** | 后端只返回 `私钥存在状态：是/否 + 文件路径`，绝不返回 PEM 内容；私钥 PEM 仅存在于部署机 `~/.airtone/` 目录 |
| 🔴 **仅内网监听 + ACCESS_TOKEN 双保险** | HTTP Server `listen(4004, '0.0.0.0')`；**但**所有 `/api/*` 请求必须带正确 `Authorization: Bearer <ACCESS_TOKEN>` Header（或等价 Cookie），否则直接 401 |
| 🔴 **不引入第三方 Web 框架**（零依赖） | 用 Node.js 原生 `http.createServer` + 静态文件服务，避免 express 等有历史漏洞的依赖（因为这个服务有私钥访问权限，攻击面越小越好） |
| 🔴 **CSRF 防护** | 所有写操作（签发/生成密钥对/上传私钥）必须带 `X-Requested-With: XMLHttpRequest` Header + Referer 命中上述内网白名单 |
| 🔴 **签发操作二次确认** | 点"签发"后弹确认框显示机器码，运营确认是这台再点"确认签发" |
| � **模块 B（密钥工具）仅限本机 127.0.0.1** | 模块 B 涉及的所有接口（生成密钥对 / 下载备份 / 公钥格式化 / 自测 / 上传 PEM / 下载审计 CSV）**后端强制校验来源 IP = 127.0.0.1 或 ::1**，非本机一律返回 403；前端 `/api/status` 返回 `canAccessKeyTools: true/false`，非本机直接隐藏「密钥工具」Tab |
| � **审计日志**（落盘 ~/.airtone/history/） | 每次签发写一行 CSV：时间戳、**真实来源内网 IP**、机器码、激活码尾号 8 位、操作者 OS 用户名、浏览器 UA、口令校验结果、操作结果；模块 B 操作额外记录 `localhost_only_blocked` 拒绝原因 |
| 🟡 **启动日志安全提示** | 启动时终端打印「⚠️ 本服务已监听 0.0.0.0:4004，全内网可达；请确保部署在可信办公网，勿暴露公网；访问口令：XXXX-XXXX-XXXX」，**访问口令仅在启动时打印一次，不存文件** |
| 🟡 **操作频控** | 同一来源 IP 签发 ≤ 10 次/分钟，超限返回 429；防止脚本批量刷 Key |

### 1.5 UI 风格

- 遵循您的偏好：**工业极简风（Sony Industrial）**，强调色 **琥珀金 #f59e0b**
- 背景：深灰 `#111827`，卡片：`#1f2937`，字体：系统默认等宽字体 + San Francisco
- 激活码结果区用琥珀金大框框起来，"一键复制"按钮是琥珀金主色
- 访问口令输入页：全屏居中 + 公司 logo + 琥珀金输入框，提示「找部署同学要访问口令」

---

## 二、开发方案

### 2.1 目录结构（放在 `tools/license-keygen-web/`，**完全独立于 monorepo**）

```
tools/license-keygen-web/
├── start.mjs                  # 启动入口
│                              #   环境变量 LICENSE_WEB_ACCESS_TOKEN 可预设口令；
│                              #   参数 --allow-subnet 192.168.1.0/24 可限制网段；
│                              #   示例：LICENSE_WEB_ACCESS_TOKEN=abc123 node tools/license-keygen-web/start.mjs
├── server.mjs                 # 原生 http.createServer：路由分发 + 静态服务 + API
│                              #   内置：ACCESS_TOKEN 鉴权 / 内网 Referer 校验 / IP 临时拉黑 / 频控 / 审计
├── license-core.mjs           # 从 cli.mjs 抽出的纯函数模块（与 apps/* 无依赖，字节级复用）
├── audit-csv.mjs              # 审计日志 CSV 落盘
├── web/                       # 纯静态前端（零打包工具，直接浏览器跑）
│   ├── index.html             # 单页应用：访问口令页 + 3 个 Tab 切换（签发 / 校验 / 密钥工具）
│   ├── styles.css             # 工业极简风 CSS
│   └── app.js                 # 原生 JS（不引入 React/Vue，避免构建）
├── README.md                  # 运营傻瓜启动手册 + 内网访问说明
├── 启动-双击运行.bat           # Windows：双击 → 启动服务 + 打印访问口令 + 开浏览器到内网地址
└── 启动-双击运行.command       # macOS：双击 → 启动服务 + 打印访问口令 + 开浏览器到内网地址
```

### 2.2 核心依赖（**零 npm 依赖，纯 Node.js 原生**）

```
仅用 Node.js 内置模块：
  - crypto      (Ed25519, HMAC-SHA256, SHA256, 随机 ACCESS_TOKEN 生成)
  - http        (原生 HTTP Server)
  - fs / path   (文件读写)
  - os          (跨平台路径、主机信息、内网 IP 探测)
  - url         (URL 解析)
```

> **为什么不引入 Express / Vite / React？**
> 因为这个服务有权限读私钥，每多一个第三方依赖就是一个攻击面。用原生模块 + 纯静态 HTML/JS，安全审计代码量 < 1500 行，部署机装了 Node.js LTS 就能跑，不需要 `pnpm install`，和 monorepo 完全解耦。

### 2.3 REST API 设计（全部走 `application/json`；所有请求须带 `Authorization: Bearer <ACCESS_TOKEN>`）

> 🔒 **API 分级访问权限**：
> - 🟢 **内网通用（内网 IP + TOKEN 即可）**：`/api/auth/*`、`/api/status`、`/api/issue`、`/api/verify`、`/api/history/recent`
> - 🔴 **仅限本机 127.0.0.1（必须来源 IP = 127.0.0.1 / ::1 + TOKEN）**：`/api/keypair/*`、`/api/self-test`、`/api/pem/upload`、`/api/audit/today-csv`
>   非本机调用上述接口 → 统一返回 `403 {"ok":false,"error":"LOCALHOST_ONLY","detail":"该接口仅限部署机本机 127.0.0.1 访问"}`

| Method | Path | 权限 | 说明 | 入参 | 出参（成功） |
|---|---|---|---|---|---|
| POST | `/api/auth/login` | 🟢 内网 | 口令鉴权（获取 Cookie 方式） | `{ token: "XXXX-XXXX" }` | `{ ok: true, issued: ISO, expires: ISO }`（同时写 HttpOnly Cookie） |
| GET | `/api/status` | 🟢 内网 | 私钥状态 + 公钥 Hex（用于预填）+ 本机权限位 | — | `{ hasPrivateKey:true, pemPath:"~/.airtone/...", publicKeyHex?:"64hex", latestBackupTxt?:"密钥对-*.txt", deployIps:["192.168.1.100","10.0.0.5"], canAccessKeyTools: true/false }`（`canAccessKeyTools` 由后端根据当前请求来源 IP 是否是 127.0.0.1 返回；前端据此决定是否显示「密钥工具」Tab） |
| POST | `/api/issue` | 🟢 内网 | **签发激活码**（二次确认后调用） | `{ machineId: "A1B2...K1L2", confirm: true }` | `{ machineIdDisplay, issueAt, licenseKey, licenseKeyDisplay }` |
| POST | `/api/verify` | 🟢 内网 | 校验激活码 | `{ licenseKey, machineId, publicKeyHex }` | `{ ok, reason, reasonCn, payload? }` |
| POST | `/api/keypair/generate` | 🔴 本机 | **生成新密钥对**（一生一次，需额外 ACCESS_TOKEN 重校验） | `{ confirmStep1:true, confirmStep2:true, confirmPrint:true, adminTokenRecheck:"XXXX" }` | `{ publicKeyHex, backupTxtDownloadUrl: "/api/keypair/download/xxx.txt", pemWritten: true }` |
| GET  | `/api/keypair/download/:filename` | 🔴 本机 | 下载刚生成的 txt 备份（一次性，下载后服务端删除内存副本） | — | 文件流 |
| GET  | `/api/keypair/format-ts` | 🔴 本机 | 公钥 → TypeScript 数组 | `?hex=64hex` | `{ tsCode: "const PARTS = [...];" }` |
| POST | `/api/self-test` | 🔴 本机 | 闭环自测 | — | `{ machineId, issueOk, verifyOk, allOk, logLines[] }` |
| POST | `/api/pem/upload` | 🔴 本机 | 迁移上传 PEM（multipart/form-data，需额外 ACCESS_TOKEN 重校验） | file field + adminTokenRecheck | `{ ok, pemWritten, chmodOk }` |
| GET  | `/api/history/recent` | 🟢 内网 | 本次启动后内存中的签发历史（最多 200 条） | — | `[{ ts, sourceIp, machineIdDisplay, licenseKeyTail8, uaTail }]` |
| GET  | `/api/audit/today-csv` | 🔴 本机 | 下载今日审计 CSV（密钥工具菜单里，需额外 ACCESS_TOKEN 重校验） | `?recheck=XXXX` | 文件流 |

### 2.4 `license-core.mjs` 复用策略

- 直接把 `cli.mjs` 中的以下纯函数搬到 `license-core.mjs`（**完全不改逻辑，保持字节级一致**，确保和 `apps/api/src/shared/license.ts` 对齐）：
  - `SALT_PARTS`, `HMAC_SECRET_PARTS`, `LICENSE_MAGIC`, `LICENSE_WRAP_BYTE`, `LICENSE_VERSION`, `LICENSE_KEY_PREFIX`
  - `normalizeMachineId`, `formatMachineDisplay`, `computeMachineIdPayloadHash`
  - `base32Encode`, `base32Decode`
  - `buildPayload`, `parsePayload`
  - `generateKeypair`, `extractRawEd25519FromSpki`, `extractRawEd25519FromPkcs8`, `publicKeyHexToKeyObject`, `privateKeyPemToKeyObject`
  - `issueLicenseKey`, `verifyLicenseKey`, `formatLicenseKeyDisplay`
  - `computeMachineId`（模块 B4 自测用）
- 原 `cli.mjs` 改为：
  ```js
  import * as core from "./license-core.mjs";
  export * from "./license-core.mjs";
  // 保留原 CLI 入口 main() 函数（调用 core.*）
  ```
  **保证现有 CLI 01/02/03 脚本 100% 兼容，不做破坏性改动**；CLI 和 Web 共用同一套核心函数。

### 2.5 审计日志 CSV 格式（落盘 `~/.airtone/history/license-issue-YYYYMMDD.csv`）

| 列 | 说明 |
|---|---|
| `issue_at_unix` | 签发时间戳（秒） |
| `issue_at_iso` | ISO 时间字符串 |
| `source_ip` | **真实来源内网 IP**（如 `192.168.1.52`，不再是永远 127.0.0.1） |
| `operator_os_user_at_deploy` | 部署机的 OS 用户名（即运行这个服务的系统账户） |
| `ua` | 浏览器 User-Agent |
| `action` | 操作类型：`issue` / `keypair_generate` / `pem_upload` / `auth_fail_blacklist` / `rate_limit` |
| `machine_id_normalized` | 24 位大写机器码（仅 issue 时有） |
| `machine_id_display` | 格式化显示版（仅 issue 时有） |
| `license_key_tail_8` | 激活码最后 8 位（仅 issue 时有；**不记完整激活码**，万一 CSV 泄露也不会直接被盗用） |
| `version` | License version（总是 1） |
| `result` | 操作结果：`success` / `fail` / `rate_limited` / `auth_fail` / `blacklisted` |
| `fail_reason` | 失败原因（失败时填写；如 `MACHINE_ID_BAD_FORMAT`、`TOKEN_MISMATCH`、`CSRF_REFERER` 等） |

### 2.6 启动与运维

| 平台 | 启动方式 |
|---|---|
| **macOS（部署 & 日常）** | 双击 `tools/license-keygen-web/启动-双击运行.command` → 终端打印「访问地址 http://192.168.X.X:4004 + http://10.X.X.X:4004」「访问口令 XXXX-XXXX-XXXX」→ 自动开浏览器 |
| **Windows（部署 & 日常）** | 双击 `tools/license-keygen-web/启动-双击运行.bat` → 同上 |
| **终端启动（自定义口令 / 网段）** | `LICENSE_WEB_ACCESS_TOKEN=MySecretPassword node tools/license-keygen-web/start.mjs --allow-subnet 192.168.1.0/24,10.0.0.0/8` |
| **停止服务** | 关闭终端窗口，或 ⌃Ctrl + C |
| **其他运营同事访问** | 部署机终端打印的「内网 IP:4004」用浏览器打开 → 输入部署同学发的访问口令即可开始签发 |

### 2.7 验收 Checklist

- [ ] 原 CLI 01/02/03 脚本 + `cli.mjs --issue/--verify` **全部跑通，和重构前输出字节级一致**
- [ ] 部署机 `127.0.0.1:4004` + 内网 IP（如 `192.168.X.X:4004`）均能访问；但**公网 IP:4004 不可达（路由器 / 防火墙确认未做端口映射）**
- [ ] 不带 `Authorization: Bearer <TOKEN>` 或 TOKEN 错误 → 所有 `/api/*` 返回 401；同一 IP 错 3 次 → 5 分钟 403
- [ ] **模块 B（密钥工具）本机权限隔离验证**：
  - [ ] 部署机本机（127.0.0.1）打开 → `/api/status.canAccessKeyTools = true` → Tab 正常显示；调用 `/api/keypair/format-ts` → 200
  - [ ] 内网其他机器（如 192.168.1.52）打开 → `/api/status.canAccessKeyTools = false` → **前端看不到「密钥工具」Tab**；手动 curl `/api/keypair/*`、`/api/self-test`、`/api/pem/upload`、`/api/audit/today-csv` → 统一返回 403 `LOCALHOST_ONLY`
- [ ] 用 Chrome DevTools 搜所有 HTTP Response，**找不到 "BEGIN PRIVATE KEY" 或任何 64 位私钥片段**
- [ ] 激活码签发：内网另一台机器打开页面 → 输对 TOKEN → 粘贴 CLI 示例机器码 → Web 端签发 → 用 CLI `--verify` 验证 `ok:true`
- [ ] 生成新密钥对功能：~/.airtone/ 下有新 txt + pem，pem 权限 600；下载的 txt 内容与 CLI 01 脚本格式一致
- [ ] 闭环自测 B4：刚生成的新密钥对，Web 端点自测显示 🎉 通过
- [ ] 审计 CSV：每签发一次，当天 CSV 追加一行；`source_ip` 为真实客户端内网 IP；`license_key_tail_8` 正确，完整激活码不在 CSV 中；非本机调用模块 B 接口时 CSV 追加 `localhost_only_blocked` 失败记录
- [ ] 频控：同一 IP 快速签发 11 次 → 第 11 次返回 429，5 分钟后恢复
- [ ] 没有执行任何 `pnpm install` / `npm install`，零依赖

---

## 三、不做的事（v1.0 明确砍掉，防止 scope 膨胀）

- ❌ **不做用户系统 / 多角色权限**：只有一个「访问口令」统一鉴权；未来要区分管理员 / 运营再升级（内网小团队场景已够用）
- ❌ **不做多运营协同冲突**：多运营同时签发各自的请求即可，CSV 审计天然可追溯；不做"运营账户/密码/登录记录"系统
- ❌ **不做数据库**：所有状态要么在内存（重启清）要么在 CSV / PEM 文件
- ❌ **不做 HTTPS（4005）**：v1.0 仅内网 HTTP；如果未来要跨城市 / VPN 不稳定再上自签证书
- ❌ **不接 monorepo 构建链**：独立目录，独立启动，开发改代码不需要 pnpm build 任何东西
- ❌ **不做 React / Vite**：纯静态 HTML + 原生 JS，保证零构建工具依赖
