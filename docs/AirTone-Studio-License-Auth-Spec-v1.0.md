# AirTone Studio · 授权激活方案 v1.0
**Status**: DRAFT · 待 Melosian 确认后进入开发阶段
**Date**: 2026-09-05
**Owner**: Melosian Creation · IMERL NETWORK LIMITED

---

## 0. 决策记录

> 本文件记录与实施前需确认的三条决策（**全部确认通过，进入开发**）：

- [x] **D1 · 算法选型**：机器码 SHA-256（hostname+platform+mac+mem+cpu+homedir+AIR_MELOSIAN_SALT_v1）+ 盐值运行时拼接；授权 Key 采用 Ed25519 签名 + BASE32 6 段 ATSK 前缀，永久免费（预留 version=2 时扩展过期时间）
- [x] **D2 · 试用起始日策略**：首次调用 `GET /api/license/info` 时写 setting_kv `trial_started_at = now`，安装没开不算占用试用天；`trial_started_at + 14d` 到期
- [x] **D3 · 后端兜底保护**：`base-dsp.processor.ts` 中 license=EXPIRED 时拒绝所有 DSP 任务并返回 402

---

## 1. 产品方案

### 1.1 授权状态机

| 状态 | 触发条件 | 功能限制 | UI 提示 |
|---|---|---|---|
| **TRIAL（试用 14 天）** | 首次运行无激活 Key | ✅ 可进入工作区 / 可处理音频 | 顶部琥珀色横幅：「您有 X 天免费试用，请加入官方微信社群获取长期激活码」+ 【加入社群】【输入激活码】按钮 |
| **EXPIRED（试用过期）** | `trial_started_at + 14d < now` 且无有效 Key | ❌ DSP 提交按钮 disabled；API processor 拒绝；仅可访问 Activation / Settings / About | 全屏红色半遮罩：「试用已到期，加入微信社群凭机器码领取永久免费激活码」→ 自动跳 /activation |
| **ACTIVATED（已激活）** | 输入有效 Key 签名校验通过 + machineId 匹配 | ✅ 全部功能开放，永久无时间限制 | 横幅隐藏；侧边底部 chip = PERPETUAL（绿） |
| **INVALID（Key 非法）** | Key decode 成功但签名不通过 / machineId mismatch | 等同 EXPIRED，激活输入框下方红色错误提示 | 提示：「激活码无效或与本机不匹配，请核对机器码重新申请」|

### 1.2 机器码生成策略（Machine ID）

**算法（纯 TS，Node `os` + `crypto`）**：

```
MachineId =
  SHA-256(
    os.hostname()
    + "|" + os.platform() + os.arch()
    + "|" + first-non-loopback-mac
    + "|" + os.totalmem()
    + "|" + os.cpus()[0].model + "|" + os.cpus().length
    + "|" + os.homedir() + "|" + os.userInfo().username
    + "|" + RUNTIME_SALT            # 运行时拼接，代码中不保留明文全字串常量
  )
  .toUpperCase().slice(0, 24)
```

**呈现格式**：`XXXX-XXXX-XXXX-XXXX-XXXX-XXXX（6 段 24 位大写 HEX）

**安全增强 A**：盐值不在源码中作为单一字符串常量，改为运行时字符数组 `.join("")` 避免 DevTools 全局字符串搜中直接命中。

**安全增强 B**：Key payload 内嵌的 `machineIdHash(8B)` 改为 **HMAC-SHA256(MACHINE_ID_HMAC_SECRET, machineId) 而非纯 SHA-256(machineId)，抬高用户伪造跨机 hash 的逆向门槛。

### 1.3 离线激活 Key 设计（License Key = ATSK-*）

**Ed25519 非对称签名（Node `node:crypto，零三方依赖）

