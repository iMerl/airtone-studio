import { Injectable, Logger, OnModuleInit } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { IsNull, Repository } from "typeorm";
import {
  computeMachineId,
  computeMachineIdPayloadHash,
  formatMachineDisplay,
  verifyLicenseKey,
  TRIAL_DAYS,
  type VerifyResult,
} from "../../shared/license";
import { SettingKVEntity } from "../../database/entities/all-entities";
import type { LicenseInfoDto, LicenseStatus } from "@airtone/shared";

export const LICENSE_KEY_KV = "__license.key" as const;
export const LICENSE_ACTIVATED_AT_KV = "__license.activated_at" as const;
export const TRIAL_STARTED_AT_KV = "__license.trial_started_at" as const;

@Injectable()
export class LicenseService implements OnModuleInit {
  private readonly logger = new Logger(LicenseService.name);

  constructor(
    @InjectRepository(SettingKVEntity) private readonly kvRepo: Repository<SettingKVEntity>,
  ) {}

  async onModuleInit(): Promise<void> {
    await this.ensureRows();
  }

  private async ensureRows(): Promise<void> {
    const keys = [LICENSE_KEY_KV, LICENSE_ACTIVATED_AT_KV, TRIAL_STARTED_AT_KV];
    for (const k of keys) {
      const exist = await this.kvRepo.findOne({ where: { setting_key: k as any, user_id: IsNull() } });
      if (exist) continue;
      await this.kvRepo.save(this.kvRepo.create({
        setting_key: k as any,
        user_id: null,
        value_json: "null",
        readonly_flag: false,
      }));
    }
  }

  private async getKV(key: string): Promise<any> {
    const row = await this.kvRepo.findOne({ where: { setting_key: key as any, user_id: IsNull() } });
    if (!row) return null;
    try { return JSON.parse(row.value_json); } catch { return null; }
  }

  private async setKV(key: string, value: any): Promise<void> {
    const row = await this.kvRepo.findOne({ where: { setting_key: key as any, user_id: IsNull() } });
    const payload = JSON.stringify(value);
    if (row) {
      row.value_json = payload;
      await this.kvRepo.save(row);
    } else {
      await this.kvRepo.save(this.kvRepo.create({
        setting_key: key as any, user_id: null, value_json: payload, readonly_flag: false,
      }));
    }
  }

  private async seedTrialStartedAtIfMissing(): Promise<number> {
    const v = await this.getKV(TRIAL_STARTED_AT_KV);
    if (typeof v === "number" && Number.isFinite(v)) return v;
    const now = Math.floor(Date.now() / 1000);
    await this.setKV(TRIAL_STARTED_AT_KV, now);
    return now;
  }

  public async getInfo(): Promise<LicenseInfoDto> {
    await this.ensureRows();
    const machineId = computeMachineId();
    const licenseKey = await this.getKV(LICENSE_KEY_KV) as string | null;
    const activatedAt = await this.getKV(LICENSE_ACTIVATED_AT_KV) as number | null;
    let trialStartedAt = await this.getKV(TRIAL_STARTED_AT_KV) as number | null;
    if (trialStartedAt == null) trialStartedAt = await this.seedTrialStartedAtIfMissing();

    const now = Math.floor(Date.now() / 1000);
    const trialEndsAt = trialStartedAt + TRIAL_DAYS * 24 * 3600;
    const daysLeftRaw = Math.max(0, Math.floor((trialEndsAt - now) / 24 / 3600));
    const trialDaysLeft = Math.min(TRIAL_DAYS, daysLeftRaw);

    let status: LicenseStatus;
    let error: string | null = null;

    if (licenseKey) {
      const r: VerifyResult = verifyLicenseKey(licenseKey, machineId);
      if (r.ok) {
        status = "activated";
      } else {
        status = trialEndsAt < now ? "invalid" : "trial";
        error = `KEY_INVALID:${r.reason}`;
      }
    } else {
      status = trialEndsAt < now ? "expired" : "trial";
    }

    const keyTail = licenseKey ? licenseKey.replace(/[^A-Z2-7]/g, "").slice(-6).toUpperCase() : null;

    return {
      status,
      machine_id: machineId,
      machine_id_display: formatMachineDisplay(machineId),
      trial_started_at: trialStartedAt,
      trial_days_left: status === "activated" ? TRIAL_DAYS : trialDaysLeft,
      activated_at: activatedAt,
      license_key_tail: keyTail,
      error,
    };
  }

  public async activate(licenseKeyRaw: string): Promise<{ ok: boolean; info?: LicenseInfoDto; error?: string }> {
    await this.ensureRows();
    const key = (licenseKeyRaw ?? "").toString().trim();
    if (!key) return { ok: false, error: "EMPTY_KEY" };
    const machineId = computeMachineId();
    const r = verifyLicenseKey(key, machineId);
    if (!r.ok) {
      const info = await this.getInfo();
      return { ok: false, error: r.reason, info };
    }
    await this.setKV(LICENSE_KEY_KV, key);
    await this.setKV(LICENSE_ACTIVATED_AT_KV, Math.floor(Date.now() / 1000));
    await this.seedTrialStartedAtIfMissing();
    const info = await this.getInfo();
    return { ok: true, info };
  }

  public async revoke(): Promise<LicenseInfoDto> {
    await this.setKV(LICENSE_KEY_KV, null);
    await this.setKV(LICENSE_ACTIVATED_AT_KV, null);
    return this.getInfo();
  }

  public async requireActivatedOrTrial(): Promise<{ allowed: boolean; status: LicenseStatus; reason?: string }> {
    const info = await this.getInfo();
    if (info.status === "activated") return { allowed: true, status: "activated" };
    if (info.status === "trial") return { allowed: true, status: "trial" };
    return { allowed: false, status: info.status, reason: info.error ?? "TRIAL_EXPIRED" };
  }
}
