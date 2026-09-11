import { Injectable } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { Repository } from "typeorm";
import { TaskEntity } from "../../database/entities/all-entities";
import { LIST_TASK_QUERY_SCHEMA, TASK_RO_SCHEMA, type ListTaskQuery, type TaskRO, type TaskListRO } from "@airtone/shared";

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
