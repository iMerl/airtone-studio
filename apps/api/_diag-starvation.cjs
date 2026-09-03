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
process.env.PORT = "4090";

const { NestFactory } = require("@nestjs/core");
const { FastifyAdapter } = require("@nestjs/platform-fastify");
const { AppModule } = require("./dist/app.module.js");
const { MasteringProcessor } = require("./dist/modules/mastering/processors/mastering.processor.js");
const { AeroToneProcessor } = require("./dist/modules/aerotone/processors/aerotone.processor.js");

let startTs = Date.now();
process.on("unhandledRejection", (r, p) => {
  console.log("[global] unhandledRejection t=" + (Date.now()-startTs) + "ms reason=", r && (r.message || String(r)).slice(0,200));
});
process.on("uncaughtException", (e) => {
  console.log("[global] uncaughtException t=" + (Date.now()-startTs) + "ms err=", e && e.message, e && e.stack && e.stack.slice(0,400));
});

async function main() {
  console.log("[boot] starting nest... t=0");
  const guard = setTimeout(() => {
    console.log("\n[starvation-GUARD] 2000ms FORCE EXIT FIRED t=" + (Date.now()-startTs) + "ms. If this does not fire, macrotask queue STARVED.");
    process.exit(99);
  }, 2000);

  const app = await NestFactory.create(AppModule, new FastifyAdapter({ logger: false }), { logger: ["error","warn","log"], abortOnError: false });
  await app.init();
  const mp = app.get(MasteringProcessor);
  const ap = app.get(AeroToneProcessor);
  console.log("[boot] nest up. t=" + (Date.now()-startTs) + "ms. MP running?", mp._worker?.isRunning(), "AP running?", ap._worker?.isRunning());

  // Attach every Worker event known
  function attach(name, w) {
    if (!w) return;
    ["completed","failed","active","stalled","progress","waiting","paused","resumed","ready","closing","closed","drained","removed","error","ioredis:error","disconnected","connected"].forEach(ev => {
      w.on(ev, function() {
        const args = Array.prototype.slice.call(arguments);
        const preview = args.map(a => {
          if (a == null) return String(a);
          if (a instanceof Error) return "[Err " + a.message + "]";
          const t = typeof a;
          if (t === "object") return "{" + Object.keys(a).slice(0,5).join(",") + "}";
          return String(a).slice(0,40);
        }).join(" , ");
        console.log("[Worker:" + name + "] event=" + ev + " t=" + (Date.now()-startTs) + "ms args=(" + preview + ")");
      });
    });
  }
  attach("mastering", mp._worker);
  attach("aerotone", ap._worker);

  // Also tick
  let tickCount = 0;
  function tick() {
    tickCount++;
    if (tickCount <= 10) console.log("[tick] #" + tickCount + " t=" + (Date.now()-startTs) + "ms — this proves macrotask queue ALIVE");
    if (tickCount < 50) setTimeout(tick, 150);
  }
  setTimeout(tick, 200);

  // Add a job immediately
  const qTok = require("@nestjs/bullmq").getQueueToken("mastering");
  const q = app.get(qTok, { strict: false });
  // Skip DB — pure BullMQ with fake taskId, Processor will fail early but Worker SHOULD at least dequeue
  const j = await q.add("probe-empty-fail", {
    taskId: "probe-no-db-" + Date.now(), module: "smart_mastering",
    input_object_key: "/tmp/airtone-studio/data/ir_assets/builtin/builtin_001.wav",
    output_dir_abs: "/tmp/airtone-studio/exports/probe-empty",
    payload: { preset_builtin: "POP_ROCK" }, output_formats: ["wav_16_44k"],
  });
  console.log("[add] job.id=", j.id, "t=" + (Date.now()-startTs) + "ms. waiting now...");

  // Intentionally do NOT keep app alive strongly; wait up to guard
}
main().catch(e => { console.error("[boot FATAL]", e.message, e.stack && e.stack.slice(0,500)); process.exit(2); });
