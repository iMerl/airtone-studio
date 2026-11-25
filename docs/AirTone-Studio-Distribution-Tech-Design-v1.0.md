# AirTone Studio - 发行模块技术方案（Distribution Tech Design）

> 文档版本：v1.0
> 创建日期：2026-11-24
> 最后更新：2026-11-24
> 状态：提案版（待确认）
> 关联文档：[AirTone-Studio-Distribution-PRD-v1.0.md](./AirTone-Studio-Distribution-PRD-v1.0.md)
> 集成路线：**A —— 复用 Melosian Workplace 现有内部 API，不改动上游**
> 上游系统：Melosian Workplace（FastAPI + SQLAlchemy + Jinja2）
> 上游源码参考：`/Users/jamesxia/workplace/melosian-workplace`

---

## 1. 架构总览

```
┌─────────────────────────────────────────────┐
│  AirTone Web (React 19 + Vite)              │
│  Distribution: Account / Quota / Releases   │
│  React Router: /distribution/*              │
└───────────────┬─────────────────────────────┘
                │ 本机 HTTP（127.0.0.1），走既有 ApiKeyContext
                ▼
┌─────────────────────────────────────────────┐
│  AirTone API (NestJS 11, Fastify)           │
│  modules/distribution:                      │
│   ├─ distribution.controller  (/api/distribution/*)   ← 前端入口
│   ├─ distribution.service     (业务编排)              │
│   ├─ workplace.client         (上游唯一出口)          │
│   ├─ workplace-session.service(登录 / OTP / token)    │
│   └─ distribution.repository  (本地映射持久化)         │
│  settings-kv: 加密保存账号与 token                     │
└───────────────┬─────────────────────────────┘
                │ HTTPS + Authorization: Bearer <token>
                ▼
┌─────────────────────────────────────────────┐
│  Melosian Workplace                         │
│  /api/auth/*           登录 / OTP / me       │
│  /api/release/*        发行读写（内部 API）   │
│  /api/me/entities      实体（CRUD + 头像）     │
│  /api/move-music/sync/entities  实体 → MMD 同步 │
│  /api/genres           流派                   │
│  /api/mobile/v1/*      只读网关（配额/发行）   │
│  /release/new          草稿创建（302 重定向）  │
└─────────────────────────────────────────────┘
```

### 1.1 为什么必须由 AirTone 后端代理（而非前端直连）

| 原因 | 依据 |
|---|---|
| CORS 限制 | 上游 `CORS_ALLOW_ORIGINS` 默认仅放行自身域名（`app/config.py` L45-L46），桌面端浏览器直连会被拦 |
| 凭证安全 | 账号密码与 token 不得落到前端 localStorage；须由本地后端加密存储 |
| 本地持久化与 ID 映射 | 遵循"外部同步数据必须先在本地持久化并建立 ID 映射"原则 |
| 契约隔离 | 上游为**非官方对外契约**的内部 API，全部调用收口在一个 client 模块，便于上游变更时单点适配 |

---

## 2. 技术约束

| 约束 | 说明 |
|---|---|
| 上游无对外发行写 API | 发行创建只经 `GET /release/new`（302）；无 `POST /api/releases` |
| 登录为主站代理 | `AUTH_MODE=main`：token 为主站签发，Workplace 每请求回源主站 `/api/auth/me` 校验（`app/dependencies.py` L126-L195） |
| 登录含 OTP | 主站已启用邮箱验证码，`POST /api/auth/login` 可能返回 `otp_required` |
| Bearer 全通用 | 所有 `/api/*` 端点接受 `Authorization: Bearer`（`app/dependencies.py` L47-L54） |
| 存储后端双轨 | `STORAGE_BACKEND=local|oss`；采用**表单直传端点**可同时兼容两者 |
| 数据层 | AirTone 使用 `sql.js`(WASM) + TypeORM，必须显式 class 数组导入 entities 并新增 migration |
| 版本口径 | 不改动版本号逻辑；沿用 API 侧 `app-version.ts` |

---

## 3. AirTone 后端设计（`apps/api`）

新增模块 `src/modules/distribution/`：

| 文件 | 职责 |
|---|---|
| `distribution.module.ts` | 模块注册（imports: SettingsModule, LicenseModule） |
| `distribution.controller.ts` | 暴露 `/api/distribution/*` 给前端 |
| `distribution.service.ts` | 业务编排：账号、配额、发行 CRUD、提交 |
| `workplace.client.ts` | **上游 HTTP 唯一出口**：拼 URL、带 Bearer、错误归一化 |
| `workplace-session.service.ts` | 登录两阶段、OTP、token 生命周期与刷新 |
| `distribution.repository.ts` | 本地映射读写（entity 操作） |
| `dto/` | 内部 DTO（与 `packages/shared` 对齐） |

### 3.1 AirTone 对外 API（前端 → 本地后端）

