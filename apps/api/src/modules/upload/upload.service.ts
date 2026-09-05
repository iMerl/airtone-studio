import { BadRequestException, Injectable } from "@nestjs/common";
import * as fs from "fs/promises";
import * as path from "path";
import * as os from "os";

@Injectable()
export class UploadService {
  private uploadDir: string;

  constructor() {
    this.uploadDir = (process.env.AIRTONE_UPLOAD_DIR ?? "{HOME}/.airtone-studio/uploads").replace(/\{HOME\}/g, os.homedir());
  }

  async accept(file: { buffer?: Buffer; originalName: string; path?: string }): Promise<{ input_object_key: string; size: number }> {
    await fs.mkdir(this.uploadDir, { recursive: true });
    const key = `${Date.now()}-${Math.random().toString(36).slice(2, 10)}-${file.originalName}`;
    const abs = path.join(this.uploadDir, key);
    if (file.buffer) await fs.writeFile(abs, file.buffer);
    else if (file.path) await fs.rename(file.path, abs);
    else throw new BadRequestException("No buffer or path");
    const s = await fs.stat(abs);
    return { input_object_key: abs, size: s.size };
  }
}
