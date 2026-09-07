import { Injectable, Logger, OnModuleInit } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { IsNull, Repository } from "typeorm";
import * as fs from "fs";
import * as path from "path";
import { FACTORY_SETTINGS, FACTORY_SETTINGS_SCHEMA, SETTINGS_PATCH_DTO_SCHEMA, SETTINGS_READONLY_KEYS, type FactorySettings, type SettingsPatchDTO } from "@airtone/shared";
import { SettingKVEntity } from "../../database/entities/all-entities";

function findBin(name: string): string {
  const envKey = name.toUpperCase().replace(/-/g, "_") + "_PATH";
  const envOverride = process.env[envKey];
  if (envOverride && fs.existsSync(envOverride)) return envOverride;

  const isWin = process.platform === "win32";
  const exts = isWin ? ["", ".exe", ".cmd", ".bat"] : [""];

  const dirs = [...new Set([
    ...(process.env.PATH?.split(path.delimiter) ?? []),
    "/usr/local/bin",
    "/opt/homebrew/bin",
    "/usr/bin",
    "/bin",
    "/opt/bin",
    path.join(require("os").homedir(), ".local/bin"),
  ])];
  for (const d of dirs) {
    for (const ext of exts) {
      const p = path.join(d, name + ext);
      try {
        if (fs.existsSync(p) && fs.statSync(p).isFile()) return p;
      } catch {}
    }
  }
  return "";
}

type ReadonlyOverrides = Pick<FactorySettings, (typeof SETTINGS_READONLY_KEYS)[number]>;

@Injectable()
export class SettingsService implements OnModuleInit {
  private readonly logger = new Logger(SettingsService.name);

  constructor(
    @InjectRepository(SettingKVEntity) private readonly kvRepo: Repository<SettingKVEntity>,
  ) {}

  async onModuleInit(): Promise<void> {
    await this.ensureDefaultRows();
  }

  // 工作区根目录：优先环境变量 AIRTONE_WORKSPACE_ROOT，否则取当前进程工作目录（项目根）。
  private workspaceRoot(): string {
    const env = process.env.AIRTONE_WORKSPACE_ROOT?.trim();
    if (env) return path.resolve(env);
    return process.cwd();
  }

  private expandPath(p: string): string {
    return p
      .replace(/\{HOME\}/g, require("os").homedir())
      .replace(/\{WORKSPACE\}/g, this.workspaceRoot())
      .replace(/\{AIRTONE_HOME\}/g, path.join(this.workspaceRoot(), "workspace", "data"))
      .replace(/\{USER\}/g, process.env.USER ?? "user")
      .replace(/\{PROJECT\}/g, "default");
  }

  private readonlyKeys(): ReadonlyOverrides {
    const pkg = { version: process.env.npm_package_version ?? "0.1.0" } as { version?: string };
    const ffmpegPath = findBin("ffmpeg");
    const ffprobePath = findBin("ffprobe");
    const dbPath = process.env.AIRTONE_DATA_DIR
      ? (this.expandPath(process.env.AIRTONE_DATA_DIR) + "/airtone.db")
      : this.expandPath(FACTORY_SETTINGS.db_path);
    return {
      workspace_root: this.workspaceRoot(),
      db_path: dbPath,
      app_version: pkg.version ?? "0.1.0",
      ffmpeg_path: ffmpegPath,
      ffprobe_path: ffprobePath,
      build_timestamp: String(Math.floor(Date.now() / 1000)),
    };
  }

  private async ensureDefaultRows() {
    for (const [k, v] of Object.entries(FACTORY_SETTINGS)) {
      const exist = await this.kvRepo.findOne({ where: { setting_key: k as any, user_id: IsNull() } });
      if (!exist) {
        await this.kvRepo.save(this.kvRepo.create({
          setting_key: k as any,
          user_id: null,
          value_json: JSON.stringify(v),
          readonly_flag: SETTINGS_READONLY_KEYS.includes(k as any),
        }));
      }
    }
  }

  async getEffective(): Promise<FactorySettings> {
    const rows = await this.kvRepo.find({ where: { user_id: IsNull() } });
    const obj: Record<string, unknown> = { ...FACTORY_SETTINGS };
    for (const r of rows) {
      try { obj[r.setting_key] = JSON.parse(r.value_json); } catch {}
    }
    const overrides = this.readonlyKeys();
    const merged = { ...obj, ...overrides } as FactorySettings;
    const expand = (p: string) => this.expandPath(p);
    if (process.env.AIRTONE_DATA_DIR) merged.data_dir = expand(process.env.AIRTONE_DATA_DIR);
    if (process.env.AIRTONE_UPLOAD_DIR) merged.upload_dir = expand(process.env.AIRTONE_UPLOAD_DIR);
    if (process.env.AIRTONE_PROJECT_ROOT) merged.project_root = expand(process.env.AIRTONE_PROJECT_ROOT);
    if (process.env.AIRTONE_EXPORT_DIR) merged.default_export_dir = expand(process.env.AIRTONE_EXPORT_DIR);
    if (process.env.AIRTONE_BACKUP_DIR) merged.backup_dir = expand(process.env.AIRTONE_BACKUP_DIR);
    merged.workspace_root = this.workspaceRoot();
    merged.data_dir = expand(merged.data_dir);
    merged.upload_dir = expand(merged.upload_dir);
    merged.project_root = expand(merged.project_root);
    merged.default_export_dir = expand(merged.default_export_dir);
    merged.backup_dir = expand(merged.backup_dir);
    merged.db_path = expand(merged.db_path);
    return FACTORY_SETTINGS_SCHEMA.parse(merged);
  }

  async patch(patchRaw: SettingsPatchDTO): Promise<FactorySettings> {
    const patch = SETTINGS_PATCH_DTO_SCHEMA.parse(patchRaw);
    for (const [k, v] of Object.entries(patch)) {
      if (SETTINGS_READONLY_KEYS.includes(k as any)) continue;
      const row = await this.kvRepo.findOne({ where: { setting_key: k as any, user_id: IsNull() } });
      if (row) {
        row.value_json = JSON.stringify(v);
        await this.kvRepo.save(row);
      } else {
        await this.kvRepo.save(this.kvRepo.create({
          setting_key: k as any,
          user_id: null,
          value_json: JSON.stringify(v),
          readonly_flag: false,
        }));
      }
    }
    return this.getEffective();
  }

  async resetAll(): Promise<FactorySettings> {
    await this.kvRepo.delete({ user_id: IsNull() });
    await this.ensureDefaultRows();
    return this.getEffective();
  }
}
