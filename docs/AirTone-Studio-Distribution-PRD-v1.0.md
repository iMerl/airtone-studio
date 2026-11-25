# AirTone Studio - 发行模块产品需求文档（Distribution PRD）

> 文档版本：v1.0
> 创建日期：2026-11-24
> 最后更新：2026-11-24
> 状态：提案版（待确认）
> 关联文档：[AirTone-Studio-Distribution-Tech-Design-v1.0.md](./AirTone-Studio-Distribution-Tech-Design-v1.0.md)
> 上游对接系统：Melosian Workplace（国际站 `https://workplace.melosian.com` / 中国内地 `https://workplace.melosian.cn`）
> 集成路线：**A —— 复用 Workplace 现有内部 API，不改动上游**
> 鉴权方式：**内建 Workplace 账号登录（两阶段 + 邮箱验证码 OTP）**
> 首期范围：**P0（只读）+ P1（发行创建/提交）一次到位**
> 设计语言：**Sony Industrial Design Style**；强调色 **琥珀金 Amber #f59e0b**；危险操作 **工业红**
> 术语口径：全大写字母间距拉开的科技感标题（`tracking-wider` / `tracking-[0.3em]`）

---

## 1. 背景与定位

### 1.1 背景

AirTone Studio 的发行模块此前仅有 `Distribution/Release`（全球 DSP 发行）与 `Distribution/Isrc`（申请 ISRC）两个**静态展示壳**，无任何数据与交互（该两页现已移除）。与此同时，Melosian Workplace 已建成完整的用户端发行体系（素材库 → 发行编排 → 提交审核 → 配额计费 → 上游分发），且 AirTone 已被 Workplace 侧栏作为官方能力入口（`/airtone`）。

本次要把 AirTone 从「本地音频加工工具」延伸为「**制作 → 发行**一体化入口」：在 AirTone 内以 Workplace 账号登录，直接完成发行创建与提交，并追踪发行状态。

### 1.2 定位

- **与 Workplace 的关系**：Workplace 是发行**权威源与执行方**；AirTone 是**发行前的生产端 + 便捷的操作前端**。
- **不改变上游**：AirTone 不新增上游接口、不回写上游主站数据；仅消费 Workplace 既有 API。
- **本地优先**：AirTone 本地持久化发行映射与账号会话（详见技术方案），与上游保持 ID 映射。

### 1.3 目标用户

| 用户角色 | 核心诉求 |
|---|---|
| 独立音乐人 / 制作人 | 在 AirTone 母带完成后，原地发起发行，不必切换浏览器 |
| AIGC 音乐创作者 | 批量产出音频 → 净化/母带 → 直接进入发行编排 |
| 已有 Workplace 账号的创作者 | 复用同一账号与配额，AirTone 内直接查看配额与发行进度 |

---

## 2. 范围与边界

### 2.1 本期范围

| 优先级 | 能力 |
|---|---|
| **P0** | Workplace 账号登录（含 OTP）、RELEASE QUOTA 余额与流水、MY RELEASES 列表与详情、MY REVENUE 发行收益 |
| **P1** | RELEASE BUILDER 发行创建向导（严格对齐上游 4 步统一工作流：CORE IDENTIFICATION → METADATA & ENTITIES → ASSET UPLOAD → SUBMIT & REVIEW）、艺人/厂牌/发行商实体选择与新建、发行区域/语言/上架门店选择、MY ENTITIES 实体管理与维护（含 DSP 关联设置与分销同步）、流派选择 |

### 2.2 明确不做（本期非目标）

- ❌ 不做充值支付（跳转 Workplace 收银台 `/pricing`）。
- ❌ 不做审核 / Move Music 同步等管理端动作（上游管理员完成）。
- ❌ 不做独立「申请 ISRC」页（ISRC 在提交发行时由上游自动分配；独立 ISRC 页留待 P2 评估）。
- ❌ 不修改 Melosian Workplace 任何代码。
- ❌ 不支持分销商（distributor）角色创建发行（上游本身禁止）。

---

## 3. 信息架构（IA）

侧栏「音乐发行 / DISTRIBUTION」分组调整如下：

```
音乐发行 (DISTRIBUTION)
├── 发行账号 (WORKPLACE ACCOUNT)       /distribution/account
├── 发行工作台 (MY RELEASES)           /distribution/releases
│   └── 发行详情 / 进度                 /distribution/releases/:id
├── 创建发行 (RELEASE BUILDER)          /distribution/release/new
├── 我的实体 (MY ENTITIES)              /distribution/entities
├── 发行配额 (RELEASE QUOTA)            /distribution/quota
└── 发行收益 (MY REVENUE)              /distribution/revenue
```

