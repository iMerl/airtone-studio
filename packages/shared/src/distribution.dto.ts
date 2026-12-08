import { z } from "zod";

// ===== 发行模块（Distribution）DTO =====
// 术语口径：Release / Track / Lineup / Asset / Entity / Release Quota / DSP
// 对接上游 Melosian Workplace（集成路线 A：复用现有内部 API）
// 只读展示对齐 `/api/mobile/v1/*`；草稿编辑对齐 `/api/release/*`

export const WORKPLACE_RELEASE_STATUS = [
  "DRAFT",
  "PENDING_REVIEW",
  "FIX_REQUIRED",
  "APPROVED",
  "SUBMITTED_TO_DSP",
  "PUBLISHED",
  "BLOCKED",
] as const;
export type WorkplaceReleaseStatus = (typeof WORKPLACE_RELEASE_STATUS)[number];

export const WORKPLACE_RELEASE_TYPE = ["SINGLE", "EP", "ALBUM", "COMPILATION"] as const;
export type WorkplaceReleaseType = (typeof WORKPLACE_RELEASE_TYPE)[number];

export const WORKPLACE_YOUTUBE_CID_STRATEGY = ["MONETIZE", "TRACK", "BLOCK"] as const;
export type WorkplaceYoutubeCidStrategy = (typeof WORKPLACE_YOUTUBE_CID_STRATEGY)[number];

export const WORKPLACE_ENTITY_TYPE = ["artist", "label", "publisher", "contributor"] as const;
export type WorkplaceEntityType = (typeof WORKPLACE_ENTITY_TYPE)[number];

/** 区域模式，对齐上游 territory 字段。 */
export const WORKPLACE_TERRITORY_MODE = ["worldwide", "select", "deselect"] as const;
export type WorkplaceTerritoryMode = (typeof WORKPLACE_TERRITORY_MODE)[number];

/** 曲目 AI 声明，对齐上游 meta_data.ai_declaration。 */
export const WORKPLACE_AI_DECLARATION = ["none", "partly", "all"] as const;
export type WorkplaceAiDeclaration = (typeof WORKPLACE_AI_DECLARATION)[number];

/** 内容版权声明 1-6，对齐 Move Music user_declaration。 */
export const WORKPLACE_CONTENT_DECLARATION_VALUES = [1, 2, 3, 4, 5, 6] as const;
export type WorkplaceContentDeclaration = (typeof WORKPLACE_CONTENT_DECLARATION_VALUES)[number];

/** 内容版权声明的证据类型：4 → license，5 → proof_of_purchase。 */
export const WORKPLACE_DECLARATION_EVIDENCE_TYPE = ["license", "proof_of_purchase"] as const;
export type WorkplaceDeclarationEvidenceType = (typeof WORKPLACE_DECLARATION_EVIDENCE_TYPE)[number];

export const WORKPLACE_ENVIRONMENTS = [
  { key: "intl", base_url: "https://workplace.melosian.com" },
  { key: "cn", base_url: "https://workplace.melosian.cn" },
] as const;

// ===== 账号 / 会话 =====

export const DISTRIBUTION_ACCOUNT_DTO_SCHEMA = z.object({
  connected: z.boolean(),
  base_url: z.string(),
  email: z.string().nullable(),
  nickname: z.string().nullable(),
  role: z.string().nullable(),
  quota_balance: z.number().nullable(),
  token_expire_at: z.string().nullable(),
});
export type DistributionAccountDto = z.infer<typeof DISTRIBUTION_ACCOUNT_DTO_SCHEMA>;

// 模块状态（前端启动时探测：是否启用、默认上游地址、当前账号）
export const DISTRIBUTION_STATUS_DTO_SCHEMA = z.object({
  enabled: z.boolean(),
  max_tracks: z.number(),
  default_base_url: z.string(),
  account: DISTRIBUTION_ACCOUNT_DTO_SCHEMA.nullable(),
});
export type DistributionStatusDto = z.infer<typeof DISTRIBUTION_STATUS_DTO_SCHEMA>;

export const DISTRIBUTION_LOGIN_DTO_SCHEMA = z.object({
  base_url: z.string().optional(),
  email: z.string().min(1),
  password: z.string().min(1),
});
export type DistributionLoginDto = z.infer<typeof DISTRIBUTION_LOGIN_DTO_SCHEMA>;

export const DISTRIBUTION_LOGIN_RESULT_SCHEMA = z.object({
  connected: z.boolean(),
  needs_otp: z.boolean(),
  otp_ticket: z.string().nullable(),
  resend_after: z.number().nullable(),
  account: DISTRIBUTION_ACCOUNT_DTO_SCHEMA.nullable(),
});
export type DistributionLoginResultDto = z.infer<typeof DISTRIBUTION_LOGIN_RESULT_SCHEMA>;

export const DISTRIBUTION_VERIFY_OTP_DTO_SCHEMA = z.object({
  otp_ticket: z.string().min(1),
  code: z.string().min(1),
});
export type DistributionVerifyOtpDto = z.infer<typeof DISTRIBUTION_VERIFY_OTP_DTO_SCHEMA>;

