import { Column, Entity, Index, PrimaryGeneratedColumn, CreateDateColumn } from "typeorm";

// 发行模块：本地 ↔ Workplace 发行 ID 映射（本地优先 + ID 映射）
@Entity({ name: "distribution_release_link" })
export class DistributionReleaseLinkEntity {
  @PrimaryGeneratedColumn("increment")
  id!: number;

  @Index({ unique: true })
  @Column({ type: "integer" })
  workplace_release_id!: number;

  @Column({ type: "varchar", length: 255, default: "" })
  title!: string;

  @Column({ type: "varchar", length: 32, nullable: true })
  release_type!: string | null;

  @Index()
  @Column({ type: "varchar", length: 32, nullable: true })
  status!: string | null;

  @Column({ type: "varchar", length: 32, nullable: true })
  upc!: string | null;

  // 来源溯源：AirTone 任务 ID / 本地文件路径等
  @Column({ type: "varchar", length: 255, nullable: true })
  local_source!: string | null;

  @Column({ type: "datetime", nullable: true })
  last_synced_at!: Date | null;

  @CreateDateColumn({ name: "created_at" })
  created_at!: Date;
}