| 方法 | 路径 | 说明 |
|---|---|---|
| `GET` | `/api/distribution/account` | 查询连接状态（含余额摘要） |
| `POST` | `/api/distribution/account/login` | 提交邮箱/密码 → 返回 `{needsOtp}` 或 `{connected}` |
| `POST` | `/api/distribution/account/verify-otp` | 提交 `{otpTicket, code}` → 建立会话 |
| `POST` | `/api/distribution/account/logout` | 断开连接、清凭证 |
| `POST` | `/api/distribution/account/resend-code` | 重发验证码（若上游支持，见 R3） |
| `GET` | `/api/distribution/quota` | 余额 |
| `GET` | `/api/distribution/consumptions` | 消费流水（分页 / 动作筛选） |
| `GET` | `/api/distribution/releases` | 发行列表（分页 / 状态筛选） |
| `GET` | `/api/distribution/releases/:id` | 发行详情 + 进度 |
| `POST` | `/api/distribution/releases` | 创建草稿（返回 releaseId） |
| `PATCH` | `/api/distribution/releases/:id` | 更新发行元数据 |
| `POST` | `/api/distribution/releases/:id/cover` | 上传封面（multipart 透传） |
| `POST` | `/api/distribution/releases/:id/tracks` | 上传曲目（multipart 透传） |
| `PATCH` | `/api/distribution/releases/:id/tracks/:trackId` | 更新曲目元数据 |
| `PUT` | `/api/distribution/releases/:id/tracks/:trackId/contributors` | 更新曲目贡献者 |
| `POST` | `/api/distribution/releases/:id/tracks/reorder` | 曲目排序 |
| `GET` | `/api/distribution/releases/:id/qc-guard` | QC 预检 |
| `POST` | `/api/distribution/releases/:id/submit` | 提交发行 |
| `GET` | `/api/distribution/revenue` | 发行收益汇总 + 销售流水（分页） |
| `GET` | `/api/distribution/entities` | 实体列表（type 必填，支持 q / limit） |
| `POST` | `/api/distribution/entities` | 新建实体（扣配额，同名同类型返回 409） |
| `GET` | `/api/distribution/entities/:id` | 实体详情（全局实体只读） |
| `PATCH` | `/api/distribution/entities/:id` | 更新实体（非 owner 403） |
| `DELETE` | `/api/distribution/entities/:id` | 删除实体 |
| `POST` | `/api/distribution/entities/:id/avatar` | 上传实体头像（multipart 透传，JPG/PNG/WEBP ≤5MB） |
| `POST` | `/api/distribution/entities/:id/sync` | 触发实体向 Move Music（发行侧）同步（body `{force?}`），返回同步后的实体详情 |
| `GET` | `/api/distribution/genres` | 流派列表 |
| `GET` | `/api/distribution/territories` | 发行区域目录（本地快照 `apps/api/assets/territories.json`） |
| `GET` | `/api/distribution/languages` | 语言目录（本地快照 `apps/api/assets/languages.json`） |
| `GET` | `/api/distribution/dsp-rules` | DSP 上架门店规则（透传上游 `GET /api/move-music/dsp-rules`） |
| `POST` | `/api/distribution/releases/:id/declaration-evidence` | 上传内容版权声明证据（multipart：`evidence_type` + `file`；`license` 仅 PDF，`proof_of_purchase` 支持 PDF/JPG/PNG） |
| `GET` | `/api/distribution/works` | 备选作品列表（`page` / `page_size` / `keyword` / `status` / `has_content`），透传上游 `GET /api/workplace/works` |
| `POST` | `/api/distribution/releases/:id/tracks/from-works` | 从备选作品批量加轨（body `{work_asset_ids:number[]}`，1–20，仅 DRAFT/FIX_REQUIRED） |
| `GET` | `/api/distribution/releases/:id/sync-status` | 分销同步状态（发行映射 / 曲目映射 / 实体映射 / sync_job / last_error） |
| `GET` | `/api/distribution/assets/preview?key=` | 私有资源签名预览地址（`{url:string|null}`），用于曲目试听 |

> 说明：`/tracks/reorder` 与 contributors 用 PUT/POST 均可，实现时以 REST 语义统一；上表为建议契约。

### 3.2 上游调用出口（`workplace.client.ts`）关键方法

