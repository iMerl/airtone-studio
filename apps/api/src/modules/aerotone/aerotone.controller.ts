import { BadRequestException, Body, Controller, Post, Req } from "@nestjs/common";
import { AeroToneService } from "./aerotone.service";
import type { CreateAeroToneBody } from "@airtone/shared";

@Controller("aerotone")
export class AeroToneController {
  constructor(private readonly svc: AeroToneService) {}

  @Post("upload")
  async upload(@Req() req: any) {
    const part = await req.file?.();
    if (!part) throw new BadRequestException("missing multipart file");
    const buf = await part.toBuffer();
    return this.svc.acceptUpload({ buffer: buf, originalName: part.filename || "upload.bin" });
  }

  @Post("create")
  async create(@Body() body: CreateAeroToneBody) {
    return this.svc.create(body);
  }
}
