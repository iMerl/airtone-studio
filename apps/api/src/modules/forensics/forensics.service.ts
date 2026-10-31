import { BadRequestException, Injectable } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { InjectQueue } from "@nestjs/bullmq";
import { Queue } from "bullmq";
import { Repository } from "typeorm";
import * as fs from "fs/promises";
import * as fsSync from "fs";
import * as path from "path";
import * as os from "os";
import { TaskEntity } from "../../database/entities/all-entities";
import {
  CREATE_CLEANUP_BODY_SCHEMA,
  CREATE_FORENSICS_BODY_SCHEMA,
  type CreateCleanupBody,
  type CreateForensicsBody,
} from "@airtone/shared";
import { isMemoryQueueMode, runMemoryJob } from "../queue/memory-runner";
import { sanitizeFilename } from "../queue/base-dsp.processor";
import { ForensicsProcessor } from "./processors/forensics.processor";
import { CleanupProcessor } from "./processors/cleanup.processor";

@Injectable()
export class ForensicsService {
  private readonly uploadDir: string;
  private readonly exportDir: string;

  constructor(
    @InjectRepository(TaskEntity) private readonly tasksRepo: Repository<TaskEntity>,
    @InjectQueue("forensics") private readonly detectionQueue: Queue,
    @InjectQueue("cleanup") private readonly cleanupQueue: Queue,
    private readonly detectionProcessor: ForensicsProcessor,
    private readonly cleanupProcessor: CleanupProcessor,
  ) {
    const ws = process.env.AIRTONE_WORKSPACE_ROOT?.trim() ? path.resolve(process.env.AIRTONE_WORKSPACE_ROOT.trim()) : process.cwd();
    const expand = (p: string) => p.replace(/\{HOME\}/g, os.homedir()).replace(/\{WORKSPACE\}/g, ws);
    this.uploadDir = expand(process.env.AIRTONE_UPLOAD_DIR ?? "{WORKSPACE}/workspace/uploads");
    this.exportDir = expand(process.env.AIRTONE_EXPORT_DIR ?? "{WORKSPACE}/workspace/exports");
  }

  async acceptUpload(file: { buffer?: Buffer; originalName: string; path?: string }): Promise<{ input_object_key: string; size: number }> {
    await fs.mkdir(this.uploadDir, { recursive: true });
    const safe = sanitizeFilename(file.originalName || "audio");
    const key = `${Date.now()}-${Math.random().toString(36).slice(2, 10)}-${safe}`;
    const abs = path.join(this.uploadDir, key);
    if (file.buffer) await fs.writeFile(abs, file.buffer);
    else if (file.path) await fs.rename(file.path, abs);
    else throw new BadRequestException("No buffer or path");
    const s = await fs.stat(abs);
    return { input_object_key: abs, size: s.size };
  }

  async createDetection(body: CreateForensicsBody): Promise<{ taskId: string }> {
    const b = CREATE_FORENSICS_BODY_SCHEMA.parse(body);
    if (!fsSync.existsSync(b.input_object_key)) throw new BadRequestException("input_object_key does not exist");
    const out = await this.makeOutputDir("forensics");
    const task = await this.tasksRepo.save(this.tasksRepo.create({
      module: "forensics",
      title: b.title,
      status: "queued",
      progress: 0,
      current_step: "queued",
      input_object_key: b.input_object_key,
      output_dir_abs: out,
      payload_json: b.payload as any,
    }));
    const jobData = {
      taskId: task.id,
      module: "forensics",
      input_object_key: b.input_object_key,
      output_dir_abs: out,
      payload: b.payload,
      output_formats: [],
    };
    if (isMemoryQueueMode()) runMemoryJob(this.detectionProcessor, `task-${task.id}`, jobData);
    else await this.detectionQueue.add(`task-${task.id}`, jobData, { removeOnComplete: true, removeOnFail: 100 });
    return { taskId: task.id };
  }

  async createCleanup(body: CreateCleanupBody): Promise<{ taskId: string }> {
    const b = CREATE_CLEANUP_BODY_SCHEMA.parse(body);
    if (!fsSync.existsSync(b.input_object_key)) throw new BadRequestException("input_object_key does not exist");
    if (b.payload.method === "manual_region" && b.payload.regions.length === 0) {
      throw new BadRequestException("manual_region 模式至少需要一个时间区间");
    }
    for (const r of b.payload.regions) {
      if (r.end_sec <= r.start_sec) throw new BadRequestException("区间结束时间必须大于开始时间");
    }
    const out = await this.makeOutputDir("cleanup");
    const task = await this.tasksRepo.save(this.tasksRepo.create({
      module: "cleanup",
      title: b.title,
      status: "queued",
      progress: 0,
      current_step: "queued",
      input_object_key: b.input_object_key,
      output_dir_abs: out,
      payload_json: b.payload as any,
    }));
    const jobData = {
      taskId: task.id,
      module: "cleanup",
      input_object_key: b.input_object_key,
      output_dir_abs: out,
      payload: b.payload,
      output_formats: [b.payload.output_format],
    };
    if (isMemoryQueueMode()) runMemoryJob(this.cleanupProcessor, `task-${task.id}`, jobData);
    else await this.cleanupQueue.add(`task-${task.id}`, jobData, { removeOnComplete: true, removeOnFail: 100 });
    return { taskId: task.id };
  }

  private async makeOutputDir(prefix: string): Promise<string> {
    const out = path.join(this.exportDir, `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);
    await fs.mkdir(out, { recursive: true });
    return out;
  }
}