```ts
class WorkplaceClient {
  // 账号
  authConfig(): Promise<{ emailOtpEnabled: boolean; tokenEndpointExempt: boolean }>
  login(email, password): Promise<LoginResult>            // access_token | otp_required
  verifyOtp(otpTicket, code): Promise<TokenPayload>
  me(token): Promise<UserPayload>

  // 只读（优先移动网关）
  quotaBalance(): Promise<QuotaBalance>
  consumptions(params): Promise<Paged<QuotaConsumption>>
  myReleases(params): Promise<Paged<ReleaseSummary>>
  releaseDetail(id): Promise<ReleaseDetail>
  releaseProgress(id): Promise<{ steps; current }>

  // 写（内部 API）
  createDraft(): Promise<number>                          // GET /release/new，解析 Location
  getRelease(id): Promise<ReleaseResponse>
  patchRelease(id, body): Promise<ReleaseResponse>
  uploadCover(id, file): Promise<ReleaseResponse>
  uploadTracks(id, files): Promise<ReleaseResponse>
  patchTrack(id, trackId, body): Promise<ReleaseResponse>
  updateContributors(id, trackId, body): Promise<ReleaseResponse>
  reorderTracks(id, body): Promise<ReleaseResponse>
  qcGuard(id): Promise<QcGuardResult>
  submitRelease(id): Promise<SubmitResult>

  // 备选作品 / 试听 / 同步
  listWorks(params): Promise<Paged<WorkAsset>>            // GET /api/workplace/works
  addTracksFromWorks(id, ids): Promise<ReleaseResponse>   // POST /api/release/{id}/tracks/from-works
  syncStatus(id): Promise<SyncStatus>                     // GET /api/release/{id}/sync-status
  assetPreview(key): Promise<{ url: string | null }>      // GET /api/assets/preview → 302 Location

  // 目录
  listEntities(params): Promise<Paged<EntitySummary>>
  createEntity(body): Promise<EntitySummary>
  getEntity(id): Promise<Record<string, unknown>>
  updateEntity(id, body): Promise<Record<string, unknown>>
  uploadEntityAvatar(id, file): Promise<Record<string, unknown>>   // POST /api/me/entities/{id}/avatar
  syncEntity(id, opts?): Promise<Record<string, unknown>>          // POST /api/move-music/sync/entities/{id}
  listGenres(): Promise<Genre[]>
}
```

---

## 4. 数据模型（AirTone 本地持久化）

新增两个 TypeORM 实体（`apps/api/src/database/entities/`），并新增 migration。

### 4.1 `distribution_account`（单账号，加密凭证）

| 字段 | 类型 | 说明 |
|---|---|---|
| `id` | int PK | |
| `base_url` | varchar | `https://workplace.melosian.com` 或 `.cn` |
| `email` | varchar | 账号邮箱 |
| `token_enc` | text | 加密后的 access_token（AES-256-GCM） |
| `token_expire_at` | datetime | 过期时间 |
| `user_nickname` | varchar | 展示用 |
| `user_role` | varchar | 用于界面提示（distributor 不允许发行） |
| `created_at` / `updated_at` | datetime | |

> 单账号即可满足桌面端场景；如需多账号，改为以 `email + base_url` 唯一键的多行表。

### 4.2 `distribution_release_link`（本地 ↔ 上游映射）

| 字段 | 类型 | 说明 |
|---|---|---|
| `id` | int PK | 本地自增 |
| `workplace_release_id` | int unique | 上游 `releases.id` |
| `title` | varchar | 便于离线展示 |
| `release_type` | varchar | SINGLE/EP/ALBUM/COMPILATION |
| `status` | varchar | 上游状态镜像 |
| `upc` | varchar | 提交后回填 |
| `local_source` | varchar | 来源（如 AirTone 任务 ID / 本地文件），用于溯源 |
| `last_synced_at` | datetime | 最近一次从上游同步时间 |
| `created_at` | datetime | |

> 遵循"本地优先 + ID 映射"：AirTone 侧不修改上游主站数据，仅镜像与映射。

Migration：新增 `17xxxxxxxxxx-AddDistribution.ts`（与现有 `1700000000001-Initial`、`1700000000002-UpdateIrAssets` 同风格），并在 `all-entities.ts` 显式登记两个实体 class。

---

## 5. 鉴权与 token 生命周期

### 5.1 登录时序

```
UI → AirTone API: POST /account/login {email,password}
AirTone → Workplace: GET /api/auth/auth-config        （决定是否 OTP）
AirTone → Workplace: POST /api/auth/login
   ├─ 200 {access_token, user}  → 加密存 token → 返回 {connected:true}
   └─ 200 {otp_required, otp_ticket, expires_in, resend_after}
                                 → 返回 {needsOtp:true, otpTicket, resendAfter}
UI → AirTone API: POST /account/verify-otp {otpTicket, code}
AirTone → Workplace: POST /api/auth/login/verify-otp
   └─ 200 {access_token, user}  → 加密存 token → 返回 {connected:true}
```

### 5.2 Token 生命周期

- 有效期取自上游配置（`ACCESS_TOKEN_EXPIRE_MINUTES`，当前 1440 = 24h）。
- AirTone 记录 `token_expire_at`；临近到期（如 < 30min）时在下次请求前提示或静默重登。
- 任一上游请求返回 **401** → 清除 token → 前端回到连接页。
- 上游 **503**（主站鉴权暂不可用，`app/dependencies.py` L171-L177）→ 提示稍后重试，**不**误清本地会话。

### 5.3 OTP 错误码映射

上游 OTP 错误 `detail` 为对象：`{code, message}`（见 `docs/Workplace-邮箱验证码兼容改造方案-20261113.md`）。

| 上游 code | AirTone 文案键 |
|---|---|
| `invalid_code` | `distribution.account.err.invalid_code` |
| `code_expired` | `distribution.account.err.code_expired` |
| `too_many_attempts` | `distribution.account.err.too_many` |
| `rate_limited` | `distribution.account.err.rate_limited` |
| `email_service_unavailable` | `distribution.account.err.mail_unavailable` |
| 401（otp_ticket 过期） | `distribution.account.err.session_expired` |