> 术语沿用行业口径：**Release / Track / Lineup / Asset / Deliverable / Sequence / DSP / Release Quota / Entity**。

---

## 4. 页面稿（Wireframe 文字稿）

> 遵循工业极简风：全大写等宽标题、琥珀金强调、紧凑行 + 可展开详情、3–4 屏内信息密度。

### 4.1 连接账号页（ACCOUNT）`/distribution/account`

进入「音乐发行」分组时，若未连接 Workplace 账号，展示连接引导页。

```
┌──────────────────────────────────────────────────────────────┐
│  [MONO] MELOSIAN WORKPLACE                                    │
│  CONNECT WORKPLACE ACCOUNT                        (琥珀金下划线) │
│  AirTone 通过 Melosian Workplace 发起全球发行                  │
│                                                              │
│  环境  ● 国际站 workplace.melosian.com                        │
│        ○ 中国内地 workplace.melosian.cn                       │
│                                                              │
│  EMAIL                                                        │
│  [ producer@example.com                              ]        │
│  PASSWORD                                                     │
│  [ ••••••••••                                        ]        │
│                                                              │
│  [ CONNECT ]                      忘记密码 / 还没有账号？→     │
└──────────────────────────────────────────────────────────────┘
```

**OTP 第二阶段**（当 `auth-config.email_otp_enabled = true`）：

```
┌──────────────────────────────────────────────────────────────┐
│  VERIFICATION CODE                                            │
│  验证码已发送至 producer@example.com                           │
│  [ 0 0 0 0 0 0 ]  (数字键盘 · one-time-code 自动填充)          │
│  [ VERIFY & CONNECT ]        [ RESEND (58s) ]  [ 使用其他账号 ]│
└──────────────────────────────────────────────────────────────┘
```

**已连接态**：

```
┌──────────────────────────────────────────────────────────────┐
│  CONNECTED  ● producer@example.com · QUOTA 128 pts            │
│  [ 打开 Workplace ]  [ 重新登录 ]  [ 断开连接 ]                │
└──────────────────────────────────────────────────────────────┘
```

交互约束（沿用既有偏好）：
- 验证码「重发」按钮采用**双保险禁用**：CSS 视觉禁用（`pointer-events-none + opacity-40`） + JS 逻辑短路（`if (loading || resendIn > 0) return;`）。
- 错误码友好映射：`invalid_code` / `code_expired` / `too_many_attempts` / `otp_ticket_expired` / `rate_limited` / `email_service_unavailable`。
- 提交按钮三态：`CONNECT` → `VERIFY & CONNECT` → `CONNECTING…`。

### 4.2 发行配额页（RELEASE QUOTA）`/distribution/quota`

```
┌──────────────────────────────────────────────────────────────┐
│  [MONO 灰色] DISTRIBUTION                                     │
│  RELEASE QUOTA                                                │
│  发行配额                                                     │
│        ┌────────────────┐   ┌──────────────────────────┐      │
│        │  CURRENT        │   │ 业务提示 (琥珀金)         │      │
│        │  128  pts       │   │ 提交发行 = 基础费 + UPC + │      │
│        │  ≈ $1.28        │   │ ISRC×轨数 + SLA店×15      │      │
│        └────────────────┘   └──────────────────────────┘      │
│  [ 充值 / BUY MORE ] → 打开 Workplace /pricing                 │
│                                                              │
│  CONSUMPTION RECORDS                    [ 全部动作 ▾ ]        │
│  ┌──────────┬────────────┬──────────┬────────┬─────────────┐ │
│  │ TIME     │ ACTION     │ TARGET   │ POINTS │ BALANCE     │ │
│  ├──────────┼────────────┼──────────┼────────┼─────────────┤ │
│  │ 11-24 15: │ release    │ release#4│  -1    │ 129 → 128   │ │
│  │ 11-23 09: │ topup      │ billing#7│  +100  │ 29  → 129   │ │
│  └──────────┴────────────┴──────────┴────────┴─────────────┘ │
│                          [ 1 ] 2 3 … (每页 20)               │
└──────────────────────────────────────────────────────────────┘
```

### 4.3 发行列表页（MY RELEASES）`/distribution/releases`

