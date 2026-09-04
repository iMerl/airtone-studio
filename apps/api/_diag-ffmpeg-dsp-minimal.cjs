/* Minimal DSP chain diagnostic — step by step */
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
process.env.PORT = "4020";

const { NestFactory } = require("@nestjs/core");
const { FastifyAdapter } = require("@nestjs/platform-fastify");
const { AppModule } = require("./dist/app.module.js");
const ffmpegMaker = require("fluent-ffmpeg");
const { execFileSync, spawn } = require("child_process");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

let startTs = Date.now();
function log() {
  const args = Array.prototype.slice.call(arguments);
  console.log("[t+" + (Date.now() - startTs + "ms").padStart(6, " ") + "]", ...args);
}

function killAfter(sec) {
  setTimeout(() => {
    log("!!! KILL GUARD fired after " + sec + "s. Stack dump to stderr...");
    try { process.abort(); } catch (_) { process.exit(66); }
  }, sec * 1000).unref();
}
killAfter(180);

(async () => {
  log("[1/5] Boot minimal Nest (fastify)...");
  const app = await NestFactory.create(AppModule, new FastifyAdapter({ logger: false }), { logger: ["error", "warn", "log"], abortOnError: false });
  await app.init();
  log("[1/5] done. Workers up.");

  /* Inject settings */
  const settings = app.get(require("./dist/modules/settings/settings.service.js").SettingsService);
  const eff = await settings.getEffective();
  log("[2/5] Settings.getEffective =", JSON.stringify(eff));

  const ffmpeg = eff.ffmpeg_path, ffprobe = eff.ffprobe_path;
  log("[3/5] Verifying bins...");
  for (const [name, bin] of [["ffmpeg", ffmpeg], ["ffprobe", ffprobe]]) {
    try {
      const v = String(execFileSync(bin, ["-version"], { encoding: "utf8", timeout: 10000 })).split("\n")[0];
      log("  [3." + (name === "ffmpeg" ? "1" : "2") + "/5] " + name + " OK:", v);
    } catch (e) {
      log("  [3.x] FAIL: " + name + " bin=" + bin + " err=" + e.message);
      process.exit(2);
    }
  }

  /* Get DiagnosticsService & make dry wav */
  const diagSvc = app.get(require("./dist/modules/diagnostics/diagnostics.service.js").DiagnosticsService);
  const tempDir = path.join(process.env.AIRTONE_DATA_DIR, "temp", "diagdsp-" + crypto.randomUUID().slice(0, 8));
  fs.mkdirSync(tempDir, { recursive: true });
  const dry = path.join(tempDir, "dry.wav");
  log("[4/5] Generating seed wav ->", dry);
  const gdwn = diagSvc.generateDeterministicWhiteNoiseWav || null;
  if (typeof gdwn !== "function") { log("  FAIL generateDeterministicWhiteNoiseWav not a function, type=", typeof gdwn); process.exit(3); }
  await gdwn.call(diagSvc, dry);
  const sz = fs.statSync(dry).size;
  log("  dry wav size:", sz, "bytes");
  if (sz < 1000) { log("  FAIL wav too small"); process.exit(4); }

  /* ffprobe analyze (stepAnalyze copy) */
  log("[5/5] Step analyze EXEC start ...");
  const analT0 = Date.now();
  try {
    const probeOut = execFileSync(ffprobe,
      ["-v", "quiet", "-print_format", "json", "-show_format", "-show_streams", dry],
      { encoding: "utf8", maxBuffer: 10 * 1024 * 1024, timeout: 30000 });
    const pr = JSON.parse(probeOut);
    log("  analyze OK. dur=", pr.format && pr.format.duration, "s. codecs=", (pr.streams || []).map(s => s.codec_name).join(","), "  Took", (Date.now() - analT0), "ms");
  } catch (e) {
    log("  analyze FAIL:", e.message);
    process.exit(5);
  }

  /* Now call runFfmpeg equivalent manually via fluent-ffmpeg: resample to 44.1k 16bit stereo */
  log("[6/6] fluent-ffmpeg resample (async promise)...");
  const resampled = path.join(tempDir, "resampled.wav");
  const ffmT0 = Date.now();
  const finished = await new Promise((resolve, reject) => {
    let stderrTail = "";
    const iv = setInterval(() => log("   [fluent-wait]", (Date.now() - ffmT0), "ms. ffmpeg child?", (() => { try { return require("child_process").execSync("pgrep -af \"ffmpeg.*" + tempDir.slice(-8) + "\" 2>/dev/null | head -2", { encoding: "utf8" }).trim() || "none"; } catch (_) { return "none"; } })()), 2500);
    try {
      const cmd = ffmpegMaker(dry);
      cmd.setFfmpegPath && cmd.setFfmpegPath(ffmpeg);
      cmd.setFfprobePath && cmd.setFfprobePath(ffprobe);
      cmd
        .on("start", (cmdLine) => log("   fluent on(start):", String(cmdLine).slice(0, 300)))
        .on("stderr", (l) => { stderrTail = (stderrTail + l).slice(-2000); })
        .on("progress", (p) => log("   fluent on(progress): frames=", p.frames, "timemark=", p.timemark, "size=", String(p.currentSize || 0).slice(0, 20)))
        .on("error", (e) => { clearInterval(iv); reject(new Error(e.message + "\n stderr tail: " + stderrTail)); })
        .on("end", () => { clearInterval(iv); resolve(true); })
        .audioCodec("pcm_s16le")
        .audioFrequency(44100)
        .audioChannels(2)
        .outputOptions(["-map 0:a", "-map_metadata -1"])
        .save(resampled);
    } catch (e) { clearInterval(iv); reject(e); }
  });
  log("   fluent-ffmpeg DONE. OK=", finished, "took", (Date.now() - ffmT0), "ms. out size=", fs.existsSync(resampled) ? fs.statSync(resampled).size : "MISSING");
  log("");
  log("SUCCESS 👌 All DSP diagnostics passed (no busy loop, ffmpeg spawned correctly).");
  setTimeout(() => { app.close(); process.exit(0); }, 1000);
})().catch(e => {
  console.error("[FATAL]", e.message, "\n", e.stack);
  setTimeout(() => process.exit(9), 500);
});
