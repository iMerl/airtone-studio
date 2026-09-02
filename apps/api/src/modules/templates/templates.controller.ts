import { Body, Controller, Get, Param, Post, Query } from "@nestjs/common";
import { TemplatesService } from "./templates.service";
import type { SaveTemplateBody, TemplateKind } from "@airtone/shared";

@Controller("templates")
export class TemplatesController {
  constructor(private readonly svc: TemplatesService) {}

  @Get("/")
  list(@Query("kind") kind?: TemplateKind) { return this.svc.list(kind); }

  @Post("/")
  save(@Body() body: SaveTemplateBody) { return this.svc.save(body); }

  @Get("/ir-assets")
  listIr() { return this.svc.listIr(); }
}
