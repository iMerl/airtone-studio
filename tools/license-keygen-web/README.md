# AirTone Studio · License Keygen Web（内网版）

> 部署机操作系统：macOS / Windows / Linux（需 Node.js LTS ≥ 18）
> 监听端口：**4004**（监听 `0.0.0.0`，内网任意机器可达）
> 私钥位置：部署机 `~/.airtone/license-keygen-private.pem`（**永不外传**）

---

## 1. 我要做什么？（3 种角色一眼看懂）

| 角色 | 要做的事 |
|---|---|
| 🛠 **部署同学**（第一次配置） | 启动服务 → 把「内网访问地址 + 访问口令」发给运营同事 → 进入【密钥工具】生成/上传私钥 |
| 🧑‍💼 **运营同事**（日常用） | 浏览器打开内网地址 → 输入访问口令 → 粘贴用户机器码 → 点「签发」→ 一键复制激活码发给用户 |
| 👩‍💻 **客服 / 排查**（用户说激活失败） | 打开【激活码校验】Tab → 粘贴用户发来的激活码 + 机器码 + 公钥 Hex → 看中文原因处理 |

---

## 2. 第一次部署（部署同学做，一生只做一次 / 每台部署机只做一次）

### 2.1 装 Node.js LTS（如果没装）

👉 <https://nodejs.org/> 下载绿色 **LTS** 版（左边那个，不要下 Current），一路下一步。

装完关掉所有终端 / CMD / PowerShell 窗口重新开。检查：
```
node -v        # 显示 v18.xx.x / v20.xx.x 就 OK
```

### 2.2 启动服务

#### macOS：双击
进入 `tools/license-keygen-web/` 目录 → 双击 **`启动-双击运行.command`**。

#### Windows：双击
进入 `tools/license-keygen-web/` 目录 → 双击 **`启动-双击运行.bat`**。

#### 终端里启动（想自定义口令 / 限定网段）
```bash
# 最简：自动生成访问口令 + 自动打开浏览器
node tools/license-keygen-web/start.mjs

# 自定义访问口令（重启不变化，推荐部署时设置）
LICENSE_WEB_ACCESS_TOKEN=MyCompany@License#2026 node tools/license-keygen-web/start.mjs

# 限定只允许 192.168.x.x 和 10.x.x.x 网段访问（更安全）
LICENSE_WEB_ACCESS_TOKEN=MyCompany@License#2026 \
  node tools/license-keygen-web/start.mjs \
    --allow-subnet 192.168.0.0/16,10.0.0.0/8
```

启动成功后终端会打印：
```
══════════════════════════════════════════════════════════════════════
  AirTone Studio · License Keygen Web  启动成功
══════════════════════════════════════════════════════════════════════

  📣  监听地址：0.0.0.0:4004（内网可达）
  🔐  访问口令：ATSK-XXXX-XXXX-XXXX

  📍  本机部署机访问：
       http://127.0.0.1:4004
       http://localhost:4004
  🌐  内网其他运营机器访问（复制给同事打开）：
       http://192.168.1.100:4004
```

> **安全提示（非常重要）**：
> ① 请确认**路由器 / 防火墙没有把 4004 端口映射到公网**，只在办公内网用。
> ② 「访问口令」线下告诉运营同事，**不要贴群公告、不要发邮件明文、不要写在 wiki 里**。
> ③ 【密钥工具】Tab（生成密钥对 / 上传 PEM / 下载审计 CSV）**只有部署机本机（127.0.0.1）才能看到和调用**，内网其他机器即使有访问口令也看不到。

### 2.3 把私钥 PEM 放到部署机（两种方式选一种）

#### 方式 A · 电脑上已经有正式私钥（老运营机器迁移）
- 进入部署机的浏览器（本机 `http://127.0.0.1:4004`）
- 左侧 Tab 切到【🔧 密钥工具】（仅本机可见）
- 找到 **B5 上传私钥 PEM** → 选 `license-keygen-private.pem` 文件 → 再输入一次访问口令 →「写入部署并覆盖私钥 PEM」
- 写完后【B1 私钥状态】会显示「✅ 存在」

#### 方式 B · 第一次使用，没有正式私钥（一生一次！）
- 进入部署机本机 `http://127.0.0.1:4004` → 【🔧 密钥工具】→ **B2 生成新密钥对**
- 仔细阅读红色警告，**全部勾选 3 条 + 再次输入访问口令**
- 点「🔴 生成新密钥对」→ 会提示下载 `密钥对-正式生成-YYYYMMDD-HHMMSS.txt`
- **立刻：把这个 txt【打印出来】对折密封，锁进公司保险柜！**（私钥 = 银行公章，丢了就得给所有用户重发激活码）
- 立刻下载 txt，**然后**按弹出提示点 3 次「我已知道」
- 把生成的「公钥 Hex」或「TypeScript 数组」发给开发同学贴到：`apps/api/src/shared/license.ts` → `LICENSE_ED25519_PUBLIC_KEY_HEX_PARTS`
- 然后在【B4 闭环自测】点「开始自测」，最后显示「🎉 闭环自测通过！✅」就 OK 了

