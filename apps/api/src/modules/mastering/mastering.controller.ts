import { Body, Controller, Post, UploadedFile, UseInterceptors } from "@nestjs/common";
import { MasteringService } from "./mastering.service";
import type { CreateMasteringBody } from "@airtone/shared";

@Controller("smart-mastering")
export class MasteringController {
  constructor(private readonly svc: MasteringService) {}

  @Post("upload")
  async upload(@UploadedFile() file: Express.Multer.File | any) {
    return this.svc.acceptUpload(file as any);
  }

  @Post("create")
  async create(@Body() body: CreateMasteringBody) {
    return this.svc.create(body);
  }
}
