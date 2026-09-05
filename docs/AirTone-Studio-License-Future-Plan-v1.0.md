# AirTone Studio · 授权体系未来规划 v1.0

> **文档版本**：v1.0
> **编写日期**：2026-09-06
> **关联文档**：
>   - 《AirTone Studio 授权激活方案 v1.0》（`docs/AirTone-Studio-License-Auth-Spec-v1.0.md`）
>   - 《运营手册-激活码发放》（`tools/license-keygen/运营手册-激活码发放.md`）
>   - keygen 工具 README（`tools/license-keygen/README.md`）
>
> **定位**：本规划承接授权体系 v1.0 已经上线的"基础可用能力"，把用户（=运营/开发）当前口头提出的两个方向
>   —— **① 签发历史落盘 CSV + ② 飞书机器人自动回激活码**——细化为可落地的需求规格，
>   并加一排他之外、但明显后续会碰到的高频小优化，做成三档里程碑（P0 / P1 / P2），按序推进。

---

## 0. 基础能力已落地（现状回顾 · 未来规划的前置条件）

v1.0 已交付（typecheck 全绿 + 闭环自测通过）：

| 模块 | 说明 | 交付位置 |
| --- | --- | --- |
| 机器码（增强 A + B） | hostname+platform+mac+mem+cpu+homedir → SHA-256 → 24 位大写 hex（6 段）；runtime salt 增强 A；HMAC 8B hash 增强 B | [apps/api/src/shared/license.ts](file:///Users/jamesxia/workplace/airtone-studio/apps/api/src/shared/license.ts) · [cli.mjs](file:///Users/jamesxia/workplace/airtone-studio/tools/license-keygen/cli.mjs) |
| 离线 Ed25519 Key | ATSK 前缀 + BASE32（WRAP_BYTE 0x5A + 15B PAYLOAD + 64B SIGNATURE）→ 132 字符紧凑格式 | 同上 |
| D2 试用策略 | 首次 `GET /api/license/info` 才 seed trial_started_at；14 天后 expired | [apps/api/.../license.service.ts](file:///Users/jamesxia/workplace/airtone-studio/apps/api/src/modules/license/license.service.ts) |
| D3 处理器兜底 | 3 个 DSP processor 继承 BaseDspProcessor，runJob 首行 ensureDspLicensed → LicenseGateError 402 | [apps/api/.../base-dsp.processor.ts](file:///Users/jamesxia/workplace/airtone-studio/apps/api/src/modules/queue/base-dsp.processor.ts) |
| Web 三层拦截 | Banner + GateRedirect 白名单 + main 区遮罩 + DSP CTA disabled | App / AppLayout / MasteringCreate / StemCreate |
| 激活页 & 设置区 | 机器码复制 + 微信群二维码占位 + 粘贴整体识别 + 错误码中文 toast | Activation 页面 / Settings About Tab |
| 跨平台 keygen | 01/02/03 三步 Node 脚本 + Windows 双击 bat + Mac/Win/Linux README | tools/license-keygen/* |
| 运营手册 & 私钥管理 | FAQ + 错误码对照表 + 私钥紧急重置流程 | `tools/license-keygen/运营手册-激活码发放.md` |

**上面 8 项是下面所有规划的根基；所有新能力默认依赖已存在的 `cli.mjs`，不重复造轮子。**

---

## 1. 未来规划总览（里程碑 = 优先级 × 预估工作量）

| 档位 | 编号 | 能力 | 预估开发 | 对谁有价值 | 风险等级 |
| --- | --- | --- | --- | --- | --- |
| **P0（下一版本必做，3 天内可落地）** | P0-1 | **签发历史 CSV 自动落盘**（每一次 issue 都写一行，不重不漏） | 0.5 天 | 运营（查历史、查账、补激活码、迁移新电脑） | 🟢 低 |
|  P0 | P0-2 | **签发历史 CSV 去重 & 防并发**（同一机器码二次签发提示合并） | 0.5 天 | 运营（避免用户反复发两次重复激活码） | 🟢 低 |
|  P0 | P0-3 | **CSV 导入 / 合并**（换电脑拷多份 CSV 合并成一份） | 0.5 天 | 运营（多电脑协同、迁移私钥） | 🟢 低 |
| **P1（下版本建议做，1~2 周）** | P1-1 | **飞书机器人 Webhook · 主动回激活码**（运营在群里贴机器码 → 机器人自动私用消息回激活码，或群里只贴机器码尾号 + "已私发"） | 3 天 | 运营（不用守着终端，群里就能干活；避免复制粘贴漏发） | 🟡 中（涉及飞书鉴权 + 私钥安全） |
|  P1 | P1-2 | **飞书机器人 Webhook · 鉴权签名校验**（机器人 Webhook 请求必须带 AirTone 签名，防止外部人伪造请求刷激活码） | 1 天 | 全公司（防恶意刷 Key） | 🟡 中 |
|  P1 | P1-3 | **飞书机器人 · 查历史 & 撤销记录**（运营在群里 `/airtone-history A1B2-C3D4-…` 查这台机器的激活记录） | 1 天 | 运营 + 客服（FAQ 快速响应） | 🟢 低 |
|  P1 | P1-4 | **运营用管理看板**（内部页面：激活总数 / 日激活数 / 试用已到期提醒 / 微信群机器码最近 1h TOP 异常） | 3 天 | 运营 + 管理层看数据 | 🟡 中 |
| **P2（下一财季规划，有时间再做）** | P2-1 | **批量激活码生成 & 预发卡**（提前生成 1000 枚，CSV 导出，线下活动/合作赠送） | 1 天 | BD / 活动运营 | 🟡 中（预发卡有流失风险） |
|  P2 | P2-2 | **硬件绑定增强**（换主板 / 内存 / MAC 后，只要满足 ≥5 项匹配 + 原激活码 → 自动"迁移激活"，不需要运营重新发） | 2 天 | 客服（"我换了电脑还要重发激活码" 投诉 ↓） | 🔴 高（算法容易误判） |
|  P2 | P2-3 | **授权有效期分级**（除永久免费外，增加 7 天 / 30 天 / 1 年类型 Key，payload version = 2 标识） | 3 天 | 未来商业化（如果要做付费档位） | 🟡 中（需改 payload schema） |
|  P2 | P2-4 | **硬件安全模块 HSM**（私钥放到 YubiKey / AWS CloudHSM，不落地运营电脑本地磁盘） | 5 天 | 风控（电脑被盗 = 公章外泄，彻底杜绝） | 🔴 高（依赖新硬件 / 云资源预算） |

下面对每一项做需求细化（字段设计、接口、验收标准、风险与兜底）。

---

## 2. P0 详细设计（短期必做）

### 2.1 P0-1 · 签发历史 CSV 自动落盘

#### 2.1.1 设计目标
**运营的任何一次 `--issue`（包括 CLI 直接调用、Windows 双击菜单、未来飞书机器人内部调用），都自动把签发信息写入一份 CSV，且跨平台路径统一，任何终端都能找到。**

#### 2.1.2 存放路径（跨平台统一规范）

| 平台 | CSV 目录 | CSV 文件名 |
| --- | --- | --- |
| macOS   | `~/.airtone/history/` | `activation-history-v1.csv` |
| Windows | `%USERPROFILE%\.airtone\history\` | `activation-history-v1.csv` |
| Linux   | `~/.airtone/history/` | `activation-history-v1.csv` |

- 目录不存在时由脚本自动 `mkdir -p`。
- 目录权限：macOS/Linux `chmod 700`；Windows 直接继承父目录即可。
- 文件写入模式：**append 追加**，绝不为了省空间 truncate/覆盖。

#### 2.1.3 CSV 字段设计（UTF-8 无 BOM，逗号分隔，`"` 转义）

```csv
issue_ts,issue_id,operator,source,operator_uid,machine_id_raw,machine_id_normalized,machine_id_display,machine_id_hash_hex,license_key_compact,license_key_display,license_key_tail,payload_version,payload_issue_at,payload_issued_at_readable,payload_validity_type,payload_expires_at_unix,payload_expires_at_readable,signature_valid,notes,revoked_at,revoked_reason
2026-09-06T10:23:45.321Z,1757144625321-MID-a1b2c3d4,local:jamesxia,cli,-,A1B2-C3D4-E5F6-G7H8-I9J0-K1L2,A1B2C3D4E5F6G7H8I9J0K1L2,A1B2-C3D4-E5F6-G7H8-I9J0-K1L2,7f3a8e1c9d4b5e6a,ATSKK6…(132 chars),ATSKK-6K…(19段),X8J-K1L2,1,1757144625,2026-09-06 18:23:45 GMT+8,permanent,,,,永久免费激活,,-
```

字段解释（按列顺序）：

| 列名（英文） | 类型 | 说明 | 非空 |
| --- | --- | --- | --- |
| issue_ts | ISO 8601 UTC | 签发时间戳（后端 UTC，不依赖本地时区显示） | ✅ |
| issue_id | string | 唯一键，建议格式：`${issueAtMs}-MID-${machine_id_hash_hex 前 8 位}` | ✅ |
| operator | string | 是谁签发的。优先读取：`--operator CLI 参` > `$AIR_KEYGEN_OPERATOR 环境变量` > `"local:" + os.userInfo().username` | ✅ |
| source | enum(`cli` / `win-double-click` / `feishu-bot` / `feishu-card` / `csv-batch` / `admin-panel`) | 哪条入口触发（未来 P1/P2 全部覆盖） | ✅ |
| operator_uid | string | 飞书用户 ID 或 `-`；P1 上线飞书机器人后必填 | ✅（CLI 时填 `-`） |
| machine_id_raw | string | 用户发过来的原始机器码（6 段 / 连字符 / 空格都行，原样存） | ✅ |
| machine_id_normalized | 24 hex 大写 | normalizeMachineId() 之后标准机器码（唯一索引候选 1） | ✅ |
| machine_id_display | 6 段 29 字符 | 展示用格式（用户机器码在 UI 上长这样） | ✅ |
| machine_id_hash_hex | 16 hex | HMAC-8B hash（= payload 里的 machineIdHash，唯一索引候选 2，也是机器码匹配字段） | ✅ |
| license_key_compact | 132 chars | 用户粘贴也能通过的紧凑格式（无连字符） | ✅ |
| license_key_display | 19 段 | UI 展示用的 19 段（用户看起来舒服） | ✅ |
| license_key_tail | "XYZ6-ABCD" （末尾 2 段） | 顶栏 / 设置页显示的激活码尾号 | ✅ |
| payload_version | uint8 | 签发时用的 payload 版本（当前 v1.0 恒 = 1；P2-3 做有效期分级后 = 2） | ✅ |
| payload_issue_at | uint32 UNIX 秒 | payload 内的 issueAt 字段 | ✅ |
| payload_issued_at_readable | string YYYY-MM-DD HH:mm:ss z | 人能直接读的（按本地时区，方便 CSV 直接看） | ✅ |
| payload_validity_type | enum(`permanent` / `trial-extend` / `7d` / `30d` / `1y`) | P2-3 有效期分级后必填；当前 v1.0 恒 = permanent | ✅ |
| payload_expires_at_unix | uint32 or "" | P2-3 后才非空；到期时间戳 | P2 后必填 |
| payload_expires_at_readable | string or "" | 人能读的到期时间 | P2 后必填 |
| signature_valid | boolean (`true` / `false`) | 签发后立刻用配套公钥 verify 一次的结果，写 true/false 进 CSV，**防止 CSV 里有异常激活码被用户投诉时排查不出来** | ✅ |
| notes | string | 备注。支持 `--note "社群昵称=小明；合作赠送=是"` 等任意文案；默认空字符串 `""` | ✅（允许空） |
| revoked_at | ISO 8601 or "" | 撤销时间（P0-3 查历史时支持对 issue_id 加标记） | 默认 "" |
| revoked_reason | string or "" | 撤销原因（如"用户主动放弃 / 用户换了新机器码重新申请 / 发现是倒卖账号封号"） | 默认 "" |

#### 2.1.4 CLI 参数扩展

```bash
# 新增三个全局参数（对 --issue 生效，其他命令忽略）：
--log-csv                  # 本次签发写 CSV（默认开启，可加 --no-log-csv 临时关闭，极端调试用）
--operator "王小明（运营）"   # 谁在操作
--note "合作方赠送 / 来自xxx社群"  # 备注，自由文本
```

默认行为：**`--log-csv` 总是开启**，运营什么都不加就自动写；极端场景比如开发 test 用一次不想要 CSV，才加 `--no-log-csv`。

#### 2.1.5 防并发写锁（两台机器并发写入 CSV 不会损坏）

写 CSV 前：
1. 尝试创建同目录下临时锁文件 `activation-history-v1.csv.lock`（带 pid + 主机名）；
2. 创建失败（已存在）→ 自旋 sleep 100ms，最多等 15 秒；
3. 15 秒超时 → 给出明确提示：`❌ CSV 写入锁超时，上一个签发进程可能卡死。请先删除 <path>/.lock 再重试。上一个 lock 由 pid=xxx 在 host=yyy 创建于 zzz 。` → 把这次签发内容单独追加到 `activation-history-v1.pending-${pid}.csv` 兜底（防止发出去的激活码"消失在历史里"）；运营下次用 P0-3 导入时会自动导入 pending 文件。

写 CSV 后 flush + `fsyncSync`（跨平台）+ 释放锁（删除 lock）。

#### 2.1.6 验收标准

1. 同一台机器反复 `node cli.mjs --issue <同一 machineId>` → CSV 行数严格 = 调用次数，无丢失。
2. 同时在两个终端各 10 次并发 issue → 检查 CSV：行数 = 20，所有字段逗号不被破坏，无行内容被覆盖。
3. macOS / Windows（实机或虚拟机） / Linux 容器分别 issue 1 次 → 3 份 CSV 字段结构一致，可以用 P0-3 的"合并"直接合并到一份。
4. CSV 用 Excel / WPS / Numbers / Google Sheets 直接双击打开能正常分列，无 BOM 乱码。
5. 极端 lock 不释放场景（手动创建 .lock）→ 15 秒后提示正确，并成功写入 `.pending-pid.csv` 兜底。

---

### 2.2 P0-2 · CSV 去重 & 提示合并

#### 2.2.1 设计目标
**运营在同一台机器码上重复发激活码，不要默默多写一行，而是提示『这台机器 3 天前已经发过一次，尾号 XXXX；要（A）再发一枚新的 /（B）只把旧的这枚重新输出显示，不写入 /（C）写一行备注合并』。**

#### 2.2.2 去重规则
- 以 `machine_id_normalized` 为唯一键，在历史 CSV 中搜最近 180 天（可调）内有没有 `revoked_at == ""` 且 `signature_valid == true` 的行。
- 命中时 CLI 输出格式：

```
⚠️  检测到这台机器码在 2026-09-03 14:22 GMT+8 已经签发过一枚：
       签发人  ：王小明
       来源    ：feishu-bot · 社群「AirTone 用户交流群」
       尾号    ：X8JK-1L2Z
       当时备注：来自 @小明(飞书) 私发

请选择下一步（不输入默认 10 秒后自动 = a）：
 [a] 正常再发一枚新的激活码（写入新的一行 CSV，供对比用）
 [b] 不发新的，只把旧的这枚重新完整显示（方便复制给用户）
 [c] 这次不签发，只在旧那一行追加一条备注：[本次补充] "用户重复申请，客服回了旧激活码"
 [q] 取消
> _
```

- 飞书机器人里：默认自动走 `[b]`（避免无意义多写），并在群里 @ 运营"是否真的要再发一枚？点下面按钮确认"（P1 里的飞书卡片交互）。

#### 2.2.3 验收标准
1. 重复 issue 同一 machineId → 必弹提示；按 `b` 退出无新行写入；按 `a` 写入新行。
2. 按 `c` 时，原 CSV 行的 `notes` 字段追加内容，不改变其他字段。

---

### 2.3 P0-3 · CSV 导入 / 合并

#### 2.3.1 设计目标
- **运营换电脑**：旧电脑的 CSV 整个目录拷到新电脑 → 一键合并。
- **多台电脑同时发（比如两三个运营分工）**：A 电脑发 100 条，B 电脑发 80 条 → 合并后 180 条无重复（按 `issue_id` 去重；`issue_id` 冲突时比较 `issue_ts`，选时间戳最大的那条保留，另一条记 warn）。

#### 2.3.2 CLI 子命令新增 `csv`

```bash
# ① 把当前 CSV 导出成一份（带时间戳，发给新同事用）
node tools/license-keygen/cli.mjs csv --export ~/Desktop/airtone-activation-history-backup.zip
#   → zip 里含：
#     - history/activation-history-v1.csv
#     - history/pending-*.csv（存在就也打包）
#     - manifest.json（导出时间、本机 hostname、CSV 总行数、哈希 sha-256）

# ② 导入：把旧电脑 CSV 合并进本机
node tools/license-keygen/cli.mjs csv --import ~/旧电脑/activation-history-v1.csv
#   → 输出统计：
#     ✅ 成功合并：123 条
#     ⚠️  重复跳过（issue_id 相同）：12 条
#     ❌ 非法行（列数不对 / signature_valid=false）：2 条（写入 import-reject-${ts}.csv）
```

#### 2.3.3 验收标准
1. 同一 CSV import 两次 → 第二次 0 条新增，全部被当作重复跳过。
2. 手工改乱其中一行（比如 license_key_tail 多一位）→ 被判定非法，写入 reject 文件。
3. Windows 导出的 zip 在 macOS 上 `csv --import zip` 解包 + 合并成功。

---

## 3. P1 详细设计（1~2 周 · 飞书机器人 + 数据看板）

### 3.1 P1-1 · 飞书机器人 Webhook · 自动回激活码

#### 3.1.1 总体架构（一句话版）
> 运营在公司飞书内部群里「 @AirTone 机器人 · 机器码=A1B2-C3D4-…」→ 机器人后端服务（独立 Node 进程，和 API 端解耦，只读取私钥 + CSV 历史）做签名校验、机器码查重 → 在群里只公开发一条 **"已私发"** 的卡片消息，同时把 **带完整激活码的消息 1v1 私发给那位运营的飞书账号**（激活码完整 132 / 19 段绝不出现在公群聊天里，防群截图外泄倒卖）。

#### 3.1.2 机器人能力清单（v1.0）

| 能力 | 用户在飞书怎么说 / 点 | 机器人响应 |
| --- | --- | --- |
| 签发激活码 | `@AirTone 激活 A1B2-C3D4-E5F6-G7H8-I9J0-K1L2` 或 `@AirTone 签发 · 机器码=XXXX` | 群内发 **卡片 A**：只有机器码尾号 + "已私发" + 签发人；同时 1v1 **私聊**该运营用户 **卡片 B**：完整 19 段 + 紧凑复制框 + 尾号 + 签发时间 + 撤销按钮 |
| 机器码格式校验 | 用户机器码少一位 / 带中文 | 群内公开回：「机器码格式不对哦，请重新复制 UI 上 6 段那串（形如 AAAA-BBBB-CCCC-DDDD-EEEE-FFFF）。提示：在 AirTone Studio → 右上角设置 → 关于 → 机器码，点一键复制」 |
| 查询历史 | `/airtone-history A1B2-C3D4-E5F6-…` 或 `/airtone-history 尾号=K1L2` | 群内卡片：该机器码历史所有签发记录 + 是否撤销 |
| 撤销一枚激活码（= 标记 CSV 行 revoked，真正黑名单 P2 再做） | 运营在私聊卡片 B 里点「撤销这次发放」按钮 | 弹窗确认 → 运营填撤销原因 → 写 CSV 的 `revoked_at` `revoked_reason` |
| 帮助 | `@AirTone help` 或 `/airtone-help` | 飞书卡片版《运营手册》摘要 10 条 + 链接到完整文档 |

#### 3.1.3 机器人后端进程（建议代码路径：`tools/license-keygen/feishu-bot/server.mjs`）

**不放在 apps/api 里**（避免任何外界刷 `/api/*` 攻击能连到私钥进程）。建议独立部署在公司内网一台只用做发 Key 的小服务器（或运营专用 Mac mini 后台常驻）。

- 监听：内网 `http://localhost:45678/feishu/callback`，由飞书机器人后台配置的"事件订阅回调"接入。
- 私钥读取：依然从 `~/.airtone/license-keygen-private.pem`（Node `node:crypto` 纯本地读，完全不出机器）。
- CSV 写入：和 P0 相同路径（复用 CLI 的 `--log-csv` 逻辑 = 直接 `import` 同一个 `logIssueToCsv()` 函数，不写第二份）。

#### 3.1.4 请求体 & 响应 schema

**① 群里 @ 机器人时飞书发来的事件（im.message.receive_v1）**

```ts
// 请求体（飞书官方事件订阅格式）
type FeishuCallbackReq = {
  header: {
    event_id: string;           // 幂等键！机器人后端按 event_id 落内存 set 24h 防重复
    event_type: "im.message.receive_v1" | "card.action.trigger";
    create_time: string;
  };
  event: {
    message: {
      message_id: string;
      chat_id: string;
      chat_type: "p2p" | "group";
      message_type: "text";
      content: string;           // JSON 字符串，如 {"text":"@_user_1 激活 A1B2-C3D4-…"}
      create_time: string;
    };
    sender: {
      sender_id: { user_id: string; open_id: string; union_id: string };
      sender_type: "user";
      tenant_key: string;        // 必须等于公司的 AirTone tenant key，外部租户直接拒（防跨租户刷）
    };
  };
};
```

**② 机器人私发给运营的『完整激活码卡片』 JSON（卡片 B）**

```ts
type FeishuActivationFullCard = {
  config: { wide_screen_mode: true; enable_forward: false };  // enable_forward=false 防止激活码被转发
  header: {
    template: "green";
    title: { tag: "plain_text", content: "✅ AirTone Studio · 永久免费激活码已生成" };
  };
  elements: [
    { tag: "div", text: { tag: "lark_md", content: "**机器码展示：**\n`A1B2-C3D4-E5F6-G7H8-I9J0-K1L2`" } },
    { tag: "hr" },
    { tag: "div", text: { tag: "lark_md", content: "**19 段复制版（直接在 AirTone 激活页粘贴即可）：**" } },
    { tag: "note", elements: [{ tag: "plain_text", content: "ATSKK-XXXX…（19 段完整内容）" }] },
    { tag: "div", text: { tag: "lark_md", content: "**紧凑版（无连字符，程序对接用）：**" } },
    { tag: "note", elements: [{ tag: "plain_text", content: "ATSKKXXXX…（132 字符完整内容）" }] },
    { tag: "hr" },
    { tag: "div", text: { tag: "lark_md", content: `**签发信息**\n- 尾号：\`X8J-K1L2\`\n- 签发人：${operator}\n- 时间：${readable}\n- 备注：${note || "无"}` } },
    { tag: "action", actions: [
      { tag: "button", text: { tag: "plain_text", content: "撤销这次发放（只标记，不拉黑用户）" },
        type: "danger", value: { action: "revoke", issue_id: issue_id, target_user_id: sender_open_id } },
    ]}
  ];
};
```

**③ 群内公开『已私发』卡片 A（只给大家看到已私发，不漏激活码）**

```ts
type FeishuActivationPublicCard = {
  config: { wide_screen_mode: true };
  header: { template: "green", title: { tag: "plain_text", content: "✅ AirTone 激活码已生成（已私聊发送）" } },
  elements: [
    { tag: "div", text: { tag: "lark_md", content: `- 申请人：<at id=${sender_open_id}></at>\n- 机器码尾号：\`${mid_display.slice(-9)}\`（中间 18 段已脱敏）\n- 激活码尾号：\`${key_tail}\`\n- 签发时间：${readable}` } },
    { tag: "note", elements: [{ tag: "plain_text", content: "激活码内容已私聊发送。若运营同学没收到，请私聊 @AirTone 机器人 / 重新在群里 @ 一次。" }] }
  ];
};
```

#### 3.1.5 运营权限白名单（必做，谁都能发就完蛋了）

机器人后端启动时读取（支持 `--whitelist-userids` CLI 参 或 `~/.airtone/feishu-bot-operators.json`）：

```json
{
  "description": "AirTone 激活码签发 · 飞书运营白名单。被列在里面的用户才能发 @AirTone 激活指令。",
  "tenant_key": "cli_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx",
  "operators": [
    { "open_id": "ou_xxxxxxxxxxxxxxxxxxxxxxxxxx", "display_name": "王小明·运营", "roles": ["issue","history"] },
    { "open_id": "ou_yyyyyyyyyyyyyyyyyyyyyyyyyyyy", "display_name": "李小华·客服", "roles": ["history"] }
  ]
}
```

非白名单用户触发 → 群内回：「抱歉，您不在 AirTone 激活码签发运营白名单内。请联系 @王小明 处理 🙏」。

---

### 3.2 P1-2 · 飞书机器人 Webhook 鉴权签名校验（防伪造请求）

飞书机器人官方已经带了 **Encrypt Key 和 Verification Token**，但考虑到公司网络环境，我们要做 **双保险**：

| 层级 | 校验做法 |
| --- | --- |
| 第 1 层（飞书官方） | 回调请求头 `X-Lark-Request-Timestamp` + `X-Lark-Request-Nonce` + `X-Lark-Signature`，按飞书官方算法 HMAC-SHA-256(EncryptKey, timestamp+"\n"+nonce+"\n"+body) 校验。失败直接 403。 |
| 第 2 层（AirTone 自有） | 所有『会触发真实签发』的请求（群 @ 命令、卡片按钮），机器人后端都会在响应体内/数据库里做 **event_id 幂等 24h set** + **tenant_key 严格匹配本公司** + **chat_id 必须是配置好的那几个白名单群**（外部群 / 陌生群一律拒绝）。 |
| 第 3 层（兜底限流） | 单用户每分钟最多 3 次签发请求，单群每小时最多 60 次，超了直接返回「操作过于频繁，请稍后再试」，CSV 不写任何行。 |

#### 验收标准（防刷 5 条）
1. cURL 伪造一条 `X-Lark-Signature: wrongwrongwrong` → 返回 403，CSV 0 行。
2. cURL 用正确签名，但 `tenant_key = 别人家的` → 返回 403，CSV 0 行。
3. cURL 正确 + 白名单群外 `chat_id` → 403。
4. 同一条 event_id 连打 10 次 → CSV 最多 1 行。
5. 单用户 1 分钟 10 次 → 前 3 次成功，剩下 7 次被限流。

---

### 3.3 P1-3 · 飞书查历史 & 撤销记录

在 P0-1 CSV 基础上，机器人新增 slash commands：

| 命令 | 例子 | 说明 |
| --- | --- | --- |
| `/airtone-history <机器码或尾号>` | `/airtone-history K1L2` 或 `/airtone-history A1B2-C3D4-…` | 返回该机器码匹配到的所有签发行：签发时间 + 签发人 + 尾号 + 是否已撤销 + 撤销原因 |
| `/airtone-revoke <issue_id 或 license_key_tail>` | `/airtone-revoke X8J-K1L2 理由=用户换了新机器码重新发` | 把对应 CSV 行的 `revoked_at / revoked_reason` 填上（P2-4 API 黑名单上线后，再联动拉黑） |

返回卡片支持分页（单页 10 条，按钮下一页）。

---

### 3.4 P1-4 · 运营用管理看板（内网内部页）

一个**完全只给公司内部访问**的单页 Dashboard，放在 `apps/admin-web`（新建 package），部署在公司内网域名。不对外开放，不接外网流量。

#### 看板指标（6 大卡片）

| 卡片 | 指标 | 计算逻辑 |
| --- | --- | --- |
| 📊 总激活数 | 永久激活总枚数（revoked 不算） | CSV 里 `signature_valid=true AND revoked_at=""` 行数 |
| 📈 近 7 日日激活折线图 | 过去 7 天每天 issue 条数 | 按 `issue_ts` 按天 group by |
| 🧪 试用到期监控（未来 3 天内到期的机器码） | 每一行 = 机器码尾号 + 试用已用 X 天 + 还剩 Y 小时 + 推荐联系渠道 | **需要 API 端同步一份 trial_started_at → 运营看板的数据源（建议新增 setting_kv 导出 CSV 或 P2-4 DB 直连）** |
| 🎯 社群 TOP 活跃榜（过去 24h） | 1v1 私发激活码最多的 10 位运营 | 机器人 CSV 的 operator 列 group by top 10 |
| ⚠️ 异常告警面板（过去 1h） | 机器码被重试 ≥3 次失败 + 飞书限流命中 + 校验签名失败 Top IP | 机器人日志上报聚合 |
| 🗂 CSV 快捷操作 | 一键「导出本周 CSV」「导入旧电脑 CSV」按钮 | 复用 P0-3 的 `csv --export/--import` 逻辑 |

---

## 4. P2 详细设计（下一财季 · 大额/高风险）

### 4.1 P2-1 · 批量预发卡

```bash
node cli.mjs csv --batch-issue --count 1000 --validity permanent \
  --note "2026-10 线下音乐制作节赠送 · 限参会者" \
  --output ~/Desktop/airtone-prepaid-batch-202610.zip
```

输出 zip 内含：
1. `prepaid-issued.csv`：同 P0-1 CSV 全部字段 + `prepaid_batch_id = 202610-music-festival`。
2. `prepaid-simple-print.xlsx`（或 .csv）：只含 19 段激活码 + 机器码空白列 + 序号（方便打印出来线下发放，用户现场填机器码留底）。
3. `manifest.json`：batch_id / 总数 / 签发时间 / 导出人 / 签名文件（sha-256 列表 + 私钥对 manifest 的签名，防中途被替换）。

**风险与兜底**：预发卡一旦泄露就相当于 1000 枚公章外流，因此必须：① 所有预发卡 payload 里写死 `issued_by_batch_id=202610-music-festival`；② P2-4 黑名单上线后，如果这批里某号段泄漏，运营直接按 batch_id 一键 revoke 1000 条；③ 线下发放必须登记"谁领了哪一张"，留纸质或飞书表单回传。

---

### 4.2 P2-2 · 硬件绑定增强（换电脑自动迁移激活）

痛点：用户说"我换了新电脑，旧激活码不能用"，运营每天处理 5~10 单，麻烦。

方案：**machineId 算法升级 v2 = v1 的 6 项 hash + "5/6 匹配度"软判定**：
- 用户第一次激活时，把 6 项原始字段（hostname / platform / mac / mem / cpu / homedir）的**各自独立 hash 6 个值**，和 license_key_compact 一起，写进 setting_kv `__license.machine_fingerprint_v2`（经用户同意后再采，EULA 里说明）；
- 用户换电脑重新输入旧激活码时，API 端 `verifyLicenseKey` 正常过了之后，再做 6 项 fingerprint 匹配：若 `match_count >= 5`，允许**自动迁移** = 为新 machineId 立即 issue 一枚新激活码（同样永久免费），并把旧那枚标记 `revoked_reason="自动迁移激活"`，CSV 里自动写新行 + 老行撤销；
- 若 `match_count <= 4`，不自动迁移，回用户：「激活码与您当前机器匹配度过低（${match_count}/6）。请联系微信群运营手动补发。」

**风险**：很容易误判（比如用户恰好升级了内存 + 网卡 = 正好两项变了，其余全不变 = match=4，就触发拒绝），所以**本能力默认开关关闭**，运营用内部管理看板里开"允许自动迁移 + 每账号 1 次"开关。

---

### 4.3 P2-3 · 授权有效期分级（Permanent / 7d / 30d / 1y）

payload schema v2：

```diff
 v1: 15B = magic(2) + version(1) + issueAt(4) + machineIdHash(8)
+v2: 18B = magic(2) + version(1) + issueAt(4) + machineIdHash(8) + validity(1) + expiresAt(2 /* 相对 issueAt 的天数 uint16 */)
```

`validity` 枚举字节 =
```
0x00 = permanent (永久免费)
0x01 = 7d
0x02 = 30d
0x03 = 90d
0x04 = 1y
... 0xFF 预留
```

CLI：`--validity 30d`。后端 `verifyLicenseKey` 读 version=2 时，按 issueAt + expiresAt 秒数判定是否到期；到期时状态机 `expired_with_activated_key`（独立 status，UI 横幅显示"您的 30 天激活码已于 xx 到期"，引导再次联系运营续费或升级永久版）。

---

### 4.4 P2-4 · HSM / YubiKey 防私钥外泄

私钥绝不落地运营电脑硬盘。方案两种二选一：
- **YubiKey 5 Series**：在 YubiKey 内生成 Ed25519 私钥，导出时标记不可导出；所有 `sign()` 调用通过 Node `node-webcrypto-p11` 对接 PKCS#11 接口，由 YubiKey 触摸按钮后才签名。
- **AWS CloudHSM / GCP Cloud KMS**：私钥生成在 HSM 内部，机器人服务通过 IAM Role 调用 KMS 的 `Sign` API，私钥从不离开 HSM 边界。

效果：哪怕运营电脑被偷 / 被木马全盘加密，黑客也拿不到私钥 PEM 文件。

---

## 5. 风险 & 落地顺序建议

| 风险类型 | 条目 | 缓解方式 |
| --- | --- | --- |
| 私钥外泄 | P1-1 机器人部署的机器是否安全？ | 机器人进程和 API 完全分开；私钥只读在机器人本地，P2-4 升级 HSM；运营 PEM 双人分离存放（= 至少两人各持一半密码才能解 PEM） |
| 激活码倒卖 | 飞书群截图 / 黑产批量抢发 | 启用 P1-2 限流 + P2-2 硬件绑定 + 按机器码 hash 8B 做"单用户 3 台上限" |
| CSV 历史丢失 | 运营电脑硬盘坏了没备份 | P0-3 zip 导出 → 每周一自动备份到公司 NAS / 企业云盘加密目录（结合 `cron` + P0-1 CSV 路径） |
| 飞书机器人故障宕机 | 运营半夜发不出激活码 | CLI 脚本随时保底（机器上 node cli.mjs 手动命令行发），**永远不要把机器人搞成唯一入口** |
| 新需求迭代改 payload 老激活码作废 | P2-3 payload v2 时用户投诉老 Key 不行 | version 字节前向兼容：version=1 永远按永久免费解析，永不弃用；只新增 version 字段，不删 version=1 分支 |

**推荐落地顺序**（按性价比从高到低）：
1. 先上 **P0-1 → P0-2 → P0-3**：最低成本，运营立即可见收益（查历史不丢了），3 天内交付。
2. 再上 **P1-1 + P1-2 + P1-3** 三件套：飞书机器人上线，运营每天效率翻倍（群里直接 @ 机器人不用开终端）。
3. 视运营投诉多少再决定 **P1-4 看板**（建议第 2 周才做，指标需求等 P0 CSV 跑一周后反推更精准）。
4. P2 全是高风险 / 高投入 / 商业化相关，等 v1.0 的免费 + 机器码 + 微信群跑通 ≥ 500 位真实用户之后，再评估要不要进入商业化做 P2-3 / P2-4。

---

## 6. 验收总表（供里程碑评审用）

每个里程碑上线前，对照下面 checklist 逐条打钩才算过：

### 6.1 P0 验收（CSV 三件套）
- [ ] 任意 `--issue` 自动写 CSV，字段列数 21 一致，无 BOM
- [ ] 100 并发写 CSV，无损坏无丢失
- [ ] 重复发同一机器码 → 提示 abc 三选项生效
- [ ] CSV 导出 zip → import 进第二台机器 → 行数一致无重复
- [ ] Mac / Win / Linux 各 issue 1 次 → 三份 CSV 结构一致，可合并

### 6.2 P1 验收（飞书机器人）
- [ ] 飞书群 @ 机器人 → 群里只有机器码尾号，完整激活码私聊发送 ✔
- [ ] 私聊激活码卡片 `enable_forward=false` 禁止转发 ✔
- [ ] 非白名单用户 → 返回「您不在白名单内」且 CSV 无新行
- [ ] 伪造签名 / 非本公司租户 / 非白群 → 403
- [ ] 50 次重放 event_id → CSV 1 行

### 6.3 P2 验收（大额）
- [ ] P2-1 批量 1000 张 = CSV 正好 1000 行，manifest sha-256 校验通过
- [ ] P2-2 自动迁移：6 项匹配 5 → 成功；4 → 拒绝
- [ ] P2-3 30d Key：30 天后 parseLicensePayload 判定 expired_with_activated_key 正确
- [ ] P2-4 HSM：私钥 `ls -la ~/.airtone` 不存在，签名全走 PKCS#11 / Cloud KMS 成功

---

## 7. 附件 · 关联文档与代码位置索引

| 条目 | 路径 / 链接 |
| --- | --- |
| 授权方案 v1.0（D1 D2 D3 决策源） | `docs/AirTone-Studio-License-Auth-Spec-v1.0.md` |
| 运营手册（完整中文，FAQ + 错误码） | `tools/license-keygen/运营手册-激活码发放.md` |
| keygen 工具 README（三平台命令总览） | `tools/license-keygen/README.md` |
| 核心加密（机器码 / Ed25519 / BASE32 / verify） | [apps/api/src/shared/license.ts](file:///Users/jamesxia/workplace/airtone-studio/apps/api/src/shared/license.ts) |
| keygen 主 CLI | [tools/license-keygen/cli.mjs](file:///Users/jamesxia/workplace/airtone-studio/tools/license-keygen/cli.mjs) |
| 01/02/03 跨平台 Node 脚本 | tools/license-keygen/01-*.mjs / 02-*.mjs / 03-*.mjs |
| （未来）飞书机器人后端（占位，P1 开发时建） | `tools/license-keygen/feishu-bot/server.mjs`（规划路径，P1 才真正写文件） |
| （未来）运营看板（占位，P1-4 才建） | `apps/admin-web/*`（规划新 package） |
