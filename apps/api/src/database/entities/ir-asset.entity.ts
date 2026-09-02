import { Column, Entity, Index, PrimaryGeneratedColumn, CreateDateColumn } from "typeorm";

@Entity({ name: "ir_assets" })
export class IrAssetEntity {
  @PrimaryGeneratedColumn("increment")
  id!: number;

  @Index()
  @Column({ type: "varchar", length: 64 })
  name!: string;

  @Column({ type: "varchar", length: 255, nullable: true })
  description!: string | null;

  @Column({ type: "varchar", length: 16, default: "amber" })
  accent!: "amber" | "cobalt" | "emerald" | "rose";

  @Column({ type: "varchar", length: 8 })
  kind!: "reverb" | "cab" | "tape" | "studio";

  @Column({ type: "text" })
  file_path_abs!: string;

  @Column({ type: "integer", default: 44100 })
  sample_rate_hz!: number;

  @Column({ type: "float", default: 1.0 })
  duration_sec!: number;

  @Column({ type: "integer", default: 2 })
  channel_count!: number;

  @Column({ type: "boolean", default: true })
  builtin!: boolean;

  @Column({ type: "varchar", length: 255, nullable: true })
  preview_url!: string | null;

  @CreateDateColumn({ name: "created_at" })
  created_at!: Date;
}