---

## 6. 上游接口完整清单

### 6.1 鉴权

| 方法 | 路径 | 请求 | 响应 | 备注 |
|---|---|---|---|---|
| GET | `/api/auth/auth-config` | — | `{email_otp_enabled, token_endpoint_exempt}` | 决定是否走 OTP |
| POST | `/api/auth/login` | `{email,password}` | `{access_token,…}` 或 `{otp_required,otp_ticket,…}` | |
| POST | `/api/auth/login/verify-otp` | `{otp_ticket,code}` | `{access_token, token_type, user}` | |
| POST | `/api/auth/email/send-code` | `{email,purpose}` | — | 重发（purpose 取值待确认，见 R3） |
| GET | `/api/auth/me` | — | `{id,email,nickname,role,is_active}` | 会话校验 |
| POST | `/api/auth/logout` | — | `{message}` | |

### 6.2 只读网关（移动端，信封 `{code,message,data,pagination}`）

| 方法 | 路径 | 用途 |
|---|---|---|
| GET | `/api/mobile/v1/quota/balance` | 配额余额 |
| GET | `/api/mobile/v1/quota/consumptions?action_type=&page=&page_size=` | 消费流水 |
| GET | `/api/mobile/v1/releases?status=&page=&page_size=` | 我的发行列表 |
| GET | `/api/mobile/v1/releases/{id}` | 发行详情 |
| GET | `/api/mobile/v1/releases/{id}/progress` | 发行进度 |
| GET | `/api/mobile/v1/me` | 用户信息（含配额摘要） |
| GET | `/api/revenue/my-summary` | 发行收益汇总（总销量 / 曲目数 / 门店分布） |
| GET | `/api/revenue/my-trends?page=&page_size=` | 销售流水（分页） |

### 6.3 发行写入（内部 API）

| 方法 | 路径 | 请求体 | 响应 |
|---|---|---|---|
| GET | `/release/new` | — | **302**，`Location: /release/{id}/edit` |
| GET | `/api/release/{id}` | — | `ReleaseResponse` |
| PATCH | `/api/release/{id}` | `ReleasePatchRequest` | `ReleaseResponse` |
| POST | `/api/release/{id}/cover` | multipart `file` | `ReleaseResponse` |
| POST | `/api/release/{id}/tracks/upload-bulk` | multipart `files[]`（仅 WAV，≤20） | `ReleaseResponse` |
| PATCH | `/api/release/{id}/tracks/{track_id}` | `TrackPatchRequest` | `ReleaseResponse` |
| POST | `/api/release/{id}/tracks/{track_id}/contributors` | `TrackContributorsPatch` | `ReleaseResponse` |
| POST | `/api/release/{id}/tracks/reorder` | `TrackReorderRequest` | `ReleaseResponse` |
| POST | `/api/release/{id}/tracks/from-works` | `{work_asset_ids:number[]}`（1–20） | `ReleaseResponse` |
| GET | `/api/assets/preview?key=` | — | **302**，`Location` 为 OSS 签名地址（key 非法则 4xx） |
| DELETE | `/api/release/{id}/tracks/{track_id}` | — | `ReleaseResponse` |
| GET | `/api/release/{id}/qc-guard` | — | `{ok, checks[]}` |
| POST | `/api/release/{id}/declaration-evidence` | multipart `evidence_type`（`license` / `proof_of_purchase`）+ `file` | `ReleaseResponse` |
| POST | `/api/release/{id}/submit` | — | `{message, remaining_quota, status, upc_assigned, isrc_assigned_count, next_step}` |
| GET | `/api/release/{id}/sync-status` | — | 状态同步信息 |

### 6.4 目录（我的实体）

用户侧实体接口**无移动网关信封**，直接返回 `{items}` / `{item}`；`type` 为必填（`artist` / `label` / `publisher` / `contributor`，非法值 400）。列表返回 owner 自己的 + 全局（`owner_id IS NULL`）实体。

