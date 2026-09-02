import "reflect-metadata";
import * as dotenv from "dotenv";
import { DataSource, DataSourceOptions } from "typeorm";
import * as path from "path";
import * as os from "os";

dotenv.config({ path: path.resolve(__dirname, "../../../.env") });
dotenv.config({ path: path.resolve(__dirname, "../../.env") });
dotenv.config({ path: path.resolve(__dirname, "../.env") });

export function expand(p: string): string {
  return p
    .replace(/\{HOME\}/g, os.homedir())
    .replace(/\{AIRTONE_HOME\}/g, process.env.AIRTONE_DATA_DIR ?? path.join(os.homedir(), ".airtone-studio", "data"))
    .replace(/\{USER\}/g, process.env.USER ?? "user")
    .replace(/\{PROJECT\}/g, "default");
}

const DATA_DIR = expand(process.env.AIRTONE_DATA_DIR ?? path.join(os.homedir(), ".airtone-studio", "data"));
const DB_PATH = path.join(DATA_DIR, "airtone.db");
require("fs").mkdirSync(DATA_DIR, { recursive: true });

const isRuntime = !/\.ts$/.test(__filename);
export const DATA_SOURCE_OPTIONS: DataSourceOptions = {
  type: "better-sqlite3",
  database: DB_PATH,
  synchronize: process.env.NODE_ENV === "development",
  migrationsRun: true,
  logging: process.env.NODE_ENV === "development" ? ["error", "warn"] : ["error"],
  entities: [path.resolve(__dirname, "entities", "**", isRuntime ? "*.entity.js" : "*.entity.{ts,js}")],
  migrations: [path.resolve(__dirname, "migrations", "**", isRuntime ? "*.js" : "*.{ts,js}")],
  subscribers: [],
  extra: {
    timeout: 15000,
  },
};

export const AppDataSource = new DataSource(DATA_SOURCE_OPTIONS);

export default AppDataSource;
