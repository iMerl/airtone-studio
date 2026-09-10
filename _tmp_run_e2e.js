const fs = require("fs");
const path = require("path");
const log = path.join(__dirname, "scripts", "launch-api-wrapper.log");
try { fs.unlinkSync(log); console.log("cleared old log"); } catch {}
console.log("Now running: node scripts/e2e-fix-download-one-shot.cjs");
console.time("e2e");
const { spawn } = require("child_process");
const p = spawn(process.execPath, ["scripts/e2e-fix-download-one-shot.cjs"], {
  stdio: ["ignore", "inherit", "inherit"],
  cwd: __dirname,
  windowsHide: true,
});
p.on("exit", (code, signal) => {
  console.timeEnd("e2e");
  console.log("EXIT CODE =", code, "SIGNAL =", signal);
  try {
    const tail = fs.readFileSync(log, "utf8").split(/\n/).slice(-120).join("\n");
    console.log("\n=== API LOG TAIL 120 lines ===");
    console.log(tail);
  } catch {}
  process.exit(code === 0 ? 0 : (code || 99));
});