| 方法 | 路径 | 用途 |
|---|---|---|
| GET | `/api/me/entities?type=&q=&limit=` | 实体列表（`limit` 上限 200） |
| POST | `/api/me/entities?type=` | 新建实体（body `{name, country?, notes?}`，扣配额；同名同类型 409） |
| GET | `/api/me/entities/{id}` | 实体详情（全局实体返回 403 `Read only`） |
| PATCH | `/api/me/entities/{id}` | 更新实体（body `{name, country?, notes?}`；非 owner 403） |
| DELETE | `/api/me/entities/{id}` | 删除实体（非 owner 403） |
| POST | `/api/me/entities/{id}/avatar` | 上传头像（multipart `file`，JPG/PNG/WEBP ≤5MB） |
| POST | `/api/move-music/sync/entities/{id}` | 触发实体向 Move Music 同步（非 `/api/me` 前缀）。body `{execute?: true, force?: false, method?: "patch"\|"put"}`；已有映射且 `force=false` 时直接返回 `{mode:"cached", external_id, idempotent:true}`；`label` 类型同步前必须有头像，否则 400 `Label logo (avatar) is required before Move Music label sync`；未配置 Move Music 时 503 |
| GET | `/api/genres` | 流派目录 |
| POST | `/api/genres/{code}/resolve` | 流派解析/校验 |
| GET | `/api/move-music/dsp-rules` | DSP 上架门店规则（`{items[], count, sla_cost}`；`items[]` 含 `is_mandatory` / `is_selectable` / `is_sla_plan` 等） |
| GET | `/static/territories.json` | 发行区域目录（AirTone 本地快照，对齐上游静态资源） |
| GET | `/static/languages.json` | 语言目录（AirTone 本地快照，对齐上游静态资源） |
| GET | `/api/workplace/works` | 候选单曲素材（用于 Builder 引入） |

> AirTone 仅集成用户侧实体 CRUD 与「实体 → Move Music」同步；管理员侧（`/api/admin/entities*`、canonical 映射、promote/demote）不集成。实体头像走 multipart 直传端点，OSS presign 路径不集成。

---

## 7. 字段映射（AirTone DTO ↔ Workplace）

### 7.1 发行（Release）

| AirTone 字段 | Workplace 字段 | 说明 |
|---|---|---|
| `title` | `title` | 不得为 `Untitled Release` |
| `releaseType` | `release_type` | SINGLE / EP / ALBUM / COMPILATION |
| `primaryArtistId` | `primary_artist_id` | 实体 ID |
| `labelId` | `label_id` | 实体 ID |
| `publisherId` | `publisher_id` | 实体 ID |
| `releaseDate` | `release_date` | `YYYY-MM-DD` |
| `originalDate` | `original_date` | |
| `language` | `language` | |
| `primaryGenre` | `primary_genre` | |
| `explicit` | `explicit` | bool |
| `upc` | `upc` | 提交时自动分配 |
| `catalogueNumber` | `catalogue_number` | 创建草稿时自动生成 |
| `territory` | `territory` | worldwide / select / deselect |
| `countries` | `countries` | string[] |
| `youtubeCidStrategy` | `youtube_cid_strategy` | MONETIZE / TRACK / BLOCK |
| `youtubeDeclaration` | `youtube_declaration` | bool |
| `contentDeclaration` | `content_declaration` | 1–6 |
| `declarationEvidence` | `declaration_evidence` | `{license, proof_of_purchase}` |
| `copyrightHolder` | `copyright_holder` | |
| `status` | `status` | 状态机 |
| `contributors` | `contributors` | 发行级贡献者 |

### 7.2 曲目（Track）

| AirTone 字段 | Workplace 字段 | 说明 |
|---|---|---|
| `title` | `title` | |
| `isrc` | `isrc` | 提交时自动分配 |
| `audioUrl` | `audio_url` | 上传后返回 |
| `durationMs` | `duration_ms` | |
| `language` | `language` | 纯音乐 `ZXX` |
| `genre` | `genre` | 展示名 |
| `genreCode` | `genre_code` | |
| `aiDeclaration` | `meta_data.ai_declaration` | none / partly / all |
| `contributors` | `contributors` | Composer 必填；有人声需 Lyricist |
| `contentHash` | `content_hash` | SHA256，去重 |

### 7.3 贡献者（Contributor）

| AirTone | Workplace | 说明 |
|---|---|---|
| `role` | `role` | 曲目级白名单：Arranger/Composer/Conductor/Lyricist/Engineer/Mixer/Orchestra/Producer/Publisher |
| `entityType` | `entity_type` | artist / publisher / contributor / label |
| `entityId` | `entity_id` | 二选一 |
| `name` | `name` | 无 entity 时必填 |

### 7.4 用户（User）

| Workplace | 用途 |
|---|---|
| `id` / `email` / `nickname` / `role` / `is_active` | 连接状态展示、角色限制提示 |

### 7.5 实体（Entity）

上游 `_entity_to_dict` → AirTone `EntityDetailDto`（列表与详情共用）：

