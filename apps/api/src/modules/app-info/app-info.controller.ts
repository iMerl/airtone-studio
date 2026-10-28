import { Controller, Get } from "@nestjs/common";
import { AppInfoService } from "./app-info.service";

@Controller("app")
export class AppInfoController {
  constructor(private readonly service: AppInfoService) {}

  @Get("/version")
  version() {
    return this.service.getVersion();
  }

  @Get("/update-check")
  updateCheck() {
    return this.service.checkUpdate();
  }
}
