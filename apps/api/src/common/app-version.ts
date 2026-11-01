/**
 * 应用版本号唯一口径。
 *
 * 解析优先级：
 *   1. AIRTONE_APP_VERSION —— 桌面端 Launcher / launch-api-wrapper 启动时注入
 *   2. npm_package_version —— 通过 npm / pnpm 脚本启动时由包管理器注入
 *
 * 两者都取不到时返回占位版本，避免回落到与真实产物不符的历史版本号。
 */
export const APP_VERSION_FALLBACK = "0.0.0-dev";

export function resolveAppVersion(): string {
  const injected = process.env.AIRTONE_APP_VERSION?.trim();
  if (injected) return injected.replace(/^v/i, "");

  const fromScript = process.env.npm_package_version?.trim();
  if (fromScript) return fromScript.replace(/^v/i, "");

  return APP_VERSION_FALLBACK;
}
