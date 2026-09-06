import "reflect-metadata";
import { MigrationInterface, QueryRunner } from "typeorm";
import * as path from "path";
import * as fs from "fs";
import * as os from "os";

const AIRTONE_WORKSPACE_ROOT = (() => {
  const env = process.env.AIRTONE_WORKSPACE_ROOT?.trim();
  return env ? path.resolve(env) : process.cwd();
})();

const AIRTONE_DATA_DIR =
  process.env.AIRTONE_DATA_DIR
    ?.replace(/\{HOME\}/g, os.homedir())
    .replace(/\{WORKSPACE\}/g, AIRTONE_WORKSPACE_ROOT) ??
  path.join(AIRTONE_WORKSPACE_ROOT, "workspace", "data");

// CC0 源文件目录（编译后位于 apps/api/assets/ir，由 __dirname 反推项目内 assets 目录）
const CC0_SRC_DIR = path.resolve(__dirname, "../../../assets/ir");

const IR_ASSETS = [
  { name: "Cambridge 1x12 开放式箱体", desc: "CC0 · Cambridge 1x12 open-back cabinet", accent: "amber",   kind: "cab", file: "cab_1x12_open.wav",     sr: 44100, dur: 0.017 },
  { name: "Allston 2x12 封闭式箱体",  desc: "CC0 · Allston 2x12 closed cabinet",     accent: "cobalt",  kind: "cab", file: "cab_2x12_closed.wav",   sr: 44100, dur: 0.020 },
  { name: "Northbridge 4x12 直线式箱体", desc: "CC0 · Northbridge 4x12 straight cabinet", accent: "emerald", kind: "cab", file: "cab_4x12_straight.wav", sr: 44100, dur: 0.019 },
  { name: "Worcester 4x12 斜面堆叠箱体", desc: "CC0 · Worcester 4x12 slant stack cabinet", accent: "rose",    kind: "cab", file: "cab_4x12_slant.wav",    sr: 44100, dur: 0.018 },
] as const;

export class UpdateIrAssets1700000000002 implements MigrationInterface {
  name = "UpdateIrAssets1700000000002";

  public async up(queryRunner: QueryRunner): Promise<void> {
    const irDir = path.join(AIRTONE_DATA_DIR, "ir_assets", "builtin");
    fs.mkdirSync(irDir, { recursive: true });

    // 删除旧的 4 条正弦波合成 IR 记录，并重置自增 id（保证新 IR 仍为 1~4）
    await queryRunner.query(`DELETE FROM "ir_assets" WHERE "builtin" = 1`);
    await queryRunner.query(`DELETE FROM "sqlite_sequence" WHERE "name" = 'ir_assets'`);

    // 清理旧的正弦波文件
    for (let i = 1; i <= 4; i++) {
      const old = path.join(irDir, `builtin_${String(i).padStart(3, "0")}.wav`);
      if (fs.existsSync(old)) fs.unlinkSync(old);
    }

    // 复制 CC0 真实箱体 IR 到运行时目录，并重新 seed
    for (const ir of IR_ASSETS) {
      const src = path.join(CC0_SRC_DIR, ir.file);
      const dst = path.join(irDir, ir.file);
      if (fs.existsSync(src)) fs.copyFileSync(src, dst);
      await queryRunner.query(
        `INSERT INTO "ir_assets" ("name","description","accent","kind","file_path_abs","sample_rate_hz","duration_sec","channel_count","builtin") VALUES (?,?,?,?,?,?,?,?,1)`,
        [ir.name, ir.desc, ir.accent, ir.kind, dst, ir.sr, ir.dur, 2],
      );
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DELETE FROM "ir_assets" WHERE "builtin" = 1`);
    await queryRunner.query(`DELETE FROM "sqlite_sequence" WHERE "name" = 'ir_assets'`);
  }
}
