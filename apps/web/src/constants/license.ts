import type { LicenseStatus } from "@airtone/shared";

export const WEB_LICENSE_TRIAL_DAYS = 14;

const PUB_PARTS = [
  "3", "c", "1", "5", "1", "7", "6", "2", "e", "9", "1", "7", "9", "3", "1", "a",
  "b", "0", "f", "7", "a", "2", "7", "8", "4", "c", "c", "5", "9", "2", "d", "6",
];
export const LICENSE_ED25519_PUBLIC_KEY_HEX = PUB_PARTS.join("");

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