export const DISTRIBUTION_RESEND_CODE_DTO_SCHEMA = z.object({
  base_url: z.string().optional(),
  email: z.string().min(1),
  purpose: z.string().optional(),
});
export type DistributionResendCodeDto = z.infer<typeof DISTRIBUTION_RESEND_CODE_DTO_SCHEMA>;

// ===== 配额（RELEASE QUOTA）=====

export const QUOTA_BALANCE_DTO_SCHEMA = z.object({
  balance: z.number(),
  distribution_quota: z.number().nullable(),
});
export type QuotaBalanceDto = z.infer<typeof QUOTA_BALANCE_DTO_SCHEMA>;

export const QUOTA_CONSUMPTION_DTO_SCHEMA = z.object({
  id: z.number(),
  created_at: z.string().nullable(),
  action_type: z.string(),
  action_label: z.string().nullable(),
  target_type: z.string().nullable(),
  target_id: z.number().nullable(),
  points: z.number(),
  balance_before: z.number(),
  balance_after: z.number(),
  remark: z.string().nullable().optional(),
});
export type QuotaConsumptionDto = z.infer<typeof QUOTA_CONSUMPTION_DTO_SCHEMA>;

export const QUOTA_CONSUMPTION_PAGE_DTO_SCHEMA = z.object({
  items: z.array(QUOTA_CONSUMPTION_DTO_SCHEMA),
  page: z.number(),
  page_size: z.number(),
  total: z.number(),
});
export type QuotaConsumptionPageDto = z.infer<typeof QUOTA_CONSUMPTION_PAGE_DTO_SCHEMA>;

// 配额动作成本（提交前预估用；与上游默认一致）
export const QUOTA_COST_DEFAULTS = {
  release: 1,
  upc_allocate: 1,
  isrc_allocate: 1,
  sla_store: 15,
  entity_create: 1,
} as const;

// ===== 发行收益（MY REVENUE）=====

export const REVENUE_STORE_DTO_SCHEMA = z.object({
  store_name: z.string(),
  sales: z.number(),
});
export type RevenueStoreDto = z.infer<typeof REVENUE_STORE_DTO_SCHEMA>;

export const REVENUE_SUMMARY_DTO_SCHEMA = z.object({
  total_sales: z.number(),
  track_count: z.number(),
  by_store: z.array(REVENUE_STORE_DTO_SCHEMA),
});
export type RevenueSummaryDto = z.infer<typeof REVENUE_SUMMARY_DTO_SCHEMA>;

export const REVENUE_TREND_DTO_SCHEMA = z.object({
  isrc: z.string().nullable(),
  store_name: z.string().nullable(),
  territory: z.string().nullable(),
  trends_for_date: z.string().nullable(),
  number_of_sales: z.number(),
  release_id: z.number().nullable(),
});
export type RevenueTrendDto = z.infer<typeof REVENUE_TREND_DTO_SCHEMA>;

export const REVENUE_TREND_PAGE_DTO_SCHEMA = z.object({
  items: z.array(REVENUE_TREND_DTO_SCHEMA),
  page: z.number(),
  page_size: z.number(),
  total: z.number(),
});
export type RevenueTrendPageDto = z.infer<typeof REVENUE_TREND_PAGE_DTO_SCHEMA>;

// ===== 贡献者 =====

export const CONTRIBUTOR_DTO_SCHEMA = z.object({
  role: z.string(),
  entity_type: z.string().nullable().optional(),
  entity_id: z.number().nullable().optional(),
  entity_name: z.string().nullable().optional(),
  name: z.string().nullable().optional(),
});
export type ContributorDto = z.infer<typeof CONTRIBUTOR_DTO_SCHEMA>;

// ===== 发行（只读展示，对齐 mobile/v1）=====

export const RELEASE_SUMMARY_DTO_SCHEMA = z.object({
  id: z.number(),
  title: z.string(),
  release_type: z.string(),
  status: z.string(),
  catalogue_number: z.string().nullable(),
  upc: z.string().nullable(),
  track_count: z.number().nullable(),
  cover_url: z.string().nullable(),
  release_date: z.string().nullable(),
  /** 是否存在 ACR 版权告警（列表摘要用）。 */
  acr_alert: z.boolean().nullable(),
  created_at: z.string().nullable(),
  submitted_at: z.string().nullable(),
});
export type ReleaseSummaryDto = z.infer<typeof RELEASE_SUMMARY_DTO_SCHEMA>;

export const RELEASE_SUMMARY_PAGE_DTO_SCHEMA = z.object({
  items: z.array(RELEASE_SUMMARY_DTO_SCHEMA),
  page: z.number(),
  page_size: z.number(),
  total: z.number(),
});
export type ReleaseSummaryPageDto = z.infer<typeof RELEASE_SUMMARY_PAGE_DTO_SCHEMA>;

// ===== 用户侧扩展：资料 / 仪表盘 / 通知 / YouTube 白名单 =====