部署完成，把【🌐 内网访问地址 + 访问口令】发给运营同事，他们就可以开始签发了。

---

## 2.4 访问口令获取方式 & 说明

访问口令是进入 Web 工具的**唯一凭证**，与「内网子网白名单」「错误 3 次拉黑 5 分钟」「CSRF 校验」一起构成安全防护网。

### 两种获取方式

#### 方式 A：用环境变量固定口令（✅ 推荐生产部署）
启动服务前设置 `LICENSE_WEB_ACCESS_TOKEN` 环境变量，每次重启服务口令都不变，运营同学不用每次更新：

```bash
# macOS / Linux 终端（当前终端临时生效；想永久生效写到 ~/.zshrc / ~/.bashrc）
export LICENSE_WEB_ACCESS_TOKEN='你的固定口令（建议 12~32 位，大小写字母+数字）'
cd tools/license-keygen-web && node start.mjs
```

```bat
:: Windows CMD（临时当前窗口生效；想永久生效：系统属性 → 环境变量 → 新建系统变量）
set LICENSE_WEB_ACCESS_TOKEN=你的固定口令
cd tools\license-keygen-web
node start.mjs
```

```powershell
# Windows PowerShell
$env:LICENSE_WEB_ACCESS_TOKEN = '你的固定口令'
cd tools\license-keygen-web
node start.mjs
```

#### 方式 B：不设环境变量 → 启动时自动生成 16 位 Base32（临时测试用）
直接双击 `.command/.bat` 或 `node start.mjs`，服务会用 `crypto.randomBytes` 生成 16 位 BASE32 随机口令，**只在启动终端 Banner 里打印 1 次，不记录到日志文件**：

```
══════════════════════════════════════════════════════════════════════
  AirTone Studio · License Keygen Web  启动成功
══════════════════════════════════════════════════════════════════════

  🔐  访问口令：ABCD-EFGH-IJKL-MNOP    ← 这里就是（每 4 字符加横杠显示方便抄录）

  📍  本机部署机访问：http://127.0.0.1:4004
  🌐  内网其他机器访问：http://192.168.1.100:4004
```

> ⚠️ 方式 B 启动下，**每次重启服务都会换新口令**，需要重新发送给运营同事，所以生产环境请一定用方式 A 固定。

### 口令输入格式（运营同学端）
登录页输入口令时：
- **横杠会被自动忽略**：`ABCD-EFGH-IJKL-MNOP` 和 `ABCDEFGHIJKLMNOP` 都 OK
- **大小写会被自动忽略**：`AbCdEf...` 和 `ABCDEF...` 都 OK
- 错误 1 次 / 2 次 → 页面提示剩余次数 + 当前已错次数
- 错误 3 次 → **同一内网 IP 拉黑 5 分钟**（所有 `/api/*` 返回 403 `BLACKLISTED`），等 5 分钟自然解封或重启服务手动清零

