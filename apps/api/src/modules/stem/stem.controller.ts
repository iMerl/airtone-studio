import { BadRequestException, Body, Controller, Post, Req } from "@nestjs/common";
import { StemService } from "./stem.service";
import type { CreateStemBody } from "@airtone/shared";

@Controller("stem")
export class StemController {
  constructor(private readonly svc: StemService) {}

  @Post("upload")
  async upload(@Req() req: any) {
    const part = await req.file?.();
    if (!part) throw new BadRequestException("missing multipart file");
    const buf = await part.toBuffer();
    return this.svc.acceptUpload({ buffer: buf, originalName: part.filename || "upload.bin" });
  }

  @Post("create")
  async create(@Body() body: CreateStemBody) {
    return this.svc.create(body);
  }
}