export const DISTRIBUTION_PROFILE_DTO_SCHEMA = z.object({
  id: z.number(),
  email: z.string(),
  nickname: z.string().nullable(),
  role: z.string(),
  release_quota: z.number(),
  distribution_quota: z.number(),
});
export type DistributionProfileDto = z.infer<typeof DISTRIBUTION_PROFILE_DTO_SCHEMA>;

export const DISTRIBUTION_PROFILE_UPDATE_DTO_SCHEMA = z.object({
  nickname: z.string().trim().min(1).max(64),
});
export type DistributionProfileUpdateDto = z.infer<typeof DISTRIBUTION_PROFILE_UPDATE_DTO_SCHEMA>;

export const DISTRIBUTION_DASHBOARD_SUMMARY_DTO_SCHEMA = z.object({
  release_quota: z.number(),
  own_tracks: z.number(),
  active_releases: z.number(),
  published_releases: z.number(),
  release_counts: z.record(z.string(), z.number()),
  total_sales: z.number(),
  recent_releases: z.array(RELEASE_SUMMARY_DTO_SCHEMA),
});
export type DistributionDashboardSummaryDto = z.infer<typeof DISTRIBUTION_DASHBOARD_SUMMARY_DTO_SCHEMA>;

export const DISTRIBUTION_NOTIFICATION_DTO_SCHEMA = z.object({
  id: z.number(),
  /** info | success | warning | error */
  type: z.string(),
  title: z.string(),
  body: z.string().nullable(),
  release_id: z.number().nullable(),
  created_at: z.string().nullable(),
});
export type DistributionNotificationDto = z.infer<typeof DISTRIBUTION_NOTIFICATION_DTO_SCHEMA>;

export const DISTRIBUTION_NOTIFICATION_PAGE_DTO_SCHEMA = z.object({
  items: z.array(DISTRIBUTION_NOTIFICATION_DTO_SCHEMA),
  page: z.number(),
  page_size: z.number(),
  total: z.number(),
});
export type DistributionNotificationPageDto = z.infer<typeof DISTRIBUTION_NOTIFICATION_PAGE_DTO_SCHEMA>;

export const YOUTUBE_WHITELIST_DTO_SCHEMA = z.object({
  id: z.number(),
  track_id: z.number().nullable(),
  isrc: z.string(),
  video_url: z.string(),
  video_id: z.string().nullable(),
  remote_request_id: z.string().nullable(),
  status: z.string(),
  remote_status: z.string().nullable(),
  approval_needed: z.boolean().nullable(),
  approval_status: z.string().nullable(),
  rejection_reason: z.string().nullable(),
  created_at: z.string().nullable(),
  updated_at: z.string().nullable(),
  track_title: z.string().nullable(),
});
export type YouTubeWhitelistDto = z.infer<typeof YOUTUBE_WHITELIST_DTO_SCHEMA>;

export const YOUTUBE_WHITELIST_LIST_DTO_SCHEMA = z.object({
  items: z.array(YOUTUBE_WHITELIST_DTO_SCHEMA),
  count: z.number(),
});
export type YouTubeWhitelistListDto = z.infer<typeof YOUTUBE_WHITELIST_LIST_DTO_SCHEMA>;

export const YOUTUBE_WHITELIST_ISRC_OPTION_DTO_SCHEMA = z.object({
  isrc: z.string(),
  title: z.string(),
  release_id: z.number(),
});
export type YouTubeWhitelistIsrcOptionDto = z.infer<typeof YOUTUBE_WHITELIST_ISRC_OPTION_DTO_SCHEMA>;

export const YOUTUBE_WHITELIST_ISRC_OPTIONS_DTO_SCHEMA = z.object({
  items: z.array(YOUTUBE_WHITELIST_ISRC_OPTION_DTO_SCHEMA),
});
export type YouTubeWhitelistIsrcOptionsDto = z.infer<typeof YOUTUBE_WHITELIST_ISRC_OPTIONS_DTO_SCHEMA>;

export const YOUTUBE_WHITELIST_CREATE_DTO_SCHEMA = z.object({
  video_url: z.string().trim().min(1),
  isrc: z.string().trim().min(1),
});
export type YouTubeWhitelistCreateDto = z.infer<typeof YOUTUBE_WHITELIST_CREATE_DTO_SCHEMA>;

export const RELEASE_TRACK_VIEW_DTO_SCHEMA = z.object({
  track_id: z.number().nullable(),
  track_no: z.number().nullable(),
  disc_no: z.number().nullable(),
  title: z.string(),
  isrc: z.string().nullable(),
  duration_ms: z.number().nullable(),
  language: z.string().nullable(),
  genre_code: z.string().nullable(),
  genre_display: z.string().nullable(),
});
export type ReleaseTrackViewDto = z.infer<typeof RELEASE_TRACK_VIEW_DTO_SCHEMA>;