```
┌──────────────────────────────────────────────────────────────┐
│  MY RELEASES                          [ + NEW RELEASE ]       │
│  [ 搜索标题/UPC ]            [ 状态 ▾ ]  [ 刷新 ]              │
│                                                              │
│  ┌────┬──────────────┬──────┬──────┬────────┬───────────┐    │
│  │ ▼  │ TITLE        │ TYPE │ #TRK │ STATUS │ SUBMITTED │    │
│  ├────┼──────────────┼──────┼──────┼────────┼───────────┤    │
│  │ ▸  │ Neon Heartbeat│ SINGLE│ 1  │ DRAFT  │ —         │    │
│  │ ▸  │ Midnight City │ EP   │ 4   │ PENDING│ 11-22 10:3│    │
│  │ ▸  │ First Light   │ ALBUM│ 10  │ PUBLISH│ 11-01 09:0│    │
│  └────┴──────────────┴──────┴──────┴────────┴───────────┘    │
└──────────────────────────────────────────────────────────────┘
```

> 状态徽标配色：`DRAFT` 灰 / `PENDING_REVIEW` 琥珀金 / `FIX_REQUIRED` 工业红 / `APPROVED` 蓝 / `SUBMITTED_TO_DSP` 青 / `PUBLISHED` 绿 / `BLOCKED` 红。

### 4.4 发行详情页 `/distribution/releases/:id`

```
┌──────────────────────────────────────────────────────────────┐
│  ◀ BACK      Neon Heartbeat            [ SINGLE ] [ DRAFT ]   │
│  封面缩略   UPC —(提交时分配)   CATALOGUE IMN0000000042       │
│                                                              │
│  PROGRESS   ●───●───○───○───○                                 │
│             DRAFT REVIEW APPROVED DSP PUBLISHED               │
│                                                              │
│  LINEUP (曲目)                    3 轨 · 总时长 09:12         │
│  ┌──┬────────────┬────────┬────────┬─────────┐               │
│  │# │ TITLE      │ ISRC   │ GENRE  │ LANG    │               │
│  └──┴────────────┴────────┴────────┴─────────┘               │
│                                                              │
│  [ 继续编辑 ]  (仅 DRAFT / FIX_REQUIRED 可见)                 │
│  REVIEW NOTES (若有退回意见)                                   │
└──────────────────────────────────────────────────────────────┘
```

### 4.5 发行创建向导（RELEASE BUILDER）`/distribution/release/new`

**严格对齐 Melosian Workplace 的 4 步统一工作流**，顶部步骤条 `1 CORE IDENTIFICATION · 2 METADATA & ENTITIES · 3 ASSET UPLOAD · 4 SUBMIT & REVIEW`，可点击回跳；仅 `DRAFT` / `FIX_REQUIRED` 状态可编辑，其余只读。

**严格门控（对齐上游）**：Step1 需标题（非空且非 `Untitled Release`）；Step2 需 `release_date >= today`；Step3 需已上传封面；Step4 需通过上游 QC（`_assert_release_submit_ready`：`title`、`cover_url`、`1 ≤ tracks ≤ 20`）且必选门店齐备。

```
STEP 1 · CORE IDENTIFICATION
  RELEASE TITLE*           [ ____________________ ]   （不得为 Untitled Release）
  RELEASE FORMAT*          ( SINGLE / EP / ALBUM / COMPILATION )  必填星号
  NOTICE                   上游托管说明：ISRC 由 Melosian Creation 管理、自动同步；
                           UPC 可在管理端审核流程中补录，此处无需填写编码
```

