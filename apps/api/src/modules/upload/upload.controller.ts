import { BadRequestException, Controller, Post, Req } from "@nestjs/common";
import { UploadService } from "./upload.service";

@Controller("upload")
export class UploadController {
  constructor(private readonly svc: UploadService) {}

  @Post("generic")
  async upload(@Req() req: any) {
    const part = await req.file?.();
    if (!part) throw new BadRequestException("missing multipart file");
    const buf = await part.toBuffer();
    return this.svc.accept({ buffer: buf, originalName: part.filename || "upload.bin" });
  }
}