export const RELEASE_DETAIL_DTO_SCHEMA = z.object({
  id: z.number(),
  title: z.string(),
  release_type: z.string(),
  status: z.string(),
  catalogue_number: z.string().nullable(),
  upc: z.string().nullable(),
  cover_url: z.string().nullable(),
  release_date: z.string().nullable(),
  language: z.string().nullable(),
  primary_genre: z.string().nullable(),
  primary_genre_display: z.string().nullable(),
  explicit: z.boolean(),
  primary_artist: z.string().nullable(),
  label: z.string().nullable(),
  created_at: z.string().nullable(),
  submitted_at: z.string().nullable(),
  tracks: z.array(RELEASE_TRACK_VIEW_DTO_SCHEMA),
});
export type ReleaseDetailDto = z.infer<typeof RELEASE_DETAIL_DTO_SCHEMA>;

export const RELEASE_PROGRESS_MOVE_MUSIC_DTO_SCHEMA = z.object({
  configured: z.boolean(),
  external_id: z.string().nullable(),
  upstream_status: z.string().nullable(),
  qc_passed: z.boolean().nullable(),
  qc_feedback: z.string().nullable(),
  has_acr_alert: z.boolean().nullable(),
  distribute_error: z.string().nullable(),
});
export type ReleaseProgressMoveMusicDto = z.infer<typeof RELEASE_PROGRESS_MOVE_MUSIC_DTO_SCHEMA>;

export const RELEASE_PROGRESS_TRACK_DTO_SCHEMA = z.object({
  track_id: z.number().nullable(),
  track_no: z.number().nullable(),
  title: z.string(),
  isrc: z.string().nullable(),
  sync_status: z.string().nullable(),
});
export type ReleaseProgressTrackDto = z.infer<typeof RELEASE_PROGRESS_TRACK_DTO_SCHEMA>;

/** ACR（音频内容识别）单条命中：字段与上游移动端 progress.acr 归一化结构一致。 */
export const RELEASE_PROGRESS_ACR_MATCH_DTO_SCHEMA = z.object({
  kind: z.string(),
  title: z.string(),
  artist: z.string(),
  album: z.string(),
  label: z.string(),
  genre: z.string(),
  year: z.string(),
  isrc: z.string(),
  cover_art: z.string().nullable(),
  score: z.number().nullable(),
  acrid: z.string(),
  type: z.string(),
  played_ms: z.number().nullable(),
  ref_ms: z.array(z.number().nullable()).nullable(),
  sample_ms: z.array(z.number().nullable()).nullable(),
});
export type ReleaseProgressAcrMatchDto = z.infer<typeof RELEASE_PROGRESS_ACR_MATCH_DTO_SCHEMA>;

export const RELEASE_PROGRESS_ACR_TRACK_DTO_SCHEMA = z.object({
  track_id: z.number().nullable(),
  title: z.string(),
  source: z.string(),
  alert: z.boolean(),
  match_count: z.number(),
  matches: z.array(RELEASE_PROGRESS_ACR_MATCH_DTO_SCHEMA),
});
export type ReleaseProgressAcrTrackDto = z.infer<typeof RELEASE_PROGRESS_ACR_TRACK_DTO_SCHEMA>;

export const RELEASE_PROGRESS_ACR_DTO_SCHEMA = z.object({
  alert: z.boolean(),
  scan_id: z.number().nullable(),
  scan_created: z.string().nullable(),
  scan_modified: z.string().nullable(),
  declaration: z.number().nullable(),
  declaration_status: z.string().nullable(),
  declaration_message: z.string().nullable(),
  declaration_description: z.string().nullable(),
  declaration_license: z.string().nullable(),
  declaration_proof: z.string().nullable(),
  tracks: z.array(RELEASE_PROGRESS_ACR_TRACK_DTO_SCHEMA),
});
export type ReleaseProgressAcrDto = z.infer<typeof RELEASE_PROGRESS_ACR_DTO_SCHEMA>;

/** 独立 ACR 接口视图（/releases/{id}/acr，全量命中明细）。 */
export const RELEASE_ACR_VIEW_DTO_SCHEMA = RELEASE_PROGRESS_ACR_DTO_SCHEMA.extend({
  release_id: z.number(),
  title: z.string(),
  release_status: z.string(),
});
export type ReleaseAcrViewDto = z.infer<typeof RELEASE_ACR_VIEW_DTO_SCHEMA>;

export const RELEASE_PROGRESS_DTO_SCHEMA = z.object({
  release_id: z.number(),
  local_status: z.string(),
  steps: z.array(z.string()),
  current_step_index: z.number(),
  failed: z.boolean(),
  move_music: RELEASE_PROGRESS_MOVE_MUSIC_DTO_SCHEMA.nullable(),
  tracks_progress: z.array(RELEASE_PROGRESS_TRACK_DTO_SCHEMA),
  acr: RELEASE_PROGRESS_ACR_DTO_SCHEMA.nullable(),
});
export type ReleaseProgressDto = z.infer<typeof RELEASE_PROGRESS_DTO_SCHEMA>;

/** 主流平台已发行链接（来自上游 review_notes.move_music_status）。 */
export const RELEASE_STORE_LINK_DTO_SCHEMA = z.object({
  store: z.string(),
  label: z.string(),
  url: z.string(),
});
export type ReleaseStoreLinkDto = z.infer<typeof RELEASE_STORE_LINK_DTO_SCHEMA>;

