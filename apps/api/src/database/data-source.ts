import "reflect-metadata";
import * as dotenv from "dotenv";
import { DataSource, DataSourceOptions } from "typeorm";
import * as path from "path";
import * as os from "os";
import { TaskEntity, TemplateEntity, IrAssetEntity, SettingKVEntity } from "./entities/all-entities";
import { Initial1700000000001 } from "./migrations/1700000000001-Initial";
import { UpdateIrAssets1700000000002 } from "./migrations/1700000000002-UpdateIrAssets";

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
require("fs").mkdirSync(DATA_DIR, { recursive: true });

export const DATA_SOURCE_OPTIONS: DataSourceOptions = {
  type: "sqljs",
  location: DB_PATH,
  autoSave: true,
  synchronize: process.env.NODE_ENV === "development",
  migrationsRun: true,
  logging: process.env.NODE_ENV === "development" ? ["error", "warn"] : ["error"],
  entities: [TaskEntity, TemplateEntity, IrAssetEntity, SettingKVEntity],
  migrations: [Initial1700000000001, UpdateIrAssets1700000000002],
  subscribers: [],
};

export const AppDataSource = new DataSource(DATA_SOURCE_OPTIONS);

export default AppDataSource;