```
STEP 2 · METADATA & ENTITIES   （需 RELEASE DATE ≥ 今日 才可进入下一步）
  PRIMARY ARTIST*          [ 选择实体 ▾ ] [ + 新建艺人 ]
  LABEL                    [ 选择实体 ▾ ] [ + 新建厂牌 ]
  PUBLISHER                [ 选择实体 ▾ ] [ + 新建发行商 ] / 名称
                           （release_type = COMPILATION 时提示：合辑需多位主要艺人，
                             请通过下方 CONTRIBUTORS 以 Primary Artist 角色补充）
  RELEASE DATE*            [ 2026-11-28 ]  （≥ 今日，含上游要求说明）
  ORIGINAL DATE            [ 2026-11-24 ]
  LANGUAGE                 [ 选择 ▾ · 分「常用语言 / 全部语言」两组 ]
  CATALOGUE NUMBER         [ __________ ]
  PRIMARY GENRE / SUBGENRE [ 选择 ▾ ] / [ 选择 ▾ ]
  EXPLICIT                 [x] 含露骨内容 + 说明（露骨歌词/色情/暴力/毒品/攻击性内容，
                           DSP 将显示 Parental Advisory 标识）
  DOLBY ATMOS              [ ] 置灰禁用 + COMING SOON 徽章
                           + 说明（暂不可用，Atmos 交付关闭，不会提交至 DSP）
  RIGHTS                   PUBLISHER YEAR / COPYRIGHT HOLDER(_YEAR)
  CONTRIBUTORS（发行级）    role ∈ {Arranger, Composer, Conductor, Lyricist,
                                  Engineer, Mixer, Orchestra, Producer, Publisher}
                           + 角色提示（编曲 · 作词 · 作曲 · 制作 · 混音 · 母带 · 发行 …）
  TERRITORY                ( worldwide / select / deselect ) + COUNTRIES（可搜索）
  YOUTUBE CID DECLARATION  独立面板（位于门店上方，对齐上游 DISTRIBUTION 区块）：
                           [x] 启用 YouTube CID 声明（复选框）+ 说明（开启后 YouTube /
                               TikTok / Meta / Instagram / 指纹识别门店可上架；关闭则排除冲突门店）
                           YouTube CID 策略下拉（MONETIZE 推荐 / TRACK ONLY / BLOCK ALL）
                           + 选中项对应策略说明；声明关闭时策略下拉禁用
  CONTENT COPYRIGHT        标题带「必填」徽章
    DECLARATION*           下拉框（1–6 六项），未选择时显示占位「请选择声明…」
                           + 顶部声明说明 + 底部 ACR 指引
      4 = 已获授权（含翻唱）→ 须上传 License PDF
      5 = 合法采样/免版税  → 须上传 Proof of Purchase（PDF/JPG/PNG）
  STORES                   mandatory（自动锁定，标记 MANDATORY）/ SLA（需签约，标记 SLA）/
                           optional（Beatport 等标记 CONDITIONAL）
                           + 「必选已选：N/M」「缺少：…」计数
                           + 门店可用性规则图例（MANDATORY / SLA / CONDITIONAL）
                           + YouTube Premium 门店在 CID 声明开启时不可单独选择的说明
```

```
STEP 3 · ASSET UPLOAD   （需已上传封面才可进入下一步）
  COVER ART*   [ 上传 JPG/PNG/WEBP ] + 三条封面规范（尺寸/比例/内容限制）
  曲目工具行   [ 从备选作品导入 ]  [ 上传 WAV ]   标题计数 `N / 20`
  生成式 AI    批量声明下拉（应用到全部曲目）+ 说明：批量后仍可逐轨调整
  上传队列     逐文件进度卡（QUEUED → UPLOADING... → DONE / FAILED + 进度条 + CLEAR）
  曲目列表（1–20 轨，仅未压缩 WAV 44.1kHz/16-bit PCM）
    行内：序号 / 标题 / ISRC / PLAY·PAUSE 试听（音频缺失时显示 AUDIO REQUIRED）
    展开：LANGUAGE（常用/全部两组 + 语言校验说明）
          GENRE / SUBGENRE（+ 子流派保存时校验说明）
          AI DECLARATION（none|partly|all）
          MIX NAME（+ DSP 显示为「标题（Mix Name）」说明）
          KEYWORDS / CAPTION / EXPLICIT / ALBUM ONLY
          CREDITS（曲目级贡献者 + 数量角标 + 覆盖发行级说明）
  CREDITS 弹窗/区段  曲目级贡献者可覆盖或区别于发行级演职员
```

```
STEP 4 · SUBMIT & REVIEW
  SUMMARY               全量摘要：标题 / 类型（友好名）/ 主要艺人 / 厂牌 / 发行商 /
                        发行日期 / 原始发行日期 / 目录号 / 流派 / 子流派 / 语言 /
                        区域模式 / 版权方 / 露骨内容 / 曲目数 / 门店数 / 内容声明
  REQUIREMENTS 清单     ✓ Title  ✓ Cover  ✓ 1–20 轨  ✓ 主要流派  ✓ 发行日期
                        ✓ 必选门店  ✓ 内容声明  ✓ QC  + 行「将扣除的发行配额：N」
  SUBMISSION FLOW       四步说明（提交 → PENDING_REVIEW 扣配额 / 审核通过 → APPROVED /
                        管理员标记已提交 → SUBMITTED_TO_DSP / 上游回报发行 → PUBLISHED）
  DISTRIBUTION SYNC     发行 External ID / 同步模式（LOCAL / UPSTREAM / NOT SUBMITTED /
                        AWAITING ADMIN APPROVAL / APPROVED · AWAITING UPSTREAM TRANSMISSION）
                        / 已同步曲目 n/N / 已同步实体数 + 刷新按钮 + 同步错误块
  QC PRE-CHECK          [ 运行预检 ] → 列出阻断项
  配额预估              基础 1 + UPC 1 + ISRC×n + SLA×m = __ pts（余额 __ pts）
  [ SUBMIT RELEASE ]    仅当 REQUIREMENTS 全绿时可点击；提交前先落盘当前表单
```

