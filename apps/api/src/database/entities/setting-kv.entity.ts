import { Column, Entity, Index, PrimaryColumn, CreateDateColumn, UpdateDateColumn } from "typeorm";

@Entity({ name: "setting_kv" })
export class SettingKVEntity {
  @PrimaryColumn({ type: "varchar", length: 64 })
  setting_key!: string;

  @Index()
  @Column({ type: "varchar", length: 32, nullable: true })
  user_id!: string | null;

  @Column({ type: "text" })
  value_json!: string;

  @Column({ type: "boolean", default: false })
  readonly_flag!: boolean;

  @CreateDateColumn({ name: "created_at" })
  created_at!: Date;

  @UpdateDateColumn({ name: "updated_at" })
  updated_at!: Date;
}