// 详情页一次取回「发行信息 + 进度」
export const RELEASE_DETAIL_VIEW_DTO_SCHEMA = z.object({
  detail: RELEASE_DETAIL_DTO_SCHEMA,
  progress: RELEASE_PROGRESS_DTO_SCHEMA,
  /** 已选择的分销门店 store_id 列表（来自上游 review_notes.move_music_stores）。 */
  stores: z.array(z.string()),
  /** 主流平台已发行链接（store_urls 优先，缺失时用 Spotify / Deezer 专辑 ID 兜底）。 */
  store_links: z.array(RELEASE_STORE_LINK_DTO_SCHEMA),
  /** 全量 ACR 告警明细（独立接口）。 */
  acr: RELEASE_ACR_VIEW_DTO_SCHEMA.nullable(),
  /** 上游 review_notes.reason（ACR 告警原因等）。 */
  acr_reason: z.string().nullable(),
});
export type ReleaseDetailViewDto = z.infer<typeof RELEASE_DETAIL_VIEW_DTO_SCHEMA>;

// ===== 发行（草稿编辑，对齐 /api/release/{id}）=====

export const RELEASE_DRAFT_TRACK_DTO_SCHEMA = z.object({
  id: z.number(),
  disc_no: z.number(),
  track_no: z.number(),
  title: z.string(),
  isrc: z.string().nullable(),
  duration_ms: z.number().nullable(),
  audio_url: z.string().nullable(),
  language: z.string().nullable(),
  genre_code: z.string().nullable(),
  /** 曲目子流派代码（上游 meta_data.subgenre_code）。 */
  subgenre_code: z.string().nullable(),
  keywords: z.string().nullable(),
  caption: z.string().nullable(),
  ai_declaration: z.string().nullable(),
  explicit: z.boolean(),
  /** 仅专辑可发布（上游 meta_data.album_only）。 */
  album_only: z.boolean(),
  /** 混音名称（上游 meta_data.mix_name）。 */
  mix_name: z.string().nullable(),
  meta_data: z.record(z.unknown()).optional(),
  contributors: z.array(CONTRIBUTOR_DTO_SCHEMA),
});
export type ReleaseDraftTrackDto = z.infer<typeof RELEASE_DRAFT_TRACK_DTO_SCHEMA>;

export const RELEASE_DRAFT_DTO_SCHEMA = z.object({
  id: z.number(),
  title: z.string(),
  release_type: z.string(),
  status: z.string(),
  primary_artist_id: z.number().nullable(),
  label_id: z.number().nullable(),
  publisher_id: z.number().nullable(),
  cover_url: z.string().nullable(),
  release_date: z.string().nullable(),
  original_date: z.string().nullable(),
  language: z.string().nullable(),
  primary_genre: z.string().nullable(),
  explicit: z.boolean(),
  upc: z.string().nullable(),
  catalogue_number: z.string().nullable(),
  territory: z.string().nullable(),
  countries: z.array(z.string()).nullable(),
  youtube_declaration: z.boolean(),
  copyright_holder: z.string().nullable(),
  copyright_holder_year: z.string().nullable(),
  publisher: z.string().nullable(),
  publisher_year: z.string().nullable(),
  exclusive_shop: z.number().nullable(),
  exclusive_date: z.string().nullable(),
  dolby_atmos: z.boolean(),
  content_declaration: z.number().nullable(),
  declaration_evidence: z.record(z.unknown()).nullable(),
  move_music_subgenre: z.string().nullable(),
  move_music_stores: z.array(z.string()).nullable(),
  contributors: z.array(CONTRIBUTOR_DTO_SCHEMA),
  youtube_cid_strategy: z.string(),
  submitted_at: z.string().nullable(),
  created_at: z.string().nullable(),
  tracks: z.array(RELEASE_DRAFT_TRACK_DTO_SCHEMA),
});
export type ReleaseDraftDto = z.infer<typeof RELEASE_DRAFT_DTO_SCHEMA>;

// 创建草稿请求
export const RELEASE_CREATE_DTO_SCHEMA = z.object({
  title: z.string().optional(),
  release_type: z.enum(WORKPLACE_RELEASE_TYPE).optional(),
  local_source: z.string().optional(),
});
export type ReleaseCreateDto = z.infer<typeof RELEASE_CREATE_DTO_SCHEMA>;

// 创建草稿返回
export const RELEASE_CREATE_RESULT_DTO_SCHEMA = z.object({
  release_id: z.number(),
});
export type ReleaseCreateResultDto = z.infer<typeof RELEASE_CREATE_RESULT_DTO_SCHEMA>;

