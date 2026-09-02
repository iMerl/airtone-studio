import { Column, Entity, Index, PrimaryGeneratedColumn, CreateDateColumn } from "typeorm";
import { TEMPLATE_KIND, type TemplateKind } from "@airtone/shared";

@Entity({ name: "templates" })
export class TemplateEntity {
  @PrimaryGeneratedColumn("increment")
  id!: number;

  @Index()
  @Column({ type: "varchar", length: 32 })
  kind!: TemplateKind;

  @Column({ type: "varchar", length: 64 })
  name!: string;

  @Column({ type: "varchar", length: 255, nullable: true })
  description!: string | null;

  @Column({ type: "varchar", length: 16, nullable: true })
  accent!: "amber" | "cobalt" | "emerald" | "rose" | null;

  @Column({ type: "simple-json" })
  payload_json!: Record<string, unknown>;

  @Column({ type: "boolean", default: false })
  builtin!: boolean;

  @CreateDateColumn({ name: "created_at" })
  created_at!: Date;

  @Column({ type: "varchar", length: 32, nullable: true })
  user_id!: string | null;
}
