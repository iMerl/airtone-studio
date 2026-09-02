import { Body, Controller, Delete, Get, Patch } from "@nestjs/common";
import { FACTORY_SETTINGS_SCHEMA, SETTINGS_PATCH_DTO_SCHEMA, type SettingsPatchDTO } from "@airtone/shared";
import { SettingsService } from "./settings.service";

@Controller("settings")
export class SettingsController {
  constructor(private readonly svc: SettingsService) {}

  @Get("/")
  async get() {
    return this.svc.getEffective();
  }

  @Patch("/")
  async patch(@Body() body: SettingsPatchDTO) {
    return this.svc.patch(body);
  }

  @Delete("/reset")
  async reset() {
    return this.svc.resetAll();
  }

  @Get("/factory")
  factory() {
    return FACTORY_SETTINGS_SCHEMA.parse({});
  }
}