// 更新发行元数据（局部）
export const RELEASE_PATCH_DTO_SCHEMA = z.object({
  title: z.string().optional(),
  release_type: z.string().optional(),
  primary_artist_id: z.number().nullable().optional(),
  label_id: z.number().nullable().optional(),
  publisher_id: z.number().nullable().optional(),
  release_date: z.string().nullable().optional(),
  original_date: z.string().nullable().optional(),
  language: z.string().nullable().optional(),
  primary_genre: z.string().nullable().optional(),
  explicit: z.boolean().optional(),
  territory: z.string().nullable().optional(),
  countries: z.array(z.string()).nullable().optional(),
  copyright_holder: z.string().nullable().optional(),
  copyright_holder_year: z.string().nullable().optional(),
  catalogue_number: z.string().nullable().optional(),
  publisher: z.string().nullable().optional(),
  publisher_year: z.string().nullable().optional(),
  exclusive_shop: z.number().nullable().optional(),
  exclusive_date: z.string().nullable().optional(),
  dolby_atmos: z.boolean().optional(),
  content_declaration: z.number().nullable().optional(),
  declaration_evidence: z.record(z.unknown()).nullable().optional(),
  contributors: z.array(CONTRIBUTOR_DTO_SCHEMA).optional(),
  move_music_meta: z.record(z.unknown()).nullable().optional(),
  youtube_cid_strategy: z.string().nullable().optional(),
  youtube_declaration: z.boolean().optional(),
});
export type ReleasePatchDto = z.infer<typeof RELEASE_PATCH_DTO_SCHEMA>;

// 更新曲目元数据（局部）
export const TRACK_PATCH_DTO_SCHEMA = z.object({
  title: z.string().optional(),
  language: z.string().nullable().optional(),
  genre: z.string().nullable().optional(),
  genre_code: z.string().nullable().optional(),
  keywords: z.string().nullable().optional(),
  caption: z.string().nullable().optional(),
  /** 用户自有 ISRC；为空字符串表示清空，系统分配的 ISRC 不允许覆盖。 */
  isrc: z.string().nullable().optional(),
  ai_declaration: z.enum(WORKPLACE_AI_DECLARATION).optional(),
  /** 曲目扩展元数据（整体替换，前端提交前需合并现值）。 */
  meta_data: z.record(z.unknown()).optional(),
});
export type TrackPatchDto = z.infer<typeof TRACK_PATCH_DTO_SCHEMA>;

export const TRACK_CONTRIBUTORS_PATCH_DTO_SCHEMA = z.object({
  contributors: z.array(CONTRIBUTOR_DTO_SCHEMA),
});
export type TrackContributorsPatchDto = z.infer<typeof TRACK_CONTRIBUTORS_PATCH_DTO_SCHEMA>;

export const TRACK_REORDER_DTO_SCHEMA = z.object({
  tracks: z.array(z.object({
    track_id: z.number(),
    disc_no: z.number(),
    track_no: z.number(),
  })),
});
export type TrackReorderDto = z.infer<typeof TRACK_REORDER_DTO_SCHEMA>;

// ===== QC 预检 =====

export const QC_GUARD_CHECK_DTO_SCHEMA = z.object({
  key: z.string(),
  label: z.string(),
  passed: z.boolean(),
  issues: z.array(z.string()).default([]),
});
export type QcGuardCheckDto = z.infer<typeof QC_GUARD_CHECK_DTO_SCHEMA>;

export const QC_GUARD_RESULT_DTO_SCHEMA = z.object({
  ok: z.boolean(),
  checks: z.array(QC_GUARD_CHECK_DTO_SCHEMA),
});
export type QcGuardResultDto = z.infer<typeof QC_GUARD_RESULT_DTO_SCHEMA>;

// ===== 提交 =====

export const RELEASE_SUBMIT_RESULT_DTO_SCHEMA = z.object({
  message: z.string(),
  status: z.string(),
  remaining_quota: z.number().nullable(),
  upc_assigned: z.boolean(),
  isrc_assigned_count: z.number(),
  next_step: z.string().nullable(),
});
export type ReleaseSubmitResultDto = z.infer<typeof RELEASE_SUBMIT_RESULT_DTO_SCHEMA>;

// 提交前配额预估（本地计算）
export const RELEASE_QUOTA_ESTIMATE_DTO_SCHEMA = z.object({
  track_count: z.number(),
  missing_isrc_count: z.number(),
  has_upc: z.boolean(),
  sla_store_count: z.number(),
  total_points: z.number(),
  balance: z.number().nullable(),
  sufficient: z.boolean().nullable(),
});
export type ReleaseQuotaEstimateDto = z.infer<typeof RELEASE_QUOTA_ESTIMATE_DTO_SCHEMA>;

// ===== 目录：实体 / 流派 =====

export const ENTITY_SUMMARY_DTO_SCHEMA = z.object({
  id: z.number(),
  name: z.string(),
  entity_type: z.string(),
  avatar: z.string().nullable().optional(),
  country: z.string().nullable().optional(),
});
export type EntitySummaryDto = z.infer<typeof ENTITY_SUMMARY_DTO_SCHEMA>;

/** 实体已绑定的外部平台资料（上游为只读，由管理员维护）。 */
export const ENTITY_EXTERNAL_PROFILE_DTO_SCHEMA = z.object({
  platform: z.string(),
  external_id: z.string().nullable(),
  url: z.string().nullable(),
  verified_at: z.string().nullable(),
});
export type EntityExternalProfileDto = z.infer<typeof ENTITY_EXTERNAL_PROFILE_DTO_SCHEMA>;

