/* _probe_workers.cjs — live probe into running API, inspect what objects are in the Nest app container using reflection.
   But we can't access container directly, so instead: boot a new full Nest app in-process, then immediately
   - check _worker.running for both Mastering/AeroTone
   - add a job to mastering queue with real TASK-EXISTS task id, see if it progresses
*/
process.chdir("/Users/jamesxia/workplace/airtone-studio/apps/api");
process.env.PATH = "/usr/local/bin:/opt/homebrew/bin:" + process.env.HOME + "/.local/share/pnpm:" + process.env.PATH;
process.env.PNPM_HOME = "/tmp/pnpm-home";
process.env.XDG_CONFIG_HOME = "/tmp/pnpm-config";
process.env.XDG_DATA_HOME = "/tmp/pnpm-data";
process.env.TURBO_DIR = "/tmp/turbo-cache";
process.env.AIRTONE_DATA_DIR = "/tmp/airtone-studio/data";
process.env.AIRTONE_EXPORT_DIR = "/tmp/airtone-studio/exports";
process.env.AIRTONE_UPLOAD_DIR = "/tmp/airtone-studio/uploads";
process.env.AIRTONE_PROJECT_ROOT = "/tmp/airtone-studio/projects";
process.env.AIRTONE_BACKUP_DIR = "/tmp/airtone-studio/backups";
process.env.BULLMQ_MODE = "memory";
process.env.PORT = "4088";

const { NestFactory } = require("@nestjs/core");
const { FastifyAdapter } = require("@nestjs/platform-fastify");
const BullMQ = require("bullmq");
const { AppModule } = require("./dist/app.module.js");
const { MasteringProcessor } = require("./dist/modules/mastering/processors/mastering.processor.js");
const { AeroToneProcessor } = require("./dist/modules/aerotone/processors/aerotone.processor.js");

(async () => {
  console.log("[probe] booting probe app...");
  const app = await NestFactory.create(AppModule, new FastifyAdapter({ logger: false }), { logger: ["error","warn","log"], abortOnError: false });
  await app.init();
  const mp = app.get(MasteringProcessor);
  const ap = app.get(AeroToneProcessor);
  console.log("[probe] MP worker: name=", mp._worker?.name, " running?", mp._worker?.isRunning(), "id=", mp._worker?.id);
  console.log("[probe] AP worker: name=", ap._worker?.name, " running?", ap._worker?.isRunning(), "id=", ap._worker?.id);
  // Try injecting mastering queue via BullModule token
  const { getQueueToken } = require("@nestjs/bullmq");
  const qTok = getQueueToken("mastering");
  console.log("[probe] masterTok=", qTok);
  let q;
  try {
    q = app.get(qTok, { strict: false });
  } catch (e) {
    console.log("[probe] direct get fail", e.message);
    q = new BullMQ.Queue("mastering", { connection: mp._worker.opts.connection, sharedConnection: true });
  }
  console.log("[probe] queue", q?.name, "client?", !!q?.client);
  // Create a task in DB (T-fake does not exist causes fail fast). Instead: copy approach from selftest BUT add the task first, so it exists.
  const { TaskEntity } = require("./dist/database/entities/all-entities.js");
  const { InjectRepository } = require("@nestjs/typeorm");
  const mod = require("@nestjs/core");
  const dsTok = mod.ModuleRef;
  const tRep = app.get("TaskEntityRepository", { strict: false }) ||
               app.get(require("@nestjs/typeorm").getRepositoryToken(TaskEntity), { strict: false });
  console.log("[probe] taskRep?", !!tRep);
  if (tRep) {
    const tmpInp = "/tmp/airtone-studio/data/temp/probe_inp.wav";
    require("fs").copyFileSync("/tmp/airtone-studio/data/ir_assets/builtin/builtin_001.wav", tmpInp);
    const task = await tRep.save(tRep.create({
      module: "smart_mastering", title: "[probe]", status: "queued", progress: 0, current_step: "queued",
      input_object_key: tmpInp, output_dir_abs: "/tmp/airtone-studio/exports/probe-" + Date.now(),
      payload_json: { preset_builtin: "POP_ROCK" }, queue_mode: "memory",
    }));
    console.log("[probe] saved TASK id=", task.id, "will Queue.add now");
    const added = await q.add("probe", {
      taskId: task.id, module: "smart_mastering", input_object_key: tmpInp,
      output_dir_abs: task.output_dir_abs, payload: { preset_builtin: "POP_ROCK" },
      output_formats: ["wav_16_44k"],
    });
    console.log("[probe] add id=", added.id, "waiting progress...");
    const deadline = Date.now()+45000;
    while (Date.now()<deadline) {
      await new Promise(r=>setTimeout(r, 800));
      const row = await tRep.findOne({ where: { id: task.id } });
      console.log("[probe] task status=", row.status, "progress=", row.progress, "step=", row.current_step, "err=", row.error_code, row.error_message?.slice(0,120), "start=", row.started_at && String(row.started_at).slice(11,19), "fin=", row.finished_at && String(row.finished_at).slice(11,19));
      if (row.status === "completed" || row.status === "failed") break;
    }
  }
  await app.close();
  console.log("[probe] done");
  process.exit(0);
})().catch(e=>{ console.error("[probe FATAL]", e.message, e.stack?.slice(0,600)); process.exit(1); });
