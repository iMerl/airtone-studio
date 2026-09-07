import { BadRequestException, Injectable, Logger } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { InjectQueue } from "@nestjs/bullmq";
import { Queue } from "bullmq";
import { Repository } from "typeorm";
import * as fs from "fs/promises";
import * as path from "path";
import * as os from "os";
import { TaskEntity } from "../../database/entities/all-entities";
import { CREATE_AEROTONE_BODY_SCHEMA, type CreateAeroToneBody } from "@airtone/shared";
import { isMemoryQueueMode, runMemoryJob } from "../queue/memory-runner";
import { AeroToneProcessor } from "./processors/aerotone.processor";

@Injectable()
export class AeroToneService {
  private readonly logger = new Logger(AeroToneService.name);
  private uploadDir: string;
  private exportDir: string;

  constructor(
    @InjectRepository(TaskEntity) private readonly tasksRepo: Repository<TaskEntity>,
    @InjectQueue("aerotone") private readonly queue: Queue,
    private readonly processor: AeroToneProcessor,
  ) {
    const ws = process.env.AIRTONE_WORKSPACE_ROOT?.trim() ? path.resolve(process.env.AIRTONE_WORKSPACE_ROOT.trim()) : process.cwd();
    const expand = (p: string) => p.replace(/\{HOME\}/g, os.homedir()).replace(/\{WORKSPACE\}/g, ws);
    this.uploadDir = expand(process.env.AIRTONE_UPLOAD_DIR ?? "{WORKSPACE}/workspace/uploads");
    this.exportDir = expand(process.env.AIRTONE_EXPORT_DIR ?? "{WORKSPACE}/workspace/exports");
  }

  async acceptUpload(file: { buffer?: Buffer; originalName: string; path?: string }): Promise<{ input_object_key: string; size: number }> {
    await fs.mkdir(this.uploadDir, { recursive: true });
    const key = `${Date.now()}-${Math.random().toString(36).slice(2, 10)}-${file.originalName}`;
    const abs = path.join(this.uploadDir, key);
    if (file.buffer) await fs.writeFile(abs, file.buffer);
    else if (file.path) await fs.rename(file.path, abs);
    else throw new BadRequestException("No buffer or path");
    const s = await fs.stat(abs);
    return { input_object_key: abs, size: s.size };
  }

  async create(body: CreateAeroToneBody): Promise<{ taskId: string }> {
    const b = CREATE_AEROTONE_BODY_SCHEMA.parse(body);
    const out = path.join(this.exportDir, `aerotone-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);
    await fs.mkdir(out, { recursive: true });
    const t = await this.tasksRepo.save(this.tasksRepo.create({
      module: "aerotone",
      title: b.title,
      status: "queued",
      progress: 0,
      current_step: "queued",
      input_object_key: b.input_object_key,
      output_dir_abs: out,
      payload_json: b.payload as any,
    }));
    const jobData = {
      taskId: t.id,
      module: "aerotone",
      input_object_key: b.input_object_key,
      output_dir_abs: out,
      payload: b.payload,
      output_formats: b.output_formats,
      stats_enable: b.stats_enable,
    };
    if (isMemoryQueueMode()) {
      runMemoryJob(this.processor, `task-${t.id}`, jobData);
    } else {
      await this.queue.add(`task-${t.id}`, jobData, { removeOnComplete: true, removeOnFail: 100 });
    }
    return { taskId: t.id };
  }
}
