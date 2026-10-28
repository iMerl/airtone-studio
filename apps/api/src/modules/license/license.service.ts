import { Injectable, OnModuleInit } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { IsNull, Repository } from "typeorm";
import {
  computeMachineId,
  formatMachineDisplay,
  verifyLicenseKey,
  type VerifyResult,
} from "../../shared/license";
import { SettingKVEntity } from "../../database/entities/all-entities";
import type { ClaimBenefitsResponseDto, LicenseBenefitsDto, LicenseInfoDto, LicenseStatus } from "@airtone/shared";

export const LICENSE_KEY_KV = "__license.key" as const;
export const LICENSE_ACTIVATED_AT_KV = "__license.activated_at" as const;
export const LICENSE_CREDITS_CLAIMED_AT_KV = "__license.credits_claimed_at" as const;

export const CREDITS_AMOUNT = 50;
export const DEFAULT_WORKPLACE_REDEEM_URL = "https://workplace.melosian.com/airtone/redeem";

function getRedeemUrl(): string {
  return process.env.AIRTONE_WORKPLACE_REDEEM_URL?.trim() || DEFAULT_WORKPLACE_REDEEM_URL;
}

@Injectable()
export class LicenseService implements OnModuleInit {
  constructor(
    @InjectRepository(SettingKVEntity) private readonly kvRepo: Repository<SettingKVEntity>,
  ) {}

  async onModuleInit(): Promise<void> {
    await this.ensureRows();
  }

  private async ensureRows(): Promise<void> {
    const keys = [LICENSE_KEY_KV, LICENSE_ACTIVATED_AT_KV, LICENSE_CREDITS_CLAIMED_AT_KV];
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

  public async getInfo(): Promise<LicenseInfoDto> {
    await this.ensureRows();
    const machineId = computeMachineId();
    const licenseKey = await this.getKV(LICENSE_KEY_KV) as string | null;
    const activatedAt = await this.getKV(LICENSE_ACTIVATED_AT_KV) as number | null;

    let status: LicenseStatus = "free";
    let error: string | null = null;

    if (licenseKey) {
      const r: VerifyResult = verifyLicenseKey(licenseKey, machineId);
      if (r.ok) {
        status = "activated";
      } else {
        // 激活码失效不再影响使用，仅降级为免费版并给出提示
        status = "invalid";
        error = r.reason;
      }
    }

    const keyTail = licenseKey ? licenseKey.replace(/[^A-Z2-7]/g, "").slice(-6).toUpperCase() : null;

    return {
      status,
      machine_id: machineId,
      machine_id_display: formatMachineDisplay(machineId),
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
    const info = await this.getInfo();
    return { ok: true, info };
  }

  public async revoke(): Promise<LicenseInfoDto> {
    await this.setKV(LICENSE_KEY_KV, null);
    await this.setKV(LICENSE_ACTIVATED_AT_KV, null);
    await this.setKV(LICENSE_CREDITS_CLAIMED_AT_KV, null);
    return this.getInfo();
  }

  public async getBenefits(): Promise<LicenseBenefitsDto> {
    const info = await this.getInfo();
    const claimedAt = await this.getKV(LICENSE_CREDITS_CLAIMED_AT_KV) as number | null;
    return {
      credits_amount: CREDITS_AMOUNT,
      eligible: info.status === "activated",
      claimed: typeof claimedAt === "number",
      claimed_at: typeof claimedAt === "number" ? claimedAt : null,
      redeem_url: getRedeemUrl(),
    };
  }

  public async claimBenefits(): Promise<{ ok: boolean; error?: string; data?: ClaimBenefitsResponseDto }> {
    const info = await this.getInfo();
    if (info.status !== "activated") {
      return { ok: false, error: "NOT_ACTIVATED" };
    }
    const licenseKey = await this.getKV(LICENSE_KEY_KV) as string | null;
    if (!licenseKey) {
      return { ok: false, error: "NO_LICENSE_KEY" };
    }
    let claimedAt = await this.getKV(LICENSE_CREDITS_CLAIMED_AT_KV) as number | null;
    if (typeof claimedAt !== "number") {
      claimedAt = Math.floor(Date.now() / 1000);
      await this.setKV(LICENSE_CREDITS_CLAIMED_AT_KV, claimedAt);
    }
    return {
      ok: true,
      data: {
        ok: true,
        claimed_at: claimedAt,
        redeem_url: getRedeemUrl(),
        machine_id_display: info.machine_id_display,
        license_key: licenseKey,
      },
    };
  }
}