| 项 | 内容 |
|---|---|
| 私钥（仅 keygen 工具持 | Ed25519 seed，保存在运营同事本地 `~/.airtone/license-keygen-private.pem`，不进 repo，不进二进制 |
| 公钥（硬编码前后端）| 32 Byte Ed25519 public key |
| 用户可见 Key 格式 | `BASE32(MAGIC_BYTE_0x5A + PAYLOAD(15B) + SIGNATURE(64B))` → ATSK 前缀 + 6 段 ~60 字符 |
| PAYLOAD(15 字节) | `magic(2B=0x4154) + version(1B=1) + issueAt(4B unix) + machineIdHash(8B HMAC-SHA256 sliced)` |
| 客户端校验规则 | 1) BASE32 解码；2) magic == 0x4154；3) version 合法；4) machineIdHash === HMAC(localMachineId)；5) `Ed25519_VERIFY(pub, payload, sig)；6) version=1 永不过期 |

### 1.4 激活流程（用户视角）

```
首次启动 → 顶栏琥珀色 sticky bar（TRIAL · 14d 倒计时）
        → 点击【获取激活码】→ /activation
/activation 三段式面板：
  ① 机器码（6 段，一键复制）
  ② 加入官方微信社群：
     · 展示二维码图（apps/web/public/assets/wechat-group-qr.png）
     · 文案：「加群 → 贴机器码 → 同事发放激活码」
  ③ 激活码输入框（6 段自动大写 / 自动跳焦 → 立即激活）
成功：写入 airtone.license → banner 隐藏 → toast 激活成功 → /dashboard
到期未激活：全屏红底 → EXPIRED → 自动跳转 /activation，API 端 402 拒绝任务提交
```

### 1.5 UI 呈现

| UI 件 | 位置 | TRIAL | EXPIRED | ACTIVATED |
|---|---|---|---|---|
| 顶部 44px sticky bar | AppLayout 顶栏上方 | 琥珀色倒计时 + 获取激活码 | 红底 + 立即激活 | 隐藏 |
| 侧边 chip 底部 chip | AppLayout 底部 | `TRIAL · X天 琥珀 | `EXPIRED` 红 | `PERPETUAL` 绿 |
| Activation 路由 | `/activation` 独立页 | 可访问 | 强制跳转此页 | 可访问 |
| Settings → 关于板块扩展 | Settings About card 底部 | 显示机器码 / 激活码末尾 6 位 / 立即重新激活 / 解绑授权并重启 | 同左 | 同左 |
| DSP submit 按钮 | 所有 Create 页 CTA | 启用 | 禁用 + 红色 tooltip | 启用 |
| processor 兜底拒绝（后端双重保险 | Mastering / AeroTone / Stem | 放行 | 402 友好错误 | 放行 |

---

## 2. 开发方案

### 2.1 改动边界（精准界定

**仅改 apps/api + apps/web，独立 tools/license-keygen，不碰业务模块代码

**不改动的模块**：packages/shared 暂不共享 DTO，除非需要前后端共享（建议不强制）

### 2.2 新增文件清单

| 分类 | 文件 | 说明 |
|---|---|---|
| **shared · optional · DTO（推荐在共享 | `packages/shared/src/license.dto.ts` | `LicenseStatus = 'trial' | 'expired' | 'activated'`；`LicenseInfoDto`（含 machine / trialDaysLeft / activatedAt / keyTail6）；`MACHINE_ID_REGEX` / `LICENSE_KEY_REGEX`（前后端共用 共享）|
| API 端 | `apps/api/src/shared/license.ts` | `getMachineId()`、公钥常量、`verifyLicense(key): boolean`、`readLicenseInfo()` 读写 setting_kv `license_key` / `trial_started_at` / `license_activated_at` |
| API Controller | `apps/api/src/modules/license/license.controller.ts` + `license.module.ts` | `GET /api/license/info`、`POST /api/license/activate`、`POST /api/license/revoke` |
| Web 常量 | `apps/web/src/constants/license.ts` | 公钥常量、TRIAL_DAYS=14、分段数、ATSK 前缀 |
| Web Hook | `apps/web/src/hooks/useLicense.tsx` | `useLicense()` 暴露 `{ info, loading, activate, revoke, refresh }` |
| Web 页面 | `apps/web/src/pages/Activation/index.tsx` | 激活面板三段式：机器码复制 + 二维码 + 6 段自动跳焦输入框 |
| Keygen 工具 **独立脚本** | `tools/license-keygen/cli.mjs` | 可独立运行（node 运行，不参与 monorepo 构建） |
| 静态资源 | `apps/web/public/assets/wechat-group-qr.png` | 占位图（待运营提供真实二维码）|

