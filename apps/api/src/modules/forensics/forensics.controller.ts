import { BadRequestException, Body, Controller, Post, Req } from "@nestjs/common";
import { ForensicsService } from "./forensics.service";
import type { CreateCleanupBody, CreateForensicsBody } from "@airtone/shared";

@Controller("forensics")
export class ForensicsController {
  constructor(private readonly svc: ForensicsService) {}

  @Post("upload")
  async upload(@Req() req: any) {
    const part = await req.file?.();
    if (!part) throw new BadRequestException("missing multipart file");
    const buf = await part.toBuffer();
    return this.svc.acceptUpload({ buffer: buf, originalName: part.filename || "upload.bin" });
  }

  @Post("detections")
  async createDetection(@Body() body: CreateForensicsBody) {
    return this.svc.createDetection(body);
  }

  @Post("cleanup")
  async createCleanup(@Body() body: CreateCleanupBody) {
    return this.svc.createCleanup(body);
  }
}
