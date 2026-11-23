import { Column, Entity, Index, PrimaryGeneratedColumn, CreateDateColumn, UpdateDateColumn } from "typeorm";

// 发行模块：Workplace 账号会话（凭证加密存储）
@Entity({ name: "distribution_account" })
export class DistributionAccountEntity {
  @PrimaryGeneratedColumn("increment")
  id!: number;

  @Index()
  @Column({ type: "varchar", length: 255 })
  base_url!: string;

  @Column({ type: "varchar", length: 255 })
  email!: string;

  // AES-256-GCM 加密后的 access_token（明文绝不落库）
  @Column({ type: "text" })
  token_enc!: string;

  @Column({ type: "datetime", nullable: true })
  token_expire_at!: Date | null;

  @Column({ type: "varchar", length: 128, nullable: true })
  user_nickname!: string | null;

  @Column({ type: "varchar", length: 32, nullable: true })
  user_role!: string | null;

  @CreateDateColumn({ name: "created_at" })
  created_at!: Date;

  @UpdateDateColumn({ name: "updated_at" })
  updated_at!: Date;
}
