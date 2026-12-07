import { ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { Repository } from "typeorm";
import * as fs from "fs/promises";
import * as path from "path";
import * as os from "os";
import { TaskEntity } from "../../database/entities/all-entities";
import { LIST_TASK_QUERY_SCHEMA, TASK_RO_SCHEMA, type ListTaskQuery, type TaskRO, type TaskListRO } from "@airtone/shared";

// 解析工作区目录：与 upload.service / main.ts 的 {WORKSPACE}/{HOME} 占位规则保持一致
function resolveDir(raw: string): string {
  const ws = process.env.AIRTONE_WORKSPACE_ROOT?.trim() ? path.resolve(process.env.AIRTONE_WORKSPACE_ROOT.trim()) : process.cwd();
  return raw.replace(/\{HOME\}/g, os.homedir()).replace(/\{WORKSPACE\}/g, ws);
}

// 仅允许删除 uploads / exports 目录内的路径，防止异常数据导致误删系统文件
function isInside(target: string, dir: string): boolean {
  const rel = path.relative(path.resolve(dir), path.resolve(target));
  return rel !== "" && !rel.startsWith("..") && !path.isAbsolute(rel);
}

function formatDuration(s: number | null): string | null {
  if (s == null || isNaN(s)) return null;
  const m = Math.floor(s / 60); const r = s % 60;
  return `${m}:${String(r).padStart(2, "0")}`;
}

function toRO(t: TaskEntity): TaskRO {
  return TASK_RO_SCHEMA.parse({
    id: t.id,
    module: t.module,
    title: t.title,
    status: t.status,
    progress: t.progress,
    current_step: t.current_step,
    duration_sec: t.duration_sec != null ? Math.round(t.duration_sec) : null,
    duration_fmt: t.duration_fmt ?? formatDuration(t.duration_sec),
    outputs: t.outputs ?? {},
    reports: t.reports ?? {},
    error_code: t.error_code,
    error_message: t.error_message,
    created_at: t.created_at?.toISOString(),
    started_at: t.started_at?.toISOString?.() ?? null,
    finished_at: t.finished_at?.toISOString?.() ?? null,
    payload_json: t.payload_json,
    output_dir_abs: t.output_dir_abs,
    input_object_key: t.input_object_key,
  });
}

@Injectable()
export class TasksService {
  constructor(
    @InjectRepository(TaskEntity) private readonly tasksRepo: Repository<TaskEntity>,
  ) {}

  async list(q: ListTaskQuery): Promise<TaskListRO> {
    const query = LIST_TASK_QUERY_SCHEMA.parse(q);
    const qb = this.tasksRepo.createQueryBuilder("t");
    if (query.module) qb.andWhere("t.module = :module", { module: query.module });
    if (query.status) qb.andWhere("t.status = :status", { status: query.status });
    if (query.title_like) qb.andWhere("t.title LIKE :like", { like: `%${query.title_like}%` });
    const total = await qb.getCount();
    const items = await qb.orderBy("t.created_at", "DESC")
      .skip((query.page - 1) * query.page_size)
      .take(query.page_size)
      .getMany();
    return { items: items.map(toRO), total, page: query.page, page_size: query.page_size };
  }

  async detail(id: string): Promise<TaskRO | null> {
    const t = await this.tasksRepo.findOne({ where: { id } });
    if (!t) return null;
    return toRO(t);
  }

  async cancel(id: string): Promise<TaskRO | null> {
    const t = await this.tasksRepo.findOne({ where: { id } });
    if (!t) return null;
    if (t.status !== "pending" && t.status !== "queued" && t.status !== "processing") return toRO(t);
    t.status = "cancelled";
    t.finished_at = new Date();
    t.current_step = "cancelled";
    await this.tasksRepo.save(t);
    return toRO(t);
  }

  async remove(id: string): Promise<{ deleted: true }> {
    const t = await this.tasksRepo.findOne({ where: { id } });
    if (!t) throw new NotFoundException("任务不存在");
    if (t.status === "pending" || t.status === "queued" || t.status === "processing") {
      throw new ConflictException("任务处理中，请先取消后再删除");
    }

    const uploadDir = resolveDir(process.env.AIRTONE_UPLOAD_DIR ?? "{WORKSPACE}/workspace/uploads");
    const exportDir = resolveDir(process.env.AIRTONE_EXPORT_DIR ?? "{WORKSPACE}/workspace/exports");

    // 先清理本地文件；文件缺失或清理失败不阻断数据库记录删除
    if (t.output_dir_abs && isInside(t.output_dir_abs, exportDir)) {
      await fs.rm(t.output_dir_abs, { recursive: true, force: true }).catch(() => undefined);
    }
    if (t.input_object_key) {
      // input_object_key 现为绝对路径；对历史/外部传入的相对 key 也做兼容解析
      const inputPath = path.isAbsolute(t.input_object_key) ? t.input_object_key : path.join(uploadDir, t.input_object_key);
      if (isInside(inputPath, uploadDir)) {
        await fs.rm(inputPath, { force: true }).catch(() => undefined);
      }
    }

    await this.tasksRepo.delete({ id });
    return { deleted: true };
  }

  async dashboard(): Promise<{ total: number; processing: number; completed_24h: number; failed: number; avg_mastering_ms: number; avg_aerotone_ms: number; recent: TaskRO[] }> {
    const total = await this.tasksRepo.count();
    const processing = await this.tasksRepo.count({ where: { status: "processing" as any } });
    const failed = await this.tasksRepo.count({ where: { status: "failed" as any } });
    const d24 = new Date(Date.now() - 24 * 3600 * 1000);
    const completed24 = await this.tasksRepo.createQueryBuilder("t").where("t.status = 'completed' AND t.finished_at > :d", { d: d24 }).getCount();
    const recent = await this.tasksRepo.find({ order: { created_at: "DESC" as any }, take: 10 });
    return {
      total, processing, failed, completed_24h: completed24,
      avg_mastering_ms: 0, avg_aerotone_ms: 0,
      recent: recent.map(toRO),
    };
  }
}
