/* #14 Bisection: directly call MasteringProcessor.process(job) w/o BullMQ Worker */
process.chdir("/Users/jamesxia/workplace/airtone-studio");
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
process.env.PORT = "4023";

process.chdir("/Users/jamesxia/workplace/airtone-studio/apps/api");

const { NestFactory } = require("@nestjs/core");
const { FastifyAdapter } = require("@nestjs/platform-fastify");
const { AppModule } = require("./dist/app.module.js");
const { SMART_MASTERING_PAYLOAD_SCHEMA } = require("@airtone/shared");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { execFileSync } = require("child_process");

let startTs = Date.now();
function log() {
  const args = Array.prototype.slice.call(arguments);
  console.log("[t+" + (Date.now() - startTs + "ms").padStart(6, " ") + "]", ...args);
}
function killAfter(sec) {
  setTimeout(() => {
    log("!!! KILL GUARD " + sec + "s fired, dumping...");
    try { process.abort(); } catch (_) { process.exit(66); }
  }, sec * 1000).unref();
}
killAfter(180);

(async () => {
  log("[init] boot Nest (fastify)...");
  const app = await NestFactory.create(AppModule, new FastifyAdapter({ logger: false }), { logger: ["error", "warn", "log"], abortOnError: false });
  await app.init();
  log("[init] nest init DONE.");

  const mp = app.get(require("./dist/modules/mastering/processors/mastering.processor.js").MasteringProcessor);
  const diagSvc = app.get(require("./dist/modules/diagnostics/diagnostics.service.js").DiagnosticsService);
  const tasksRepo = app.get(require("@nestjs/typeorm").getRepositoryToken(require("./dist/database/entities/all-entities.js").TaskEntity));
  const settings = app.get(require("./dist/modules/settings/settings.service.js").SettingsService);
  const eff = await settings.getEffective();
  log("[init] settings ffmpeg=", eff.ffmpeg_path, "ffprobe=", eff.ffprobe_path);

  // monkey-patch MasteringProcessor for trace logs
  const origRunJob = mp.runJob;
  mp.runJob = async function (job, handler) {
    log("[1] runJob ENTER, taskId=", job.data.taskId);
    // simulate findOne + save processing inside runJob: can't easily intercept so wrap result
    const t1 = Date.now();
    const p = origRunJob.call(this, job, async (ctx) => {
      log("[2] runJob DB findOne+save processing took", Date.now()-t1, "ms");
      log("[3] handler ENTER. settings.getEffective DONE. ffmpeg=", ctx._ffmpeg, "ffprobe=", ctx._ffprobe);
      log("[4] tmpDir=", ctx._tmpDir, "exists=", fs.existsSync(ctx._tmpDir));
      log("[5] stepAnalyze BEFORE. (will execFileSync ffprobe on", ctx.input, ")");
      const saT0 = Date.now();
      // intercept stepAnalyze: monkey-patch prototype around call
      const origAnalyze = mp.stepAnalyze;
      mp.stepAnalyze = async function () {
        const r = await origAnalyze.apply(this, arguments);
        log("[6] stepAnalyze AFTER. took", Date.now()-saT0, "ms. ctx._probe exists?", !!ctx._probe, ctx._probe ? "dur_s="+ctx._probe.format?.duration : "");
        mp.stepAnalyze = origAnalyze;
        return r;
      };
      const origRunFfmpeg = mp.runFfmpeg;
      let runFfmpegCall = 0;
      mp.runFfmpeg = function (ctx2, idx, input, outPath, setup, errLabel, opts) {
        const callIdx = ++runFfmpegCall;
        log("[7] runFfmpeg ENTER #"+callIdx, "stepIdx=", idx, "out=", outPath);
        const p2 = origRunFfmpeg.apply(this, arguments);
        // attach on('start') probe by wrapping setup
        return p2;
      };
      const hT0 = Date.now();
      const res = await handler(ctx);
      log("[10] handler EXIT. total handler wall=", Date.now()-hT0, "ms");
      mp.runFfmpeg = origRunFfmpeg;
      return res;
    });
    log("[11] runJob EXIT OK");
    return p;
  };
  // Also wrap fluent-ffmpeg command to log on('start')
  const ffmpegMaker = require("fluent-ffmpeg");
  const origFF = ffmpegMaker;
  function wrapFfmpeg() {
    const cmd = origFF.apply(this, arguments);
    const origOn = cmd.on.bind(cmd);
    cmd.on = function (evt, cb) {
      if (evt === "start") {
        return origOn("start", function (cmdline) {
          log("[8] runFfmpeg on(start):", String(cmdline).slice(0, 240));
          return cb.apply(this, arguments);
        });
      }
      if (evt === "progress") {
        return origOn("progress", function (pr) {
          if ((Math.random() * 100) < 15) log("[9] runFfmpeg on(progress):", JSON.stringify(pr).slice(0, 200));
          return cb.apply(this, arguments);
        });
      }
      if (evt === "end") {
        return origOn("end", function (...args) {
          log("[9.5] runFfmpeg on(end)");
          return cb.apply(this, arguments);
        });
      }
      if (evt === "error") {
        return origOn("error", function (e) {
          log("[9.5] runFfmpeg on(error):", e?.message ?? String(e));
          return cb.apply(this, arguments);
        });
      }
      return origOn(evt, cb);
    };
    return cmd;
  }
  // fluent-ffmpeg exports factory, not object; patch via replace getter if any or direct wrap
  // Reassigning to the actual module export function itself...
  try {
    // Actually fluent-ffmpeg uses a factory; we can't easily re-export.
    // Instead wrap runFfmpeg's setup call to attach on('start') manually:
    // We'll do it by wrapping makeCmd
    const origMakeCmd = mp.makeCmd;
    mp.makeCmd = function (ctx, input) {
      const cmd = origMakeCmd.call(this, ctx, input);
      const origOn = cmd.on.bind(cmd);
      let startLogged = false, endLogged = false;
      cmd.on = function (evt, cb) {
        if (evt === "start" && !startLogged) {
          startLogged = true;
          return origOn("start", function (cmdline) {
            log("[8] runFfmpeg on(start):", String(cmdline).slice(0, 260));
            return cb.apply(this, arguments);
          });
        }
        if (evt === "progress") {
          return origOn("progress", function (pr) {
            const pct = pr?.percent ?? -1;
            if (pct >= 0 && (Math.floor(pct / 10))) { /* sample */ }
            return cb.apply(this, arguments);
          });
        }
        if (evt === "end" && !endLogged) {
          endLogged = true;
          return origOn("end", function (...args) {
            log("[9.5] runFfmpeg on(end)");
            return cb.apply(this, arguments);
          });
        }
        if (evt === "error") {
          return origOn("error", function (e) {
            log("[9.5] runFfmpeg on(error):", e?.message ?? String(e));
            return cb.apply(this, arguments);
          });
        }
        return origOn(evt, cb);
      };
      return cmd;
    };
  } catch (e) { log("[warn] makeCmd wrap failed:", e.message); }

  // Generate dry wav + DB task
  const tempDir = path.join(process.env.AIRTONE_DATA_DIR, "temp", "bareproc-" + crypto.randomUUID().slice(0, 8));
  fs.mkdirSync(tempDir, { recursive: true });
  const dry = path.join(tempDir, "dry.wav");
  await diagSvc.generateDeterministicWhiteNoiseWav(dry);
  log("[dry] wav=", dry, "size=", fs.statSync(dry).size);

  const masteringOutDir = path.join(process.env.AIRTONE_EXPORT_DIR, `selftest-bare-${Date.now()}-${crypto.randomUUID().slice(0, 6)}`);
  fs.mkdirSync(masteringOutDir, { recursive: true });
  const payload = SMART_MASTERING_PAYLOAD_SCHEMA.parse({});
  const task = await tasksRepo.save(tasksRepo.create({
    module: "smart_mastering",
    title: "[bare] Smart Mastering",
    status: "queued",
    progress: 0,
    current_step: "queued",
    input_object_key: dry,
    output_dir_abs: masteringOutDir,
    payload_json: payload,
    queue_mode: "memory",
  }));
  log("[db] task.id=", task.id);

  const jobData = {
    taskId: task.id,
    module: "smart_mastering",
    input_object_key: dry,
    output_dir_abs: masteringOutDir,
    payload: payload,
    output_formats: ["wav_16_44k"],
  };
  // Minimal Job duck: BullMQ Job constructor is complex, just provide {data, id, processedOn, name}
  const fakeJob = {
    id: "bare-" + task.id,
    name: "task-" + task.id,
    data: jobData,
    processedOn: Date.now(),
    // Provide typical Job methods used as no-ops
    updateProgress: () => Promise.resolve(),
    log: () => Promise.resolve(),
  };
  log("[0] process() ENTER, calling mp.process(fakeJob)...");
  try {
    await mp.process(fakeJob);
    log("[FINAL OK] process() returned. Elapsed total =", Date.now()-startTs, "ms");
    const final = await tasksRepo.findOne({ where: { id: task.id } });
    log("[FINAL DB] status=", final.status, "step=", final.current_step, "err=", final.error_message || "-");
    process.exit(0);
  } catch (e) {
    log("[FINAL FAIL] process() threw:", e?.stack ?? String(e));
    const final = await tasksRepo.findOne({ where: { id: task.id } });
    if (final) log("[FINAL DB] status=", final.status, "step=", final.current_step, "err=", final.error_message || "-");
    process.exit(1);
  }
})().catch(e => {
  log("[TOP-level FAIL]", e?.stack ?? String(e));
  process.exit(10);
});
