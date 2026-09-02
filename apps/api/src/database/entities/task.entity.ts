import { Column, Entity, Index, PrimaryGeneratedColumn, CreateDateColumn, UpdateDateColumn } from "typeorm";
import { TASK_MODULE, TASK_STATUS, type TaskModule, type TaskStatus } from "@airtone/shared";

@Entity({ name: "tasks" })
export class TaskEntity {
  @PrimaryGeneratedColumn("uuid")
  id!: string;

  @Column({ type: "varchar", length: 32 })
  module!: TaskModule;

  @Column({ type: "varchar", length: 255 })
  title!: string;

  @Index()
  @Column({ type: "varchar", length: 32, default: "pending" })
  status!: TaskStatus;

  @Column({ type: "float", default: 0 })
  progress!: number;

  @Column({ type: "varchar", length: 128, nullable: true })
  current_step!: string | null;

  @Column({ type: "text", nullable: true })
  input_object_key!: string | null;

  @Column({ type: "text", nullable: true })
  output_dir_abs!: string | null;

  @Column({ type: "simple-json", nullable: true })
  outputs!: Record<string, string> | null;

  @Column({ type: "simple-json", nullable: true })
  reports!: Record<string, unknown> | null;

  @Column({ type: "simple-json", nullable: true })
  payload_json!: Record<string, unknown> | null;

  @Column({ type: "integer", nullable: true })
  duration_sec!: number | null;

  @Column({ type: "varchar", length: 32, nullable: true })
  duration_fmt!: string | null;

  @Column({ type: "varchar", length: 64, nullable: true })
  error_code!: string | null;

  @Column({ type: "text", nullable: true })
  error_message!: string | null;

  @CreateDateColumn({ name: "created_at" })
  created_at!: Date;

  @Column({ type: "datetime", nullable: true })
  started_at!: Date | null;

  @Column({ type: "datetime", nullable: true })
  finished_at!: Date | null;

  @UpdateDateColumn({ name: "updated_at" })
  updated_at!: Date;

  @Column({ type: "integer", nullable: true })
  template_id_fk!: number | null;

  @Column({ type: "varchar", length: 64, nullable: true })
  queue_mode!: "memory" | "redis" | null;
}
