const RedisMock = require("ioredis-mock");

console.log("=== [A] Prototype binding check ===");
const inst1 = new RedisMock();
console.log("[A-1] bzpopmin in inst1:", "bzpopmin" in inst1);
console.log("[A-2] typeof inst1.bzpopmin:", typeof inst1.bzpopmin);
console.log("[A-3] typeof RedisMock.prototype.bzpopmin:", typeof RedisMock.prototype.bzpopmin);
console.log("[A-4] bzpopmax in inst1:", "bzpopmax" in inst1);
console.log("[A-5] xtrim in inst1:", "xtrim" in inst1);
try {
  const p = inst1.bzpopmin("nonexistent_zset_aaa", 0);
  console.log("[A-6] bzpopmin call no throw: typeof returned:", typeof p, " .then? ", p && typeof p.then === "function");
} catch(e) {
  console.error("[A-FAIL] bzpopmin threw:", e && e.message);
  process.exit(2);
}

setTimeout(async function() {
  console.log("\n=== [B] Mid-wait zadd polling check ===");
  const inst2 = new RedisMock();
  const KEY = "testbz:q1";
  const startTime = Date.now();
  const popPromise = inst2.bzpopmin(KEY, 1);
  setTimeout(async function() {
    console.log("[B-mid] t=" + (Date.now()-startTime) + "ms zadd KEY=m1 score=5");
    await inst2.zadd(KEY, 5, "m1");
  }, 30);
  popPromise.then(function(result) {
    const endTs = Date.now();
    console.log("[B-1] bzpopmin resolved. t=" + (endTs-startTime) + "ms. Result:", JSON.stringify(result));
    if (result && result[0] === KEY && result[1] === "m1") {
      console.log("[B-PASS] Same-call mid-wait item picked up (v5 polling works).");
      process.exit(0);
    } else {
      console.error("[B-FAIL] Expected [" + KEY + ',"m1","5"] but got:', JSON.stringify(result));
      process.exit(3);
    }
  }).catch(function(err) {
    console.error("[B-FAIL] Promise rejected:", err && err.message);
    process.exit(4);
  });
}, 250);
