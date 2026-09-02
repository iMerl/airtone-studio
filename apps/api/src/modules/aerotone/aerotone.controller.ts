import { Body, Controller, Post, UploadedFile } from "@nestjs/common";
import { AeroToneService } from "./aerotone.service";
import type { CreateAeroToneBody } from "@airtone/shared";

@Controller("aerotone")
export class AeroToneController {
  constructor(private readonly svc: AeroToneService) {}

  @Post("upload")
  async upload(@UploadedFile() file: Express.Multer.File | any) {
    return this.svc.acceptUpload(file as any);
  }

  @Post("create")
  async create(@Body() body: CreateAeroToneBody) {
    return this.svc.create(body);
  }
}
