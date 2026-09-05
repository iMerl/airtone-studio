import type { LicenseStatus } from "@airtone/shared";

export const WEB_LICENSE_TRIAL_DAYS = 14;

export const ACTIVATION_ROUTE = "/activation";

export const LICENSE_STATUS_LABEL_EN: Record<LicenseStatus, string> = {
  trial: "TRIAL",
  expired: "EXPIRED",
  activated: "PERPETUAL",
  invalid: "INVALID",
};

export const LICENSE_STATUS_LABEL_ZH: Record<LicenseStatus, string> = {
  trial: "试用中",
  expired: "试用已到期",
  activated: "永久免费版",
  invalid: "授权无效",
};

export const LICENSE_WECHAT_GROUP_QR_URL = "/assets/wechat-group-qr.png";