| Workplace | AirTone | 说明 |
|---|---|---|
| `id` | `id` | |
| `name` / `normalized_name` | `name` | |
| `entity_type` | `entity_type` | 上游返回大写（如 `ARTIST`），AirTone 统一转小写对齐 `WORKPLACE_ENTITY_TYPE` |
| `owner_id` | `owner_id` / `is_global` | `owner_id` 为空即全局实体，前端只读 |
| `country` | `country` | |
| `avatar` | `avatar` / `avatar_url` | `avatar_url` 为可直接加载地址（外链透传 / 本地 `/static` 补前缀） |
| `notes` | `notes` | 自由 `dict`，**表单不暴露**（对齐上游：上游 `notesText` 仅为隐藏载体）。编辑时除 `dsp` 外的键原样保留并回写；`notes.dsp` 由 DSP 关联设置区块维护（见下行） |
| `notes.dsp` | `notes.dsp` | 实体 DSP 关联资料（上游 DSP PROFILES）：`{ SPOTIFY\|APPLE_MUSIC\|YOUTUBE_MUSIC\|AMAZON_MUSIC\|DEEZER: {id, url} }`。仅非空平台写入，全部为空时移除该键。其中 4 个平台（`SPOTIFY` / `APPLE_MUSIC` / `AMAZON_MUSIC` / `DEEZER`）被上游 `move_music_mapper` 消费为 `spotify_identifier` / `apple_identifier` / `amazon_music_identifier` / `deezer_identifier`；`YOUTUBE_MUSIC` 暂不消费 |
| `canonical_id` / `canonical_name` | `canonical_id` / `canonical_name` | 管理员侧维护 |
| `external_profiles[]` | `external_profiles[]` | `{platform, external_id, url, verified_at}` |
| `move_music` | `move_music` | `{external_id, sync_status, last_synced_at}`，未绑定为 `null`；由 §6.4 的同步端点写入 |

**错误码补充**：上游 409 `Entity already exists` → `CONFLICT`；404 → `NOT_FOUND`；扣配额不足 403 → `QUOTA_INSUFFICIENT`。

### 7.6 发行收益（Revenue）

| Workplace（`/api/revenue/*`） | AirTone | 说明 |
|---|---|---|
| `summary.total_sales` / `distinct_tracks` / `by_store[]` | `total_sales` / `track_count` / `by_store[]` | 汇总卡片与门店分布 |
| `trends[]`（`date` / `isrc` / `store` / `territory` / `sales`） | 销售流水分页 | 逐条销售记录 |

---

## 8. 上传设计

### 8.1 策略

统一使用**表单直传端点**，避免依赖 OSS 预签名开关：

| 类型 | 端点 | 约束 |
|---|---|---|
| 封面 | `POST /api/release/{id}/cover` | JPG/PNG/WEBP，≤10MB |
| 音频 | `POST /api/release/{id}/tracks/upload-bulk` | 仅 WAV，≤20 轨，44.1kHz/16-bit，单轨 ≤159MB |

### 8.2 前置校验（AirTone 本地，复用 `apps/api/src/dsp/wav.ts`）

1. 解析 WAV 头，校验 `sampleRate = 44100`、`bitsPerSample = 16`、未压缩 PCM；不合规**拒绝入列**并提示。
2. 计算 SHA256；如命中文档内已有曲目，提示重复并阻止。
3. 封面校验 MIME（magic bytes）与尺寸（建议 3000×3000）。

### 8.3 大文件与流式

- AirTone 后端以 `multipart/form-data` 流式转发到上游，避免整文件驻留内存；限制并发（如同时 ≤2 轨）。
- 失败可重试单轨；已成功曲目不回滚。

---

## 9. 前端实现（`apps/web`）

### 9.1 路由与文件

| 路由 | 文件 |
|---|---|
| `/distribution/account` | `pages/Distribution/Account/index.tsx` |
| `/distribution/quota` | `pages/Distribution/Quota/index.tsx` |
| `/distribution/revenue` | `pages/Distribution/Revenue/index.tsx` |
| `/distribution/entities` | `pages/Distribution/Entities/index.tsx` |
| `/distribution/releases` | `pages/Distribution/Releases/index.tsx` |
| `/distribution/releases/:id` | `pages/Distribution/Releases/Detail.tsx` |
| `/distribution/release/new` | `pages/Distribution/Release/Builder.tsx` |

- 在 `AppLayout.tsx` 的 `distribution` 分组下补 `Account / MY RELEASES / MY ENTITIES / RELEASE QUOTA / MY REVENUE` 导航项。
- 复用 `ApiKeyContext.fetchWithAuth` 调用本地 `/api/distribution/*`。

### 9.2 状态管理

- 使用既有 `SettingsContext` 风格，新增 `DistributionContext`：账号状态、余额、发行列表缓存。
- 向导步骤用本地 state 管理，草稿 `releaseId` 创建后缓存，刷新可恢复（依据 `distribution_release_link`）。
- **Release Builder 严格对齐上游 4 步统一工作流**：`1 CORE IDENTIFICATION → 2 METADATA & ENTITIES → 3 ASSET UPLOAD → 4 SUBMIT & REVIEW`，顶部步骤条可点击回跳。
- **严格门控（对齐上游）**：Step1 需 `title`（非空且非 `Untitled Release`）；Step2 需 `release_date >= today`；Step3 需已上传封面；Step4 需通过上游 QC（`_assert_release_submit_ready`：`title`、`cover_url`、`1 ≤ tracks ≤ 20`）且必选门店齐备。仅 `DRAFT` / `FIX_REQUIRED` 状态可编辑，其余只读。
- 门店选择按上游规则：`is_mandatory` 自动锁定、`is_sla_plan` 门店因 AirTone 不销售 SLA 计划而禁用、`youtube_declaration` 联动硬编码门店（store `87` 与 `[77, 65, 81, 80]` 排除、CID 套餐 `77` 锁定）。
- Builder 组件拆分（同文件内）：`StepBar` / `CoreStep` / `MetadataStep` / `ContributorsPanel` / `EvidenceUpload` / `StoresPanel` / `AssetsStep` / `TrackRow` / `SubmitStep`，`CandidatesModal` 由 `ReleaseBuilderPage` 挂载。
- `AssetsStep` 依赖两个父级回调：`onOpenCandidates()`（打开备选作品弹窗）与 `onResolvePreview(key)`（`api.assetPreview` → 签名 URL），后者透传给 `TrackRow` 供试听使用。
- 上传队列为纯前端「按文件阶段」状态（`QUEUED → UPLOADING... → DONE / FAILED`），不做字节级伪造进度：后端以一次 multipart 整批转发到上游 `upload-bulk`。
- Step4 的同步状态卡在挂载时请求 `api.syncStatus(releaseId)`；上游对不存在/无权限发行返回 404 时降级为 `null` 并显示 `sync_mode_no_record`，不阻塞页面。

