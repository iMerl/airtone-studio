import type { LicenseStatus } from "@airtone/shared";

export const ACTIVATION_ROUTE = "/activation";

export const LICENSE_STATUS_LABEL_EN: Record<LicenseStatus, string> = {
  free: "FREE",
  activated: "ACTIVATED",
  invalid: "KEY INVALID",
};

export const LICENSE_STATUS_LABEL_ZH: Record<LicenseStatus, string> = {
  free: "免费版",
  activated: "正式版",
  invalid: "激活码失效",
};

export const LICENSE_WECHAT_GROUP_QR_URL = "/assets/wechat-group-qr.png";