**与上游一致的强约束**：上游 `submitRelease()` 无二次确认弹窗，直接提交；本实现保持同样交互，通过「REQUIREMENTS 全绿 + 提交前自动保存表单 + 提交后只读」降低误操作风险。

#### 4.5.1 与上游对齐的规则常量与交互增强

| 项 | 取值 / 说明 |
|---|---|
| CONDITIONAL 门店 | `["6","8","12"]`（Beatport / Traxsource / Junodownload）：需 Dance 流派 + 已审核厂牌，标记 `CONDITIONAL` |
| YouTube 相关门店 | `YOUTUBE_PREMIUM_ONLY_STORE_ID="87"`、`YOUTUBE_CID_BUNDLE_STORE_ID="77"`、`YOUTUBE_FALSE_EXCLUDED_STORE_IDS=["77","65","81","80"]` |
| SLA | `SLA_ENABLED=false`：AirTone 不销售 SLA 计划，标准发行不可选 SLA 门店（仍显示并标记 `SLA`） |
| 常用语言 | `zxx, en, zh, cmn, cmn_hans, cmn_hant, es, es_419, ja, ko, vi, la`，其余归入「全部语言」 |
| 上传进度 | AirTone 后端为「本地 → 本地 API」整批 FormData 转发，无法取到字节级进度；队列按文件阶段展示 `QUEUED → UPLOADING... → DONE / FAILED`，不使用伪造百分比动画 |
| 曲目试听 | 曲目 `audio_url` 为上游私有 key，需经 `GET /api/distribution/assets/preview?key=` 换取签名 URL 后播放；取不到时提示「试听需要可用的签名地址」 |
| 备选作品导入 | `GET /api/distribution/works`（搜索/状态/是否有内容/分页）多选后 `POST /api/distribution/releases/{id}/tracks/from-works`，受 20 轨上限约束 |
| 曲目数上限 | 20（`AIRTONE_DISTRIBUTION_MAX_TRACKS`，上游同名硬限制） |


### 4.6 我的实体页（MY ENTITIES）`/distribution/entities`

管理发行元数据中使用的实体（艺人 / 厂牌 / 发行商 / 贡献者）。上游同时返回「自己创建的私有实体」与「平台全局实体」，二者以归属标签区分，全局实体只读。

```
┌──────────────────────────────────────────────────────────────┐
│  [MY ENTITIES]  我的实体                                       │
│  管理发行中使用的艺人、厂牌、发行商与贡献者实体。                │
│                                    [ 刷新 ]  [ + 新建实体 ]   │
├──────────────────────────────────────────────────────────────┤
│  [艺人] [厂牌] [发行商] [贡献者]              🔍 搜索名称      │
├──────────────────────────────────────────────────────────────┤
│  NAME                     COUNTRY  SCOPE   CANONICAL  SYNC    │
│  ◯ Rita Alcázar / ARTIST   ES       🔒私有   —        已同步   │
│  ◯ Candela Ríos / ARTIST   ES       🌐全局   —        已同步   │
└──────────────────────────────────────────────────────────────┘
```

- **类型 Tab**：artist / label / publisher / contributor（对应上游 `type`，必填）。
- **归属**：`owner_id` 存在为「私有」（可编辑/删除/传头像）；为空为「全局」（仅「查看」）。
- **操作**：私有实体 → 编辑（弹窗改名称 / 国家 / **DSP 关联设置** / 上传头像 / **分销同步**）、删除（二次确认）；全局实体 → 查看（只读，含外部平台资料）。

**新建 / 编辑弹窗**：

