import "reflect-metadata";
import { MigrationInterface, QueryRunner } from "typeorm";

// 发行模块（Distribution）数据表：账号会话 + 发行 ID 映射
export class AddDistribution1700000000003 implements MigrationInterface {
  name = "AddDistribution1700000000003";

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE IF NOT EXISTS "distribution_account" (
        "id" integer PRIMARY KEY AUTOINCREMENT NOT NULL,
        "base_url" varchar(255) NOT NULL,
        "email" varchar(255) NOT NULL,
        "token_enc" text NOT NULL,
        "token_expire_at" datetime,
        "user_nickname" varchar(128),
        "user_role" varchar(32),
        "created_at" datetime NOT NULL DEFAULT (datetime('now')),
        "updated_at" datetime NOT NULL DEFAULT (datetime('now'))
      )`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_distribution_account_base_url" ON "distribution_account" ("base_url")`,
    );

    await queryRunner.query(
      `CREATE TABLE IF NOT EXISTS "distribution_release_link" (
        "id" integer PRIMARY KEY AUTOINCREMENT NOT NULL,
        "workplace_release_id" integer NOT NULL,
        "title" varchar(255) NOT NULL DEFAULT '',
        "release_type" varchar(32),
        "status" varchar(32),
        "upc" varchar(32),
        "local_source" varchar(255),
        "last_synced_at" datetime,
        "created_at" datetime NOT NULL DEFAULT (datetime('now'))
      )`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "IDX_distribution_release_link_wid" ON "distribution_release_link" ("workplace_release_id")`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_distribution_release_link_status" ON "distribution_release_link" ("status")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "distribution_release_link"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "distribution_account"`);
  }
}