/** 实体与 Move Music（发行侧）的绑定状态。 */
export const ENTITY_MOVE_MUSIC_DTO_SCHEMA = z.object({
  external_id: z.string().nullable(),
  sync_status: z.string().nullable(),
  last_synced_at: z.string().nullable(),
});
export type EntityMoveMusicDto = z.infer<typeof ENTITY_MOVE_MUSIC_DTO_SCHEMA>;

/** 「我的实体」完整视图（列表与详情共用）。 */
export const ENTITY_DETAIL_DTO_SCHEMA = z.object({
  id: z.number(),
  name: z.string(),
  entity_type: z.string(),
  avatar: z.string().nullable().optional(),
  /** 头像可直接加载的地址（本地 /static 补站点前缀，私有 OSS key 换签名地址）。 */
  avatar_url: z.string().nullable(),
  country: z.string().nullable().optional(),
  owner_id: z.number().nullable(),
  /** 全局实体（owner_id 为空）对用户只读。 */
  is_global: z.boolean(),
  notes: z.record(z.unknown()).nullable(),
  canonical_id: z.number().nullable(),
  canonical_name: z.string().nullable(),
  external_profiles: z.array(ENTITY_EXTERNAL_PROFILE_DTO_SCHEMA),
  move_music: ENTITY_MOVE_MUSIC_DTO_SCHEMA.nullable(),
});
export type EntityDetailDto = z.infer<typeof ENTITY_DETAIL_DTO_SCHEMA>;

export const ENTITY_LIST_DTO_SCHEMA = z.object({
  items: z.array(ENTITY_DETAIL_DTO_SCHEMA),
});
export type EntityListDto = z.infer<typeof ENTITY_LIST_DTO_SCHEMA>;

export const ENTITY_CREATE_DTO_SCHEMA = z.object({
  name: z.string().min(1),
  entity_type: z.enum(WORKPLACE_ENTITY_TYPE),
  country: z.string().nullable().optional(),
  notes: z.record(z.unknown()).nullable().optional(),
});
export type EntityCreateDto = z.infer<typeof ENTITY_CREATE_DTO_SCHEMA>;

export const ENTITY_UPDATE_DTO_SCHEMA = z.object({
  name: z.string().min(1),
  country: z.string().nullable().optional(),
  notes: z.record(z.unknown()).nullable().optional(),
});
export type EntityUpdateDto = z.infer<typeof ENTITY_UPDATE_DTO_SCHEMA>;

export const GENRE_DTO_SCHEMA = z.object({
  code: z.string(),
  name_en: z.string().nullable(),
  name_zh: z.string().nullable(),
  parent_code: z.string().nullable(),
  depth: z.number(),
});
export type GenreDto = z.infer<typeof GENRE_DTO_SCHEMA>;

export const GENRE_LIST_DTO_SCHEMA = z.object({
  items: z.array(GENRE_DTO_SCHEMA),
});
export type GenreListDto = z.infer<typeof GENRE_LIST_DTO_SCHEMA>;

// 区域（国家/地区）分组，对齐上游 /static/territories.json
export const TERRITORY_COUNTRY_DTO_SCHEMA = z.object({
  code: z.string(),
  name: z.string(),
});
export type TerritoryCountryDto = z.infer<typeof TERRITORY_COUNTRY_DTO_SCHEMA>;

export const TERRITORY_GROUP_DTO_SCHEMA = z.object({
  continent: z.string(),
  countries: z.array(TERRITORY_COUNTRY_DTO_SCHEMA),
});
export type TerritoryGroupDto = z.infer<typeof TERRITORY_GROUP_DTO_SCHEMA>;

export const TERRITORY_LIST_DTO_SCHEMA = z.object({
  items: z.array(TERRITORY_GROUP_DTO_SCHEMA),
});
export type TerritoryListDto = z.infer<typeof TERRITORY_LIST_DTO_SCHEMA>;

// 语言目录，对齐上游 /static/languages.json
export const LANGUAGE_DTO_SCHEMA = z.object({
  code: z.string(),
  name_en: z.string().nullable(),
  name_zh: z.string().nullable(),
});
export type LanguageDto = z.infer<typeof LANGUAGE_DTO_SCHEMA>;

export const LANGUAGE_LIST_DTO_SCHEMA = z.object({
  items: z.array(LANGUAGE_DTO_SCHEMA),
});
export type LanguageListDto = z.infer<typeof LANGUAGE_LIST_DTO_SCHEMA>;

// DSP 上架门店规则，对齐上游 /api/move-music/dsp-rules
export const DSP_RULE_DTO_SCHEMA = z.object({
  store_id: z.string(),
  dsp_name: z.string(),
  availability: z.string().nullable(),
  rule_type: z.string().nullable(),
  rule_detail: z.string().nullable(),
  is_mandatory: z.boolean(),
  is_selectable: z.boolean(),
  is_conditional: z.boolean(),
  is_sla_plan: z.boolean(),
  is_bulk_route: z.boolean(),
  is_upcoming: z.boolean(),
});
export type DspRuleDto = z.infer<typeof DSP_RULE_DTO_SCHEMA>;

