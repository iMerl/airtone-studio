import { Controller, Post, UploadedFile } from "@nestjs/common";
import { UploadService } from "./upload.service";

@Controller("upload")
export class UploadController {
  constructor(private readonly svc: UploadService) {}

  @Post("generic")
  async upload(@UploadedFile() file: Express.Multer.File | any) {
    return this.svc.accept(file as any);
  }
}