```
┌──────────────────────────────────────────────────────────┐
│  NEW ENTITY / EDIT ENTITY                        [ X ]   │
│  名称*        [______________________________________]   │
│  国家/地区    [______________________________________]   │
│  头像         ◯  [ 上传头像 ]        （仅编辑态）          │
│  DSP 关联设置                                             │
│   ┌ SPOTIFY ──────────┐  ┌ APPLE_MUSIC ─────┐            │
│   │ ID   [__________] │  │ ID   [_________] │            │
│   │ URL  [__________] │  │ URL  [_________] │            │
│   └───────────────────┘  └──────────────────┘            │
│   ┌ YOUTUBE_MUSIC ────┐  ┌ AMAZON_MUSIC ────┐            │
│   │ ID   [__________] │  │ ID   [_________] │            │
│   │ URL  [__________] │  │ URL  [_________] │            │
│   └───────────────────┘  └──────────────────┘            │
│   ┌ DEEZER ───────────┐                                  │
│   │ ID   [__________] │                                  │
│   │ URL  [__________] │                                  │
│   └───────────────────┘                                  │
│  分销同步   ID 30290 · 已同步                    [ SYNC ]  │
│                        （仅编辑态）                       │
│  外部平台资料 （只读，编辑时展示）                          │
│                        [ CANCEL ]  [ SAVE ]              │
└──────────────────────────────────────────────────────────┘
```

**DSP 关联设置**（对齐上游 `notes.dsp`）：

- 固定 **5 个平台**，键名为大写：`SPOTIFY` / `APPLE_MUSIC` / `YOUTUBE_MUSIC` / `AMAZON_MUSIC` / `DEEZER`；每个平台含 `ID` 与 `URL` 两个字段。
- 写入规则与上游一致：**仅非空平台写入** `notes.dsp.{平台}`；全部为空时移除 `notes.dsp` 键。
- **表单不暴露 `notes`**（对齐上游：上游 `notesText` 仅为隐藏载体，无可见输入框）。编辑时 `notes` 中除 `dsp` 外的键原样保留并在保存时回写，避免丢失上游数据。
- 其中 `SPOTIFY` / `APPLE_MUSIC` / `AMAZON_MUSIC` / `DEEZER` 会被上游同步映射消费；`YOUTUBE_MUSIC` 上游暂不消费，仅本地留存（依上游现状保持 5 个，不做删减）。

**分销同步**（仅编辑态）：

- 展示分销 ID（`move_music.external_id`）与同步状态（`move_music.sync_status`）。
- `SYNC` 按钮手动触发该实体向 Move Music（发行侧）同步；成功后原地刷新状态。
- 厂牌（`label`）**必须已上传 Logo（头像）** 才能同步，否则上游拒绝。

### 4.7 发行收益页（MY REVENUE）`/distribution/revenue`

汇总各门店销售数据，展示总销量、去重曲目数、门店分布与逐条销售流水。

```
┌──────────────────────────────────────────────────────────────┐
│  [MY REVENUE]  发行收益                                       │
│  汇总各门店销售数据，展示总销量、曲目数、门店分布与流水。        │
│                                                    [ 刷新 ]   │
├──────────────────────────┬───────────────────────────────────┤
│  TOTAL SALES · 总销量     │  TRACKS · 曲目数                   │
│  1,234                   │  56                                │
│  全部门店累计销售次数      │  产生销售记录的去重曲目数           │
├──────────────────────────┴───────────────────────────────────┤
│  BY STORE · 门店分布                                           │
│  Spotify ████████  620   Apple Music ████  310   …            │
├──────────────────────────────────────────────────────────────┤
│  RECENT SALES · 销售流水                                       │
│  DATE        ISRC           STORE       TERRITORY   SALES     │
│  2026-11-20  USRC17607839   Spotify     US          42        │
└──────────────────────────────────────────────────────────────┘
```

---

## 5. 核心流程

### 5.1 连接账号流程

```
未连接 → 输入邮箱/密码 → POST /api/auth/login
   ├─ 直接返回 token           → 建立会话
   └─ 返回 otp_required        → 显示验证码输入 → POST /api/auth/login/verify-otp → 建立会话
建立会话后 → GET /api/mobile/v1/quota/balance → 顶部显示余额
```

### 5.2 发行创建与提交流程

```
NEW RELEASE → 创建草稿(GET /release/new，解析重定向取 release_id)
 → Step1 PATCH 元数据 → Step2 上传曲目 → Step3 封面 + 逐轨元数据 + 声明
 → Step4 预检(qc-guard) + 配额预估 → 提交(POST submit)
 → 状态转 PENDING_REVIEW → 返回列表并在详情页展示进度
```