### 9.3 组件复用

- `Modal`（危险确认）→ 复用/对齐 `EulaModal.tsx` 风格（Tailwind + 琥珀金/工业红）。
- 上传 → 复用 `DropZone.tsx` 与该风格的分片上传逻辑。
- 表格 → 沿用"紧凑行 + 可展开详情"双层结构。

---

## 10. i18n 规划

- 扩展现有 `i18n/locales/{zh,en,ja}/distribution.json`，新增命名空间：

```
distribution
├── account.{title, env_label, email, password, connect, verify, resend, disconnect, connected, err.*}
├── quota.{title, current, buy_more, consumption, columns.*, actions.*}
├── releases.{title, search, filter_status, new, columns.*, empty}
├── detail.{progress, steps.*, lineup, review_notes, back, local_status, distribution_status, mm_status.*}
├── builder.{gate.*, steps.{core,metadata,assets,submit}, core.*, metadata.*, assets.*, lineup.*, ai.*, roles.*, review.*, submit.*}
├── entities.{title, types.*, scope.*, columns.*, sync.*, form.{view_title, name, name_placeholder, country, country_placeholder, avatar, avatar_*, platforms, dsp_profiles, dist_title, dist_desc, dist_sync, dist_syncing, dist_synced, dist_id, cancel, save}}
├── status.{draft, pending_review, fix_required, approved, submitted_to_dsp, published, blocked}
└── errors.{quota_insufficient, wav_spec, duplicate_audio, missing_composer, missing_lyricist, ...}
```

- **三语 key 必须完全对齐**（zh/en/ja），禁止硬编码中文。

---

## 11. 配置项（`.env`）

| 变量 | 默认 | 说明 |
|---|---|---|
| `AIRTONE_WORKPLACE_BASE_URL` | `https://workplace.melosian.com` | 上游地址；`.cn` 部署切 `https://workplace.melosian.cn` |
| `AIRTONE_DISTRIBUTION_ENABLED` | `true` | 是否启用发行模块 |
| `AIRTONE_CREDENTIAL_SECRET` | — | 凭证加密密钥（AES-256-GCM），缺失则拒绝启动 |
| `AIRTONE_WORKPLACE_TIMEOUT_MS` | `20000` | 上游请求超时 |
| `AIRTONE_DISTRIBUTION_MAX_TRACKS` | `20` | 与上游一致 |

> 遵循"全局开关放 `.env`、默认稳妥"的既定偏好。

---

## 12. 安全

| 项 | 措施 |
|---|---|
| 凭证存储 | 密码不存储；token AES-256-GCM 加密存 `distribution_account.token_enc` |
| 日志脱敏 | 不打印 token / 密码；仅记录状态码与请求 id |
| 会话失效 | 上游 401 → 清 token 并回连接页 |
| 危险操作 | 提交发行、删除曲目 → Tailwind Modal 二次确认 |
| 传输 | 本地 127.0.0.1 → 上游 HTTPS；不信任环境代理（`trust_env=false` 风格） |

---

## 13. 错误处理与映射

| 上游响应 | AirTone 行为 |
|---|---|
| 400（校验失败） | 透传 `detail`，定位到向导对应字段 |
| 401 | 清 token，回连接页 |
| 403 `Insufficient release quota` | 提示配额不足 + 引导充值 |
| 403（distributor / 权限） | 提示当前账号角色不支持发行 |
| 400 `Label logo (avatar) is required before Move Music label sync` | 实体分销同步专用：提示先上传厂牌 Logo |
| 404（发行不存在） | 提示并返回列表 |
| 409（同账号重名等） | 提示冲突原因 |
| 422（参数校验） | 展示 `errors[]` 详情 |
| 503 `Move Music integration is not configured yet` | 实体分销同步专用：提示上游分发能力未开通 |
| 503（上游不可用） | 提示稍后重试，保留会话 |

---

## 14. 测试与验证

