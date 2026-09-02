import { Controller, Get, Query } from "@nestjs/common";
import { DiagnosticsService } from "./diagnostics.service";

@Controller("diagnostics")
export class DiagnosticsController {
  constructor(private readonly svc: DiagnosticsService) {}

  @Get("/ping")
  ping(): { pong: string; at: string } {
    return { pong: "ok", at: new Date().toISOString() };
  }

  @Get("/selftest")
  selftest(@Query("skip_queue") skip_queue?: string) {
    return this.svc.run({ skipQueue: skip_queue !== undefined && skip_queue !== "0" && skip_queue !== "false" });
  }
}
