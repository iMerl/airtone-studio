import { z } from "zod";

export type LicenseStatus = "free" | "activated" | "invalid";

export const LICENSE_STATUS_SCHEMA = z.enum(["free", "activated", "invalid"]);

export const LICENSE_KEY_PREFIX = "ATSK";
export const MACHINE_ID_SEGMENTS = 6;
export const MACHINE_ID_LENGTH = 24;
export const LICENSE_KEY_SEGMENTS = 19;
export const LICENSE_KEY_AFTER_PREFIX_LENGTH = 128;

export const MACHINE_ID_REGEX_STR = `^[A-F0-9]{${MACHINE_ID_LENGTH}}$`;
export const MACHINE_ID_REGEX = new RegExp(MACHINE_ID_REGEX_STR);

export const MACHINE_ID_DISPLAY_REGEX_STR = `^[A-F0-9]{4}-[A-F0-9]{4}-[A-F0-9]{4}-[A-F0-9]{4}-[A-F0-9]{4}-[A-F0-9]{4}$`;
export const MACHINE_ID_DISPLAY_REGEX = new RegExp(MACHINE_ID_DISPLAY_REGEX_STR);

export const NORMALIZED_LICENSE_KEY_REGEX_STR = `^${LICENSE_KEY_PREFIX}[A-Z2-7]{${LICENSE_KEY_AFTER_PREFIX_LENGTH}}$`;
export const NORMALIZED_LICENSE_KEY_REGEX = new RegExp(NORMALIZED_LICENSE_KEY_REGEX_STR);

export const LICENSE_INFO_DTO_SCHEMA = z.object({
  status: LICENSE_STATUS_SCHEMA,
  machine_id: z.string().regex(MACHINE_ID_REGEX),
  machine_id_display: z.string().regex(MACHINE_ID_DISPLAY_REGEX),
  activated_at: z.number().nullable(),
  license_key_tail: z.string().nullable(),
  error: z.string().nullable(),
});

export type LicenseInfoDto = z.infer<typeof LICENSE_INFO_DTO_SCHEMA>;

export const LICENSE_BENEFITS_DTO_SCHEMA = z.object({
  credits_amount: z.number().int().nonnegative(),
  eligible: z.boolean(),
  claimed: z.boolean(),
  claimed_at: z.number().nullable(),
  redeem_url: z.string(),
});

export type LicenseBenefitsDto = z.infer<typeof LICENSE_BENEFITS_DTO_SCHEMA>;

export const CLAIM_BENEFITS_RESPONSE_SCHEMA = z.object({
  ok: z.boolean(),
  claimed_at: z.number().nullable(),
  redeem_url: z.string(),
  machine_id_display: z.string(),
  license_key: z.string(),
});

export type ClaimBenefitsResponseDto = z.infer<typeof CLAIM_BENEFITS_RESPONSE_SCHEMA>;

export const ACTIVATE_REQUEST_SCHEMA = z.object({
  license_key: z.string().min(1),
});

export type ActivateRequestDto = z.infer<typeof ACTIVATE_REQUEST_SCHEMA>;

export const ACTIVATE_RESPONSE_SCHEMA = z.object({
  ok: z.boolean(),
  info: LICENSE_INFO_DTO_SCHEMA.optional(),
  error: z.string().optional(),
});

export type ActivateResponseDto = z.infer<typeof ACTIVATE_RESPONSE_SCHEMA>;

export function normalizeMachineId(raw: string): string {
  return raw.toUpperCase().replace(/[^A-F0-9]/g, "").slice(0, MACHINE_ID_LENGTH);
}

export function formatMachineIdForDisplay(raw: string): string {
  const n = normalizeMachineId(raw);
  return n.length === MACHINE_ID_LENGTH
    ? `${n.slice(0, 4)}-${n.slice(4, 8)}-${n.slice(8, 12)}-${n.slice(12, 16)}-${n.slice(16, 20)}-${n.slice(20, 24)}`
    : n;
}

export function normalizeLicenseKey(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z2-7]/g, "").slice(0, 4 + 128);
}

export function formatLicenseKeyForDisplay(raw: string): string {
  const n = normalizeLicenseKey(raw);
  if (n.length < 8) return n;
  const chunks: string[] = [n.slice(0, 4)];
  const tail = n.slice(4);
  for (let i = 0; i < tail.length; i += 7) chunks.push(tail.slice(i, i + 7));
  return chunks.filter(Boolean).join("-");
}
