import { BadRequestException, Body, Controller, Post, Req } from "@nestjs/common";
import { MasteringService } from "./mastering.service";
import type { CreateMasteringBody } from "@airtone/shared";

@Controller("smart-mastering")
export class MasteringController {
  constructor(private readonly svc: MasteringService) {}

  @Post("upload")
  async upload(@Req() req: any) {
    const part = await req.file?.();
    if (!part) throw new BadRequestException("missing multipart file");
    const buf = await part.toBuffer();
    return this.svc.acceptUpload({ buffer: buf, originalName: part.filename || "upload.bin" });
  }

  @Post("create")
  async create(@Body() body: CreateMasteringBody) {
    return this.svc.create(body);
  }
}
