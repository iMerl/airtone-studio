import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import { FastifyAdapter, NestFastifyApplication } from "@nestjs/platform-fastify";
import { Logger } from "@nestjs/common";
import * as dotenv from "dotenv";
import * as path from "path";
import fastifyCors from "@fastify/cors";
import fastifyMultipart from "@fastify/multipart";
import fastifyStatic from "@fastify/static";
import { AppModule } from "./app.module";
import * as fs from "fs";
import * as os from "os";

dotenv.config({ path: path.resolve(process.cwd(), ".env") });
dotenv.config({ path: path.resolve(process.cwd(), ".env.local") });

const logger = new Logger("Bootstrap");

function workspaceRoot(): string {
  const env = process.env.AIRTONE_WORKSPACE_ROOT?.trim();
  if (env) return path.resolve(env);
  return process.cwd();
}

export function expandPath(p: string): string {
  return p
    .replace(/\{HOME\}/g, os.homedir())
    .replace(/\{WORKSPACE\}/g, workspaceRoot())
    .replace(/\{AIRTONE_HOME\}/g, process.env.AIRTONE_DATA_DIR ?? path.join(workspaceRoot(), "workspace", "data"))
    .replace(/\{USER\}/g, process.env.USER ?? "user")
    .replace(/\{PROJECT\}/g, "default");
}

function ensureDataDirs() {
  const dirs = [
    process.env.AIRTONE_DATA_DIR ?? "{WORKSPACE}/workspace/data",
    process.env.AIRTONE_UPLOAD_DIR ?? "{WORKSPACE}/workspace/uploads",
    process.env.AIRTONE_PROJECT_ROOT ?? "{WORKSPACE}/workspace/projects",
    process.env.AIRTONE_EXPORT_DIR ?? "{WORKSPACE}/workspace/exports",
    process.env.AIRTONE_BACKUP_DIR ?? "{WORKSPACE}/workspace/backups",
  ].map(expandPath);
  for (const d of dirs) if (!fs.existsSync(d)) fs.mkdirSync(d, { recursive: true });
}

async function bootstrapSqljs() {
  try {
    const initSqlJs = require("sql.js") as any;
    const locateFile = (f: string) => {
      try {
        const fs: typeof import("fs") = require("fs");
        if (fs.existsSync && path.isAbsolute(__dirname)) {
          const candidate = path.join(__dirname, f);
          if (fs.existsSync(candidate)) return candidate;
          const candidate2 = path.join(__dirname, "..", f);
          if (fs.existsSync(candidate2)) return candidate2;
        }
      } catch {}
      try {
        return require.resolve(`sql.js/dist/${f}`);
      } catch {
        return f;
      }
    };
    const SQL = await initSqlJs({ locateFile });
    (globalThis as any).SQL = SQL;
  } catch (e) {
    const msg = "[FATAL] sql.js init failed: " + (e instanceof Error ? e.stack : String(e));
    // eslint-disable-next-line no-console
    console.error(msg);
    try { fs.appendFileSync(path.join(os.tmpdir(), "airtone-bootstrap-fail.log"), msg + "\n"); } catch (_) {}
    process.exit(1);
  }
}

async function bootstrap() {
  await bootstrapSqljs();
  ensureDataDirs();
  const app = await NestFactory.create<NestFastifyApplication>(AppModule, new FastifyAdapter({ logger: false }), { bufferLogs: false, abortOnError: false });

  const port = Number(process.env.PORT ?? 4000);
  const host = process.env.HOST ?? "0.0.0.0";
  const cors = (process.env.CORS_ORIGIN ?? "http://127.0.0.1:4001,http://localhost:4001,http://127.0.0.1:4000,http://localhost:4000").split(",").map(s => s.trim()).filter(Boolean);

  await app.register(fastifyCors as any, {
    origin: cors,
    credentials: true,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization", "X-API-KEY", "Accept", "Range"],
    maxAge: 86400,
  });
  await app.register(fastifyMultipart as any, { limits: { fileSize: 2 * 1024 * 1024 * 1024 } });
  await app.register(fastifyStatic as any, {
    root: expandPath(process.env.AIRTONE_EXPORT_DIR ?? "{WORKSPACE}/workspace/exports"),
    prefix: "/static/",
    decorateReply: false,
  });
  // 歌词转录输入音频：uploads 目录映射为 /uploads/，供前端 <audio> 直接播放（Range/seek 由 @fastify/static 支持）
  await app.register(fastifyStatic as any, {
    root: expandPath(process.env.AIRTONE_UPLOAD_DIR ?? "{WORKSPACE}/workspace/uploads"),
    prefix: "/uploads/",
    decorateReply: false,
  });

  app.setGlobalPrefix("api");
  app.enableShutdownHooks();

  await app.listen(port, host);
  logger.log(`AirTone Studio API listening on http://${host}:${port} · data dir = ${expandPath(process.env.AIRTONE_DATA_DIR ?? "{WORKSPACE}/workspace/data")}`);
  if (!process.env.AIRTONE_API_KEY) {
    logger.warn("AIRTONE_API_KEY 未设置 → HTTP/WS 接口全局免鉴权（单机模式）");
  }
}

if (process.env.AIRTONE_COMPUTE_WORKER === "1") {
  // 桌面 runtime（ncc 单文件打包）下 fork 出来的计算子进程：
  // 只挂计算循环，不初始化 Nest / 数据库 / HTTP，保证 API 事件循环不被重计算阻塞。
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  require("./workers/compute-loop").runComputeLoop();
} else {
  bootstrap().catch(e => {
    const msg = "[FATAL] Bootstrap failed: " + (e instanceof Error ? e.stack : String(e));
    // eslint-disable-next-line no-console
    console.error(msg);
    try { fs.appendFileSync(path.join(os.tmpdir(), "airtone-bootstrap-fail.log"), msg + "\n"); } catch (_) {}
    process.exit(1);
  });
}
