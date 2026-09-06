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

export class Initial1700000000001 implements MigrationInterface {
  name = "Initial1700000000001";

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "tasks" (
        "id" varchar PRIMARY KEY NOT NULL,
        "module" varchar(32) NOT NULL,
        "title" varchar(255) NOT NULL,
        "status" varchar(32) NOT NULL DEFAULT ('pending'),
        "progress" float NOT NULL DEFAULT (0),
        "current_step" varchar(128),
        "input_object_key" text,
        "output_dir_abs" text,
        "outputs" text,
        "reports" text,
        "payload_json" text,
        "duration_sec" integer,
        "duration_fmt" varchar(32),
        "error_code" varchar(64),
        "error_message" text,
        "created_at" datetime NOT NULL DEFAULT (datetime('now')),
        "started_at" datetime,
        "finished_at" datetime,
        "updated_at" datetime NOT NULL DEFAULT (datetime('now')),
        "template_id_fk" integer,
        "queue_mode" varchar(32)
      )`
    );
    await queryRunner.query(`CREATE INDEX "IDX_TASKS_STATUS" ON "tasks" ("status")`);
    await queryRunner.query(`CREATE INDEX "IDX_TASKS_CREATED" ON "tasks" ("created_at")`);

    await queryRunner.query(
      `CREATE TABLE "templates" (
        "id" integer PRIMARY KEY AUTOINCREMENT NOT NULL,
        "kind" varchar(32) NOT NULL,
        "name" varchar(64) NOT NULL,
        "description" varchar(255),
        "accent" varchar(16),
        "payload_json" text NOT NULL,
        "builtin" boolean NOT NULL DEFAULT (0),
        "created_at" datetime NOT NULL DEFAULT (datetime('now')),
        "user_id" varchar(32)
      )`
    );
    await queryRunner.query(`CREATE INDEX "IDX_TEMPLATES_KIND" ON "templates" ("kind")`);

    await queryRunner.query(
      `CREATE TABLE "ir_assets" (
        "id" integer PRIMARY KEY AUTOINCREMENT NOT NULL,
        "name" varchar(64) NOT NULL,
        "description" varchar(255),
        "accent" varchar(16) NOT NULL DEFAULT ('amber'),
        "kind" varchar(8) NOT NULL,
        "file_path_abs" text NOT NULL,
        "sample_rate_hz" integer NOT NULL DEFAULT (44100),
        "duration_sec" float NOT NULL DEFAULT (1.0),
        "channel_count" integer NOT NULL DEFAULT (2),
        "builtin" boolean NOT NULL DEFAULT (1),
        "preview_url" varchar(255),
        "created_at" datetime NOT NULL DEFAULT (datetime('now'))
      )`
    );
    await queryRunner.query(`CREATE INDEX "IDX_IR_KIND" ON "ir_assets" ("kind")`);

    await queryRunner.query(
      `CREATE TABLE "setting_kv" (
        "setting_key" varchar(64) PRIMARY KEY NOT NULL,
        "user_id" varchar(32),
        "value_json" text NOT NULL,
        "readonly_flag" boolean NOT NULL DEFAULT (0),
        "created_at" datetime NOT NULL DEFAULT (datetime('now')),
        "updated_at" datetime NOT NULL DEFAULT (datetime('now'))
      )`
    );
    await queryRunner.query(`CREATE INDEX "IDX_SETTING_USER" ON "setting_kv" ("user_id")`);

    // ===== 4 条内置 IR Seed =====
    const irDir = path.join(AIRTONE_DATA_DIR, "ir_assets", "builtin");
    fs.mkdirSync(irDir, { recursive: true });

    function makeMinimalWavMs(durationSec: number, sampleRate: number, freq: number, amp: number): Buffer {
      const samples = Math.floor(sampleRate * durationSec);
      const buf = Buffer.alloc(44 + samples * 2 * 2);
      let o = 0;
      const w16 = (v: number) => { buf[o++] = v & 0xff; buf[o++] = (v >> 8) & 0xff; };
      const w32 = (v: number) => { buf.writeUInt32LE(v, o); o += 4; };
      const ws = (s: string) => { for (const c of s) buf[o++] = c.charCodeAt(0); };
      ws("RIFF"); w32(36 + samples * 4); ws("WAVE"); ws("fmt ");
      w32(16); w16(1); w16(2); w32(sampleRate); w32(sampleRate * 4); w16(4); w16(16);
      ws("data"); w32(samples * 4);
      for (let i = 0; i < samples; i++) {
        const env = i < samples * 0.02 ? i / (samples * 0.02) : Math.exp(-(i - samples * 0.02) / (samples * 0.25));
        const s = Math.min(1, Math.max(-1, Math.sin((2 * Math.PI * freq * i) / sampleRate) * amp * env));
        w16(Math.round(s * 32767)); w16(Math.round(s * 32767));
      }
      return buf;
    }

    const presets: Array<{ name: string; desc: string; accent: "amber" | "cobalt" | "emerald" | "rose"; kind: "reverb" | "cab" | "tape" | "studio"; dur: number; sr: number; freq: number; amp: number }> = [
      { name: "磁带 Studio TAPE 456",    desc: "2 寸模拟磁带 15 IPS · 温暖底噪", accent: "amber",   kind: "tape",   dur: 1.5, sr: 44100, freq: 240, amp: 0.7 },
      { name: "Neve 工作室大空间 IR",    desc: "伦敦 Abbey Road 风格大厅",     accent: "cobalt",  kind: "studio", dur: 2.2, sr: 48000, freq: 800, amp: 0.55 },
      { name: "SM57 近距离拾音仿真",     desc: "军鼓/吉他放大器点音源模拟",    accent: "emerald", kind: "cab",    dur: 0.5, sr: 44100, freq: 1800, amp: 0.6 },
      { name: "Marshall JCM800 4x12 箱体", desc: "英式失真箱体脉冲响应",       accent: "rose",    kind: "cab",    dur: 0.8, sr: 48000, freq: 440, amp: 0.5 },
    ];

    for (let i = 0; i < presets.length; i++) {
      const p = presets[i]!;
      const file = path.join(irDir, `builtin_${String(i + 1).padStart(3, "0")}.wav`);
      if (!fs.existsSync(file)) fs.writeFileSync(file, makeMinimalWavMs(p.dur, p.sr, p.freq, p.amp));
      await queryRunner.query(
        `INSERT INTO "ir_assets" ("name","description","accent","kind","file_path_abs","sample_rate_hz","duration_sec","channel_count","builtin") VALUES (?,?,?,?,?,?,?,?,1)`,
        [p.name, p.desc, p.accent, p.kind, file, p.sr, p.dur, 2]
      );
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX "IDX_SETTING_USER"`);
    await queryRunner.query(`DROP TABLE "setting_kv"`);
    await queryRunner.query(`DROP INDEX "IDX_IR_KIND"`);
    await queryRunner.query(`DROP TABLE "ir_assets"`);
    await queryRunner.query(`DROP INDEX "IDX_TEMPLATES_KIND"`);
    await queryRunner.query(`DROP TABLE "templates"`);
    await queryRunner.query(`DROP INDEX "IDX_TASKS_CREATED"`);
    await queryRunner.query(`DROP INDEX "IDX_TASKS_STATUS"`);
    await queryRunner.query(`DROP TABLE "tasks"`);
  }
}