### 2.3 改动现有文件（surgical edit）

| 文件 | 改动 |
|---|---|
| `apps/web/src/App.tsx` | 新增 `<LicenseProvider>`（位于 `<EulaProvider>` 之后）；新增路由 `/activation`；若 EXPIRED 且 path≠`/activation` → `<Navigate replace to="/activation"`；顶栏 bar 与 `<LicenseBanner /> |
| `apps/web/src/components/layout/AppLayout.tsx` | 底部注入授权 chip（TRIAL/EXPIRED/PERPETUAL）；EXPIRED 时 children 半透明 mask + 跳转激活入口 |
| `apps/web/src/pages/Mastering/Create/index.tsx` 及 StemCreate CTA 条 | 若 state=EXPIRED 禁用；mastering submit disabled 并加提示 |
| `apps/web/src/pages/Settings/index.tsx About | About panel 底部扩展：授权状态 + 机器码复制 + 激活尾号 +【立即激活/解绑 |
| API app.module | 注册 `LicenseModule` |
| `apps/api/src/database/migrations/` 新增 1 条 setting_kv seed | 首次 license 三个 key 首次访问时 seed |
| `apps/api/src/modules/queue/base-dsp.processor.ts` | process() 开头：EXPIRED 抛错，防 HTTP 直调 API |

### 2.4 Keygen CLI 使用说明（给运营同事）

```bash
# ============ 一次性（只跑 1 次 =============
$ node tools/license-keygen/cli.mjs --generate-keypair
  → 输出 Public Key（贴进 apps/*/src/constants/license.ts 常量
  → 输出 Private Key（保存 ~/.airtone/license-keygen-private.pem，chmod 600）

# ============ 日常发 Key ============
$ node tools/license-keygen/cli.mjs \
    --issue A1B2-C3D4-E5F6-G7H8-I9J0-K1L2 \
    --private-key ~/.airtone/license-keygen-private.pem
  → 输出机器码 + 激活 Key: ATSK-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX
```

### 2.5 安全边界

| 攻击面 | 防御 |
|---|---|
| 用户 decode 机器码规则 | 接受（不可逆 Ed25519 防线没私钥无法签发 Key） |
| 用户篡改 localStorage license / setting_kv | 后端读 DB → verify 失败 → INVALID → EXPIRED |
| 回拨系统时间 | `now() - trial_started_at > 14d`（now 用服务器时间，前端仅展示，判断在 API）|
| 把 license 文件复制到另一台机器 | machineIdHash mismatch → verify 失败 |
| 替换客户端公钥绕过 | 是版权违规（EULA 禁止修改）；桌面签名 + 公证提高门槛 |
| 私钥泄露 | 是灾难（chmod 600 + 打印备份 + 仅运营同事接触 |

### 2.6 开发后验证 Checklist（QA/自测

- [ ] 首次启动 → banner = TRIAL 14d
- [ ] `/activation` → 机器码复制 OK
- [ ] keygen issue Key → 激活成功，侧栏 PERPETUAL / About 显示尾号
- [ ] mock trial_started_at 调到 15 天前 → EXPIRED，自动跳 `/activation`
- [ ] processor 拒绝任务（前端 CTA disabled + 后端 HTTP 调接口也 402）
- [ ] mismatch machine 的 Key 粘贴 → 红色错误 → 状态不变
- [ ] revoke 清本地 license → 回到 TRIAL day0 → 重新激活生效
- [ ] `pnpm typecheck` 全通过
- [ ] `pnpm build` 成功（含 keygen 工具不参与构建

---

## 3. 文件锚点链接（实施后更新 README）

文档将在实施完成后更新。

- 文档参考：README.md § 授权机制
- 代码入口：`tools/license-keygen/cli.mjs