### 5.3 状态回读

列表 / 详情通过 `GET /api/mobile/v1/releases`、`/releases/{id}`、`/releases/{id}/progress` 拉取，展示状态机进度条。

---

## 6. 业务规则与前置校验（源自上游，AirTone 前置拦截）

> 以下规则是上游提交时的硬校验；AirTone 在向导中**前置校验并给出即时提示**，减少提交失败。

### 6.1 发行级

| 规则 | 说明 |
|---|---|
| 标题必填且不得为 `Untitled Release` | |
| 封面必传 | JPG / PNG / WEBP，≤ 10MB |
| 曲目 1–20 轨 | |
| `RELEASE DATE` 默认今日 + 3 个工作日 | |
| `CONTENT DECLARATION`（1–6）必填 | 4 需 License PDF；5 需购买证明 |
| `COPYRIGHT HOLDER` 非空 | |
| 非 `COMPILATION` 类型不得存在多主艺人 | |
| 单曲（1 轨）发行标题须等于曲目标题 | |

### 6.2 曲目级

| 规则 | 说明 |
|---|---|
| 每轨必须有音频 | 提交时要求为**本地上传的 WAV**；规格 44.1kHz / 16-bit |
| AI 声明必填 | `none` / `partly` / `all` |
| 流派必填 | `genre_code` |
| 语言必填 | 纯音乐用 `ZXX` |
| `Composer` 必填 | |
| 有人声（language ≠ zxx）须有 `Lyricist` | |
| 贡献者必须可解析 | `name` / `entity_name` / `entity_id` 至少其一 |

### 6.3 QC 预检（提交前展示）

| 检查 | 规则 |
|---|---|
| Apple 风格指南 3.8 | 多轨曲目标题禁止 `Title Track N`，应用 `Title, Pt. N` |
| 流派一致性 | 发行主流派须命中至少一个曲目的 Main Genre |
| 撞名 | 发行级 Main/Sub Genre 不得与曲目级同名（大小写不敏感） |

### 6.4 上传规格

| 类型 | 规格 |
|---|---|
| 封面 | JPG / PNG / WEBP，≤ 10MB，magic bytes 校验 |
| 音频 | **WAV 44.1kHz / 16-bit**，单轨 ≤ 159MB，SHA256 去重 |
| 文档证据 | License = PDF；购买证明 = PDF/JPG/PNG；≤ 20MB |

---

## 7. 配额规则（RELEASE QUOTA）

- 单位：**1 pt = 1 美分（USD）**。
- 扣费动作与默认点数：

| 动作 | 点数 | 触发时机 |
|---|---|---|
| `release` | 1 | 提交发行基础费 |
| `upc_allocate` | 1 | 发行无 UPC 时自动分配 |
| `isrc_allocate` | 1 / 轨 | 每条缺少 ISRC 的曲目 |
| `sla_store` | 15 / 店 | 每个 SLA 店铺 |
| `entity_create` | 1 | 新建艺人 / 厂牌实体 |

- 结算顺序：`release` → `upc_allocate` → `isrc_allocate` → `sla_store`。
- 余额不足 → 提交被拒（上游 403 `Insufficient release quota`），AirTone 提交前预估并提示。
- 退还：发行被拒时退还（**SLA 店费不退**）。
- 充值：跳转 Workplace `/pricing`（支付宝 / 微信 / Stripe / PayPal），AirTone 不处理支付。

---

## 8. 状态机与展示映射

| 上游状态 | 展示文案 | 徽标色 | AirTone 可操作 |
|---|---|---|---|
| `DRAFT` | 草稿 | 灰 | 继续编辑 / 提交 |
| `PENDING_REVIEW` | 审核中 | 琥珀金 | 只读 |
| `FIX_REQUIRED` | 需修改 | 工业红 | 继续编辑 / 重新提交 |
| `APPROVED` | 通过 | 蓝 | 只读 |
| `SUBMITTED_TO_DSP` | 分发中 | 青 | 只读 |
| `PUBLISHED` | 已上线 | 绿 | 只读 |
| `BLOCKED` | 已阻塞 | 红 | 只读 |

### 8.1 详情页进度呈现（单条进度条 · MMD 为准）

发行详情页 `PROGRESS` 区块只保留**一条进度条**，规则如下：

