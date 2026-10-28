import {
  APP_VERSION_DTO_SCHEMA,
  UPDATE_CHECK_DTO_SCHEMA,
  type AppVersionDto,
  type UpdateCheckDto,
} from "@airtone/shared";

export const UPDATE_SKIP_VERSION_KEY = "airtone.update.skip_version";

type Fetcher = (url: string, init?: RequestInit) => Promise<Response>;

export async function fetchAppVersion(fetcher: Fetcher): Promise<AppVersionDto | null> {
  try {
    const r = await fetcher("/api/app/version");
    if (!r.ok) return null;
    const parsed = APP_VERSION_DTO_SCHEMA.safeParse(await r.json().catch(() => null));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export async function fetchUpdateCheck(fetcher: Fetcher): Promise<UpdateCheckDto | null> {
  try {
    const r = await fetcher("/api/app/update-check");
    if (!r.ok) return null;
    const parsed = UPDATE_CHECK_DTO_SCHEMA.safeParse(await r.json().catch(() => null));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}
