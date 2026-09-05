# AirTone Studio · 授权密钥 & 激活码签发工具（全平台：macOS / Windows / Linux）

> 🎯 **一句话版**
>
> 首次部署：**按顺序跑 01 → 02 → 03 三个脚本**（生成公章 → 公钥贴代码 → 闭环自测）。
> 日常工作：**每天只用【日常签发】一条命令**，用户发机器码 → 你复制进命令 → 把生成的激活码发回去。
>
> 私钥 ≈ 银行公章，**只能保存在你自己这台电脑里**，绝不发群、绝不发邮件、绝不放网盘！丢了就得给所有用户重新发新激活码。

---

## 0. 先装 Node.js（三平台统一）

不管你用 macOS / Windows / Linux，**先装 Node.js LTS**（长稳版，装左边那个绿色大大的 LTS，不要装右边 Current）：

👉 下载地址：<https://nodejs.org/>

装完后，关掉所有刚才开的终端 / PowerShell / CMD 窗口，重新开一个，输入下面命令确认安装成功：

```bash
node -v
# 成功会显示类似 v20.15.0 这样
```

显示版本号 → 说明装好了，可以继续。

---

## 1. 第一次部署：正式生成"公章"（一生只做一次）

按你用的系统点进去看对应命令：

### 🖥 macOS（Mac 电脑）

打开 **"终端.app"**（Spotlight ⌘空格 → 搜"终端"回车），然后 3 条命令按顺序复制粘贴：

```bash
# ① 先进入项目目录（你自己的路径，例子里是这个）
cd /Users/jamesxia/workplace/airtone-studio

# ② 第一步：生成正式的公私钥对（公章 + 公钥）
node tools/license-keygen/01-generate-official-keypair.mjs
#    → 跑完会自动弹出 Finder 的 ~/.airtone 文件夹，
#      请立刻把里面那个 密钥对-正式生成-YYYYMMDD-HHMMSS.txt
#      【打印出来】对折密封，锁进公司保险柜！

# ③ 第二步：输出可以直接粘贴到代码里的 TypeScript 数组
node tools/license-keygen/02-format-public-key.mjs
#    → 把终端输出的那一整行复制下来。
#      用编辑器打开 apps/api/src/shared/license.ts
#      找到第 10 行左右的 LICENSE_ED25519_PUBLIC_KEY_HEX_PARTS = [...]
#      整行替换为刚才复制的内容。

# ④ 第三步：闭环自测（确认公章 + 公钥是一对）
node tools/license-keygen/03-self-test-roundtrip.mjs
#    → 最后打印出 🎉 闭环自测通过！✅ 就 OK 了。
```

### 🪟 Windows（运营同学最可能用这个）

**最简单的方式：双击运行！**

打开资源管理器，进入项目文件夹 → 打开 `tools\license-keygen\` 目录 → 双击下面这个文件：

```
Windows-双击运行.bat
```

会弹出一个带菜单的 CMD 黑窗口：

```
[1]  01 · 生成正式密钥对 (一生只做一次)   ← 第一次选这个
[2]  02 · 把公钥 Hex 格式化为 TypeScript 数组
[3]  03 · 签发 + verify 闭环自测
[4]  日常：对某台机器码签发激活码          ← 平时每天用这个
[0]  退出
```

按提示输入 `1` 回车 → 跑完后 **立刻去打印 `%USERPROFILE%\.airtone\密钥对-正式生成-*.txt` 锁保险柜** → 再输入 `2` 回车 → 复制输出的 TypeScript 数组发给开发 → 最后输入 `3` 回车看有没有 🎉。

**如果你喜欢命令行（CMD / PowerShell），命令是：**

```bat
# CMD 里：
cd /d C:\Users\你的用户名\workplace\airtone-studio
node tools\license-keygen\01-generate-official-keypair.mjs
node tools\license-keygen\02-format-public-key.mjs
node tools\license-keygen\03-self-test-roundtrip.mjs
```

### 🐧 Linux 服务器（或 WSL）

```bash
cd /home/yourname/airtone-studio

