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

export const RELEASE_PROGRESS_DTO_SCHEMA = z.object({
  release_id: z.number(),
  local_status: z.string(),
  steps: z.array(z.string()),
  current_step_index: z.number(),
  failed: z.boolean(),
  move_music: RELEASE_PROGRESS_MOVE_MUSIC_DTO_SCHEMA.nullable(),
  tracks_progress: z.array(RELEASE_PROGRESS_TRACK_DTO_SCHEMA),
});
export type ReleaseProgressDto = z.infer<typeof RELEASE_PROGRESS_DTO_SCHEMA>;

// 详情页一次取回「发行信息 + 进度」
export const RELEASE_DETAIL_VIEW_DTO_SCHEMA = z.object({
  detail: RELEASE_DETAIL_DTO_SCHEMA,
  progress: RELEASE_PROGRESS_DTO_SCHEMA,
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
  ai_declaration: z.string().nullable(),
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
  content_declaration: z.number().nullable(),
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
  content_declaration: z.number().nullable().optional(),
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
  ai_declaration: z.enum(["none", "partly", "all"]).optional(),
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

export const ENTITY_LIST_DTO_SCHEMA = z.object({
  items: z.array(ENTITY_SUMMARY_DTO_SCHEMA),
});
export type EntityListDto = z.infer<typeof ENTITY_LIST_DTO_SCHEMA>;

export const ENTITY_CREATE_DTO_SCHEMA = z.object({
  name: z.string().min(1),
  entity_type: z.enum(WORKPLACE_ENTITY_TYPE),
});
export type EntityCreateDto = z.infer<typeof ENTITY_CREATE_DTO_SCHEMA>;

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
