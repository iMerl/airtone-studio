import { Body, Controller, Get, HttpException, HttpStatus, Post } from "@nestjs/common";
import { ACTIVATE_REQUEST_SCHEMA, LICENSE_INFO_DTO_SCHEMA } from "@airtone/shared";
import { LicenseService } from "./license.service";

@Controller("license")
export class LicenseController {
  constructor(private readonly service: LicenseService) {}

  @Get("/info")
  async info() {
    const info = await this.service.getInfo();
    return LICENSE_INFO_DTO_SCHEMA.parse(info);
  }

  @Post("/activate")
  async activate(@Body() body: unknown) {
    const req = ACTIVATE_REQUEST_SCHEMA.safeParse(body);
    if (!req.success) {
      throw new HttpException({ ok: false, error: "INVALID_PAYLOAD" }, HttpStatus.BAD_REQUEST);
    }
    const result = await this.service.activate(req.data.license_key);
    if (!result.ok) {
      throw new HttpException({ ok: false, error: result.error, info: result.info }, HttpStatus.PAYMENT_REQUIRED);
    }
    return { ok: true as const, info: result.info };
  }

  @Post("/revoke")
  async revoke() {
    const info = await this.service.revoke();
    return { ok: true as const, info };
  }

  @Get("/benefits")
  async benefits() {
    return this.service.getBenefits();
  }

  @Post("/benefits/claim")
  async claimBenefits() {
    const result = await this.service.claimBenefits();
    if (!result.ok) {
      throw new HttpException({ ok: false, error: result.error }, HttpStatus.FORBIDDEN);
    }
    return result.data;
  }
}