### 代码实现位置
| 功能 | 代码位置 |
|---|---|
| TOKEN 读取 + 自动生成 16 位 Base32 | [start.mjs L31-L50](file:///Users/jamesxia/workplace/airtone-studio/tools/license-keygen-web/start.mjs#L31-L50) |
| Banner 显示（每 4 字符加横杠格式化） | [start.mjs L108-L130](file:///Users/jamesxia/workplace/airtone-studio/tools/license-keygen-web/start.mjs#L108-L130) |
| 登录时比对（忽略大小写 + 横杠） | [server.mjs L512-L528](file:///Users/jamesxia/workplace/airtone-studio/tools/license-keygen-web/server.mjs#L512-L528) |
| 错误计数 + 拉黑 5 分钟（AUTH_FAIL Map） | [server.mjs L185-L210](file:///Users/jamesxia/workplace/airtone-studio/tools/license-keygen-web/server.mjs#L185-L210) |
| 第 3 次错立即 403 BLACKLISTED（不再等下次请求） | [server.mjs L467-L484](file:///Users/jamesxia/workplace/airtone-studio/tools/license-keygen-web/server.mjs#L467-L484) |

---

## 3. 日常：用户发机器码 → 你发激活码（运营用）

1. 浏览器打开部署机内网地址（例：`http://192.168.1.100:4004`）
2. 输入【访问口令】（向部署同学要）回车进入
3. 默认在【🎯 激活码签发】Tab：
   - 把用户发来的机器码（24 位 0-9 A-F / 带横杠 / 小写都可以）粘贴到上方文本框
   - 下方会实时显示**规范化后的 24 位机器码**（确认粘没粘错）
   - 点「签发激活码」→ 弹出确认框显示格式化机器码 → 「确认签发」
4. 1 秒后出现琥珀金大框：
   - 「✅ 激活码（分段）」右边点「一键复制」→ 直接发给用户（建议复制分段版，软件两种都认）
   - 下方「紧凑格式」复制备用（防止微信折行）
5. 页面下方的【最近签发】表格可以追溯本次启动后签发过的所有记录（共 XX 条）。

> **机器码格式**：用户发来的应该是 24 位十六进制字符，6 段 × 4 字符：
> `A1B2-C3D4-E5F6-G7H8-I9J0-K1L2`
> 用户粘成小写 / 不带横杠 / 多了空格 → 系统自动规范化，不用手工改。

> 用户说「找不到机器码在哪？」→ 告诉他：
> 打开 AirTone Studio →【偏好设置 → 关于 → 授权信息 → 点「一键复制机器码」】→ 贴群里即可。

---

## 4. 激活失败排查（客服 / 运营用）

进入【🔍 激活码校验】Tab：
- 粘贴：① 用户机器码 ② 用户激活码 ③ 公钥 Hex（部署后会自动预填最近备份 txt 的公钥）
- 点「立即校验」显示中文原因，按表处理：

| 校验结果（中文） | 你要做的事 |
|---|---|
| ✅ 校验通过 | 激活码没问题，是用户操作/环境问题 → 让用户检查网络、升级到最新版 |
| 机器码不匹配：该激活码绑定的不是这台电脑 | 用户换硬件/重装系统了 → 要用户重新复制一份本机机器码，你重新签发一枚新的 |
| 激活码签名校验失败 / 长度不正确 / 内容损坏 | 微信折行截断了 → 建议你发紧凑格式（132 字符无分段）给用户，直接粘贴整串 |
| 激活码格式不正确 / 前缀不正确 | 激活码没粘全 → 让用户重新复制一遍，或者你从紧凑格式复制再发 |

---

## 5. 停止 & 重启服务

| 操作 | 方法 |
|---|---|
| **停止** | 关闭启动时打开的黑窗口（终端 / CMD），或者在窗口里按 `Ctrl + C` |
| **重新启动** | 重新双击「启动-双击运行.command / .bat」即可（如果设置了 `LICENSE_WEB_ACCESS_TOKEN` 环境变量，访问口令不变；否则每次启动自动换新，需要重新发新口令给运营同事） |

---

## 6. 常见问题 FAQ

**Q1：我想让访问口令固定，不要每次启动都换新的？**
启动前设置环境变量即可（推荐）：
```bash
# macOS / Linux 终端
export LICENSE_WEB_ACCESS_TOKEN='你的固定口令'
node tools/license-keygen-web/start.mjs

# Windows CMD
set LICENSE_WEB_ACCESS_TOKEN=你的固定口令
node tools\license-keygen-web\start.mjs

# Windows PowerShell
$env:LICENSE_WEB_ACCESS_TOKEN = '你的固定口令'
node tools\license-keygen-web\start.mjs
```

**Q2：启动后提示端口 4004 已被占用？**
换端口：`node tools/license-keygen-web/start.mjs --port 4006`

**Q3：访问口令输错了 3 次被拉黑怎么办？**
等待 5 分钟自动解封，或重启服务（Ctrl+C 再启动）即可清零拉黑计数。

**Q4：内网其他机器连不上部署机的 4004？**
- ① 部署机防火墙是否拦截了 4004？macOS「系统设置 → 网络 → 防火墙 → 选项 → 允许 node 入站连接」；Windows「防火墙高级设置 → 入站规则 → 新建 → 4004 TCP 放行」
- ② 是否用 `--allow-subnet` 配置了错误的网段？
- ③ 两台电脑是否在同一个局域网？

**Q5：私钥 PEM 误删 / 部署机硬盘坏了怎么办？**
拿当时锁在保险柜里的 `密钥对-正式生成-*.txt` 纸质备份，把 Private Key 中间那段（BEGIN/END 间内容）重新 OCR / 敲回 PEM 文件，按 2.3 方式 A 上传即可。纸质备份丢了就只能按 [运营手册-激活码发放.md](../license-keygen/运营手册-激活码发放.md) §5 的 B 方案，重生新密钥对并给所有用户重发。

---

## 7. 文件清单

| 路径 | 作用 |
|---|---|
| `start.mjs` | 启动入口（参数解析 / 生成访问口令 / 探测内网 IP / 打开浏览器） |
| `server.mjs` | 原生 Node.js HTTP Server：路由 + 鉴权 + 本机隔离 + 频控 + 审计 |
| `audit-csv.mjs` | 审计日志 CSV 落盘（`~/.airtone/history/license-issue-YYYYMMDD.csv`） |
| `web/index.html` | Web 前端单页 |
| `web/styles.css` | 工业极简风样式 + 琥珀金强调色 |
| `web/app.js` | 前端逻辑（原生 JS 零依赖） |
| `启动-双击运行.command` | macOS 双击启动 |
| `启动-双击运行.bat` | Windows 双击启动 |
| `../license-keygen/license-core.mjs` | 加密核心（Ed25519 / BASE32 / Payload / 机器码算法）与 CLI 共用，字节级一致 |

---

祝你使用愉快！脚本 / Web 页任何问题请把截图 + 终端报错发给开发同学，不要自己改动任何源码哦 🎧