node tools/license-keygen/01-generate-official-keypair.mjs
node tools/license-keygen/02-format-public-key.mjs
node tools/license-keygen/03-self-test-roundtrip.mjs
```

⚠️ Linux 上 `~/.airtone/` 目录会自动 chmod 700 / 600，放心使用。

---

## 2. 日常工作：用户发机器码 → 你发激活码

### macOS / Linux 终端里：

```bash
node tools/license-keygen/cli.mjs --issue <用户机器码> --private-key ~/.airtone/license-keygen-private.pem
```

例子：

```bash
node tools/license-keygen/cli.mjs --issue A1B2-C3D4-E5F6-G7H8-I9J0-K1L2 --private-key ~/.airtone/license-keygen-private.pem
```

把终端里 `✅ 激活码 (可直接复制粘贴)` 下面那行，发回给用户就行。

### Windows 里两种方式：

- **方式 A（推荐）**：双击 `Windows-双击运行.bat` → 菜单输入 `4` 回车 → 提示你粘贴机器码 → 粘贴回车 → 出激活码。
- **方式 B**：PowerShell / CMD 命令行：

```bat
node tools\license-keygen\cli.mjs --issue A1B2-C3D4-E5F6-G7H8-I9J0-K1L2 --private-key "%USERPROFILE%\.airtone\license-keygen-private.pem"
```

---

## 3. 文件清单

| 文件名 | 作用 | 备注 |
| --- | --- | --- |
| [cli.mjs](./cli.mjs) | 真正干活的 CLI：`--generate-keypair` / `--issue` / `--verify` / `--print-local-machine-id` | 平时只用 `--issue`，其余由脚本 01/02/03 内部调用 |
| [01-generate-official-keypair.mjs](./01-generate-official-keypair.mjs) | 生成正式密钥对：写入 `~/.airtone/license-keygen-private.pem` + 打印备份 txt（自动 chmod 上锁 + 自动打开所在文件夹） | **一生只运行一次** |
| [02-format-public-key.mjs](./02-format-public-key.mjs) | 读取最新的 txt 备份，把公钥 Hex 格式化成 TypeScript 数组 | 01 跑完立刻跑 |
| [03-self-test-roundtrip.mjs](./03-self-test-roundtrip.mjs) | 拿本机机器码自测：签发 → verify 闭环 | 02 跑完立刻跑，或私钥迁移后跑 |
| [Windows-双击运行.bat](./Windows-双击运行.bat) | Windows 用户最舒服：带菜单的交互式 bat，不用记命令 | 双击 `[1]` 初始化一次；日常 `[4]` 签发 |
| [运营手册-激活码发放.md](./运营手册-激活码发放.md) | 完整中文运营手册（FAQ + 激活失败对照表 + 私钥紧急重置流程） | 平时查问题随时看 |

三平台通用的密钥 & 私钥存放路径：

| 系统 | 私钥 / 备份存放目录 | 私钥文件名 |
| --- | --- | --- |
| macOS   | `~/.airtone/` (即 `/Users/你的用户名/.airtone/`) | `license-keygen-private.pem` |
| Windows | `%USERPROFILE%\.airtone\` (即 `C:\Users\你的用户名\.airtone\`) | `license-keygen-private.pem` |
| Linux   | `~/.airtone/` (即 `/home/你的用户名/.airtone/`) | `license-keygen-private.pem` |

---

## 4. 用户说"激活失败"怎么办？

请打开 [运营手册-激活码发放.md](./运营手册-激活码发放.md)，里面第 3 节「激活失败对照表」和第 4 节「FAQ」写了每一种错误的中文原因和你的操作方法，按表对号入座即可。

---

## 5. 私钥如果真的丢了 / 被盗了 / 电脑坏了？

请打开 [运营手册-激活码发放.md](./运营手册-激活码发放.md) 最底部「§5 私钥紧急处理」，严格按 B 方案三步：重生新密钥对 → 开发贴新公钥 rebuild → 公告用户全部重领。

---

## 6. 下一期规划 · 近期会落地（开发排期参考）

> 本 README 对应的是**当前已上线能力**；以下功能是用户已经提出的明确需求，完整细化规格、里程碑、验收标准与风险，统一写在 docs 下的独立文档中：

📘 **完整规划文档**：[docs/AirTone-Studio-License-Future-Plan-v1.0.md](../../docs/AirTone-Studio-License-Future-Plan-v1.0.md)

### 6.1 P0（下一版本必做，3 天内）
| 编号 | 能力 | 一句话说明 |
| --- | --- | --- |
| P0-1 | **签发历史 CSV 自动落盘** | 每次 `--issue` 都自动写一行标准 CSV（21 字段完整），macOS/Windows/Linux 自动归到 `~/.airtone/history/` 下，防并发锁 + 兜底 pending 文件，任何时候都能查"某台机器码几时被谁发了哪枚激活码" |
| P0-2 | **重复签发提示 & 合并** | 同一台机器码再次签发时，提示 a) 再发新的 / b) 只回旧激活码 / c) 追加备注不签发，避免运营重复多写无效记录 |
| P0-3 | **CSV 导入 / 合并 / 导出 zip** | 新电脑/多台运营电脑合并 CSV；一键 zip 导出（带 manifest 签名） 发给同事或备份 NAS |

### 6.2 P1（1~2 周内 · 飞书机器人 + 数据看板）
| 编号 | 能力 | 一句话说明 |
| --- | --- | --- |
| P1-1 | **飞书机器人 webhook 自动回激活码** | 运营在飞书内部群里 `@AirTone 激活 A1B2-C3D4-…` → 机器人**群内只显示机器码尾号**，**完整 19 段激活码私聊发回运营本人**（防群截图外泄倒卖）；机器人同时有撤销按钮 |
| P1-2 | **飞书机器人双保险鉴权** | 飞书官方 HMAC-SHA-256 签名校验（第 1 层）+ AirTone 自有 tenant / 白群 / 白名单用户 / 单用户 3 req/min 限流（第 2、3 层），防伪造请求刷 Key |
| P1-3 | **飞书查历史 & 撤销记录** | `/airtone-history <机器码>` 查签发历史；`/airtone-revoke <尾号>` 撤销并写 reason |
| P1-4 | **内部运营看板**（新 package `apps/admin-web`） | 内网 Dashboard：总激活数 / 近 7 日日激活折线 / 近 3 天试用到期提醒 / 过去 24h 激活最多 10 位运营 / 近 1h 异常告警 / CSV 一键导入导出按钮 |

### 6.3 P2（下一财季 · 大额/高风险/商业化）
完整字段与 payload schema 变更请看文档 §4，这里列名称：
- P2-1 **批量预发卡**（1000 枚线下活动赠送，带 manifest 签名 + batch_id）
- P2-2 **硬件绑定增强**（6 项 fingerprint 5/6 匹配 → 换电脑自动迁移激活，减少客服投诉）
- P2-3 **授权有效期分级**（除永久免费外，7d/30d/90d/1y，payload version=2）
- P2-4 **HSM/YubiKey 防私钥外泄**（私钥不落地运营电脑磁盘，签名必须触摸 YubiKey 或走 Cloud KMS）

每一项规划的**字段设计 / 接口 schema / 验收 checklist / 风险兜底**都在文档里写得清清楚楚，开始开发前把对应章节过一遍即可。

---

## 7. 关联文档索引（方便开发跳查）

| 文档 | 作用 | 路径 |
| --- | --- | --- |
| AirTone 授权激活方案 v1.0（D1/D2/D3 决策源） | 设计总纲 · 机器码算法 · Key 结构 · 状态机 | `docs/AirTone-Studio-License-Auth-Spec-v1.0.md` |
| AirTone 授权体系未来规划 v1.0（本 README §6 展开版） | 完整 P0/P1/P2 细化需求 | [docs/AirTone-Studio-License-Future-Plan-v1.0.md](../../docs/AirTone-Studio-License-Future-Plan-v1.0.md) |
| 运营手册（完整中文 FAQ） | 运营日常查问题用 | `tools/license-keygen/运营手册-激活码发放.md` |
| 核心加密实现（机器码 / Ed25519 / BASE32 / verify） | 开发改动源 | `apps/api/src/shared/license.ts` |
| keygen 主 CLI（所有能力底层复用） | 开发改动源 | `tools/license-keygen/cli.mjs` |