export const DSP_RULE_LIST_DTO_SCHEMA = z.object({
  items: z.array(DSP_RULE_DTO_SCHEMA),
  sla_cost: z.number().nullable(),
});
export type DspRuleListDto = z.infer<typeof DSP_RULE_LIST_DTO_SCHEMA>;

// ===== 备选作品（对齐上游 /api/workplace/works）=====

export const WORK_ASSET_DTO_SCHEMA = z.object({
  id: z.number(),
  main_work_id: z.number().nullable(),
  title: z.string(),
  work_type: z.string().nullable(),
  status: z.string().nullable(),
  isrc: z.string().nullable(),
  language: z.string().nullable(),
  duration_seconds: z.number().nullable(),
  genre_primary_code: z.string().nullable(),
  has_content: z.boolean(),
  cover_url: z.string().nullable(),
});
export type WorkAssetDto = z.infer<typeof WORK_ASSET_DTO_SCHEMA>;

export const WORK_ASSET_PAGE_DTO_SCHEMA = z.object({
  items: z.array(WORK_ASSET_DTO_SCHEMA),
  page: z.number(),
  page_size: z.number(),
  total: z.number(),
  total_pages: z.number(),
});
export type WorkAssetPageDto = z.infer<typeof WORK_ASSET_PAGE_DTO_SCHEMA>;

/** 从备选作品添加曲目（对齐上游 /api/release/{id}/tracks/from-works）。 */
export const TRACKS_FROM_WORKS_DTO_SCHEMA = z.object({
  work_asset_ids: z.array(z.number().int().positive()).min(1).max(20),
});
export type TracksFromWorksDto = z.infer<typeof TRACKS_FROM_WORKS_DTO_SCHEMA>;

// ===== 分销同步状态（对齐上游 /api/release/{id}/sync-status）=====

export const RELEASE_SYNC_MAPPING_DTO_SCHEMA = z.object({
  local_id: z.number(),
  external_id: z.string().nullable(),
  external_type: z.string().nullable(),
  sync_status: z.string().nullable(),
  last_synced_at: z.string().nullable(),
});
export type ReleaseSyncMappingDto = z.infer<typeof RELEASE_SYNC_MAPPING_DTO_SCHEMA>;

export const RELEASE_SYNC_STATUS_DTO_SCHEMA = z.object({
  release_status: z.string(),
  review_notes: z.record(z.unknown()),
  move_music_configured: z.boolean(),
  release: z.object({
    external_id: z.string().nullable(),
    sync_status: z.string().nullable(),
    last_synced_at: z.string().nullable(),
    last_error: z.string().nullable(),
  }),
  tracks: z.array(RELEASE_SYNC_MAPPING_DTO_SCHEMA),
  entities: z.array(RELEASE_SYNC_MAPPING_DTO_SCHEMA),
  sync_job: z
    .object({
      id: z.number().nullable(),
      status: z.string().nullable(),
      started_at: z.string().nullable(),
      finished_at: z.string().nullable(),
      retry_count: z.number().nullable(),
    })
    .nullable(),
});
export type ReleaseSyncStatusDto = z.infer<typeof RELEASE_SYNC_STATUS_DTO_SCHEMA>;

/** 私有资源签名预览地址（试听/预览用）。 */
export const ASSET_PREVIEW_DTO_SCHEMA = z.object({
  url: z.string().nullable(),
});
export type AssetPreviewDto = z.infer<typeof ASSET_PREVIEW_DTO_SCHEMA>;

// ===== 统一错误码 =====

export const DISTRIBUTION_ERROR_CODE = [
  "NOT_CONNECTED",
  "AUTH_INVALID_CREDENTIALS",
  "AUTH_INVALID_CODE",
  "AUTH_CODE_EXPIRED",
  "AUTH_TOO_MANY_ATTEMPTS",
  "AUTH_RATE_LIMITED",
  "AUTH_MAIL_UNAVAILABLE",
  "AUTH_SESSION_EXPIRED",
  "UPSTREAM_UNAVAILABLE",
  "UPSTREAM_ERROR",
  "PAYLOAD_TOO_LARGE",
  "NOT_FOUND",
  "CONFLICT",
  "QUOTA_INSUFFICIENT",
  "ROLE_NOT_ALLOWED",
  "RELEASE_NOT_EDITABLE",
  "VALIDATION_FAILED",
] as const;
export type DistributionErrorCode = (typeof DISTRIBUTION_ERROR_CODE)[number];

export const DISTRIBUTION_ERROR_DTO_SCHEMA = z.object({
  error: z.string(),
  message: z.string().optional(),
  detail: z.unknown().optional(),
});
export type DistributionErrorDto = z.infer<typeof DISTRIBUTION_ERROR_DTO_SCHEMA>;
