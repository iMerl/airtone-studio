import "reflect-metadata";
import * as dotenv from "dotenv";
import { DataSource } from "typeorm";
import type { SqljsConnectionOptions } from "typeorm/driver/sqljs/SqljsConnectionOptions";
import * as path from "path";
import * as os from "os";
import * as fs from "fs";
import { TaskEntity, TemplateEntity, IrAssetEntity, SettingKVEntity, DistributionAccountEntity, DistributionReleaseLinkEntity } from "./entities/all-entities";
import { Initial1700000000001 } from "./migrations/1700000000001-Initial";
import { UpdateIrAssets1700000000002 } from "./migrations/1700000000002-UpdateIrAssets";
import { AddDistribution1700000000003 } from "./migrations/1700000000003-AddDistribution";

dotenv.config({ path: path.resolve(__dirname, "../../../.env") });
dotenv.config({ path: path.resolve(__dirname, "../../.env") });
dotenv.config({ path: path.resolve(__dirname, "../.env") });

function workspaceRoot(): string {
  const env = process.env.AIRTONE_WORKSPACE_ROOT?.trim();
  if (env) return path.resolve(env);
  return process.cwd();
}

export function expand(p: string): string {
  return p
    .replace(/\{HOME\}/g, os.homedir())
    .replace(/\{WORKSPACE\}/g, workspaceRoot())
    .replace(/\{AIRTONE_HOME\}/g, process.env.AIRTONE_DATA_DIR ?? path.join(workspaceRoot(), "workspace", "data"))
    .replace(/\{USER\}/g, process.env.USER ?? "user")
    .replace(/\{PROJECT\}/g, "default");
}

const DATA_DIR = expand(process.env.AIRTONE_DATA_DIR ?? "{WORKSPACE}/workspace/data");
const DB_PATH = path.join(DATA_DIR, "airtone.db");
const DB_BACKUP_PATH = path.join(DATA_DIR, "airtone.db.bak");
fs.mkdirSync(DATA_DIR, { recursive: true });

// 启动时备份/恢复：当前库有效则备份；当前库为空但存在历史备份则从备份恢复，避免异常导致全量丢失
function backupOrRecoverDb(): void {
  try {
    const dbSize = fs.existsSync(DB_PATH) ? fs.statSync(DB_PATH).size : 0;
    const bakSize = fs.existsSync(DB_BACKUP_PATH) ? fs.statSync(DB_BACKUP_PATH).size : 0;
    if (dbSize > 0) {
      fs.copyFileSync(DB_PATH, DB_BACKUP_PATH);
    } else if (bakSize > 0) {
      fs.copyFileSync(DB_BACKUP_PATH, DB_PATH);
    }
  } catch { /* 备份/恢复失败不阻塞启动 */ }
}
backupOrRecoverDb();

// 原子写入：先写临时文件再 rename，避免进程中断时留下空/损坏的库文件
function atomicSaveDb(data: Uint8Array): void {
  const tmp = `${DB_PATH}.tmp`;
  try {
    fs.writeFileSync(tmp, Buffer.from(data));
    fs.renameSync(tmp, DB_PATH);
  } catch (e) {
    try { fs.unlinkSync(tmp); } catch {}
    throw e;
  }
}

export const DATA_SOURCE_OPTIONS: SqljsConnectionOptions = {
  type: "sqljs",
  location: DB_PATH,
  autoSave: true,
  autoSaveCallback: atomicSaveDb,
  synchronize: process.env.NODE_ENV === "development",
  migrationsRun: true,
  logging: process.env.NODE_ENV === "development" ? ["error", "warn"] : ["error"],
  entities: [TaskEntity, TemplateEntity, IrAssetEntity, SettingKVEntity, DistributionAccountEntity, DistributionReleaseLinkEntity],
  migrations: [Initial1700000000001, UpdateIrAssets1700000000002, AddDistribution1700000000003],
  subscribers: [],
};

export const AppDataSource = new DataSource(DATA_SOURCE_OPTIONS);

export default AppDataSource;