- 发行尚未进入分发阶段（无 MMD 状态，或本地为 `FIX_REQUIRED` / `BLOCKED` 失败态）时，进度条为本系统 5 步状态机：`DRAFT → PENDING_REVIEW → APPROVED → SUBMITTED_TO_DSP → PUBLISHED`。
- 一旦上游 MMD（Move Music Distribution）返回分发状态，进度条**以 MMD 为准**切换为其 7 步轨道：`offline → ready → approval → locked → delivering → distributed → live`。

两条状态分别以只读信息行展示：**本系统状态**（本地状态机）与**分发状态**（MMD）。MMD 状态一律经本地化映射，**不得直接暴露上游内部码**。

| MMD 状态 | 展示文案 | 说明 |
|---|---|---|
| `offline` | 完整性校验中 | 主线 |
| `ready` | 待分发 | 主线 |
| `approval` | QC 审核中 | 主线 |
| `locked` | 处理中 | 主线 |
| `delivering` | 投递中 | 主线 |
| `distributed` | 已分发 | 主线 |
| `live` | 已上架 | 主线 |
| `takedown_request` / `taken_down` | 已申请下架 / 已下架 | 分支态 |
| `re_delivery-editing` / `re_delivery-delivery` | 再投递（编辑中）/ 再投递中 | 分支态 |
| `unlocked` | 已解锁 | 分支态 |

---

## 9. 术语表

| 术语 | 含义 |
|---|---|
| RELEASE | 发行单（SINGLE / EP / ALBUM / COMPILATION） |
| LINEUP | 发行的曲目编排集合 |
| TRACK | 曲目 |
| ASSET | 素材（音频 / 封面 / 证据文件） |
| CANDIDATE WORKS / ALBUMS | Workplace 从主站同步的候选素材 |
| ENTITY | 艺人 / 厂牌 / 出版商实体 |
| DSP | 数字流媒体平台（Spotify / Apple Music 等） |
| DSP PROFILES | 实体在各大 DSP 上的 ID / URL 关联信息，存储于实体 `notes.dsp` |
| MMD | Move Music Distribution，Workplace 侧的发行分发子系统 |
| RELEASE QUOTA | 发行配额（点数） |

---

## 10. 边界与异常场景

| 场景 | 处理 |
|---|---|
| 未连接账号 | 进入分组时引导至连接页 |
| Token 过期（401） | 静默重登；失败则回到连接页 |
| OTP 验证码错误 / 过期 | 就地提示，不清空密码输入 |
| 配额不足 | 提交前预估提示；提交被拒则引导充值 |
| 音频非 44.1kHz/16bit | 本地前置拦截并说明原因 |
| 音频重复（SHA256 命中） | 提示该音频已在库中，禁止重复上传 |
| 缺 Composer / Lyricist | 向导内联报错定位到具体曲目 |
| DSP 平台 ID / URL 为空或格式非法 | 不阻断保存（非空即写入 `notes.dsp`），合法性由上游同步时校验 |
| 实体分销同步失败（上游 4xx / 5xx） | 就地提示错误文案，保留弹窗与已填内容，可重试 |
| 厂牌未上传 Logo 直接同步 | 上游拒绝（`Label logo (avatar) is required`），AirTone 本地化提示先上传头像 |
| 上游不可用（503） | 提示稍后重试，不误清本地会话 |

---

## 11. 验收标准

1. 可用 Workplace 账号在 AirTone 内完成登录（含 OTP 两阶段）。
2. 可见配额余额与消费流水。
3. 可见 MY RELEASES 列表与详情/进度。
4. 可完整创建并提交一条发行（DRAFT → PENDING_REVIEW），提交后上游可见。
5. 所有硬校验在 AirTone 侧前置触发并给出明确提示。
6. 全量文案 zh / en / ja 三语对齐，无硬编码中文。
7. 不修改 Melosian Workplace 任何代码。
8. 可在「我的实体」新建 / 编辑弹窗维护 5 个 DSP 平台的 ID / URL（写入 `notes.dsp`），并可对私有实体触发分销同步。

---

## 12. 里程碑

| 阶段 | 交付 |
|---|---|
| M1 | 基础设施 + 鉴权（登录 / OTP / 会话 / 加密存储） |
| M2 | P0 只读：RELEASE QUOTA + MY RELEASES 列表/详情 |
| M3 | P1 写入：RELEASE BUILDER 向导（严格对齐上游 4 步统一工作流：核心标识 → 元数据与实体 → 素材上传 → 提交与预检） |
| M4 | 实体/流派、错误映射、Modal、三语补齐、契约测试与联调 |