| 层级 | 内容 |
|---|---|
| 契约测试 | 对 `workplace.client` 关键端点做 mock + 真实连调（staging 账号） |
| 单元测试 | 状态映射、配额预估、错误码映射、WAV 前置校验 |
| 集成测试 | 全链路：登录 → 草稿 → 元数据 → 上传 → 预检 → 提交 → 状态回读 |
| 负向用例 | 非 44.1k/16bit、重复音频、缺 Composer/Lyricist、配额不足、OTP 错误码、实体同步缺厂牌 Logo、DSP 全空时不应残留 `notes.dsp` |
| 真实连调 | 用 workplace 账号走真实 HTTP（curl/脚本），对照上游返回验证 |

---

## 15. 任务拆解

| # | 任务 | 产出 |
|---|---|---|
| 1 | distribution 模块骨架 + 配置项 | 模块注册、`.env` 变量 |
| 2 | 加密存储 + 实体 + migration | `distribution_account`、`distribution_release_link` |
| 3 | `workplace.client` + 会话服务 | 登录/OTP/token、错误归一化 |
| 4 | 账号页（前端） | Account 页面 + i18n |
| 5 | 配额页（P0） | 余额 + 流水 |
| 6 | 发行列表/详情（P0） | 列表 + 详情 + 进度 |
| 7 | 草稿创建 + 核心标识 + 元数据/实体（P1） | Builder Step1/Step2（CORE IDENTIFICATION / METADATA & ENTITIES） |
| 8 | 封面 + 曲目上传 + 逐轨元数据 + 贡献者（P1） | Builder Step3（ASSET UPLOAD） |
| 9 | 摘要 + 要求清单 + 预检 + 配额预估 + 提交（P1） | Builder Step4（SUBMIT & REVIEW） |
| 10 | 实体/流派选择与新建 | 目录对接 |
| 11 | 实体 DSP 关联设置 + 分销同步 | 实体表单 `notes.dsp` 区块、`POST /api/distribution/entities/:id/sync` |
| 12 | 三语补齐 + 错误映射 + 联调 + 契约测试 | 收尾 |

---

## 16. 风险与对策

| # | 风险 | 对策 |
|---|---|---|
| R1 | 草稿创建仅 `GET /release/new` 302（无 POST 创建接口） | client 内 `redirect:'manual'` 解析 `Location`；封装为 `createDraft()`，上游变化时单点适配 |
| R2 | 依赖内部 API，上游可能演进 | 全部调用收口 `workplace.client`；关键端点契约测试；结构化错误透传 |
| R3 | OTP 重发通道 `purpose` 取值未在文档明确 | 实现前用真实账号验证 `/api/auth/email/send-code` 对登录场景的可用性；不可用则隐藏重发入口 |
| R4 | 配额不足导致提交失败 | 提交前预估（release+upc+isrc×轨+sla×店）并前置提示 |
| R5 | CORS 阻断前端直连 | 一律经 AirTone 后端代理 |
| R6 | 上传不合规 / 重复音频 | 本地 WAV 头校验 + SHA256 去重 |
| R7 | Token 24h 过期 | 记录 `token_expire_at`，临近到期提示/静默重登 |

---

## 17. 附录：上游关键源码索引

| 主题 | 位置（melosian-workplace） |
|---|---|
| 发行路由与端点 | `app/routers/release.py` |
| 发行 / 曲目模型 | `app/models.py`（Release L124-L171、Track L95-L122、ReleaseTrack L173-L187） |
| 状态与类型枚举 | `app/models.py`（ReleaseStatus L27-L34、ReleaseType L57-L61） |
| 请求/响应 Schema | `app/schemas.py`（ReleasePatchRequest L145-L171、ReleaseResponse L222-L259、Contributor L123-L139） |
| 配额服务 | `app/services/quota_service.py`（单位 L10、动作 L13-L31） |
| 上传校验 | `app/services/upload_guard.py`、`app/routers/release.py`（WAV 头校验 L83-L114） |
| QC 守卫 | `app/services/release_qc_guard.py` |
| 移动只读网关 | `app/routers/mobile.py`（设计约束 L1-L13） |
| 鉴权依赖 | `app/dependencies.py`（Bearer L47-L54、main 校验 L126-L195） |
| 配置 | `app/config.py` |
| 用户端导航 | `app/templates/public/sidebar.html`（WORKPLACE L47-L78、RELEASE QUOTA L80-L95） |
| 我的实体页面 | `app/templates/public/entity_manager.html`（DSP PROFILES L291-L340、AVATAR / LABEL PROMO / DISTRIBUTION 区块） |
| 实体同步端点 | `app/routers/move_music_sync.py`（实体 L75-L92、曲目 L95、发行 L115） |
| 实体同步服务 | `app/services/move_music_sync_service.py`（`sync_entity` L32-L74：cached / label logo 前置校验） |
| 实体 → Move Music 字段映射 | `app/services/move_music_mapper.py`（`_artist_identifiers` L136-L150：`notes.dsp` 4 标识符） |
| MMD 分发状态映射 | `app/static/i18n.js`、`app/templates/admin/release_detail.html` |
