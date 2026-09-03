const RedisMock = require("ioredis-mock");

async function run() {
  console.log("=== [C] bzpopmin return type check: EMPTY vs POPULATED zset ===");
  const inst = new RedisMock();
  const KEY = "test:c13";
  // Case 1: empty
  const r1 = inst.bzpopmin(KEY, 0);
  console.log("[C-1] empty bzpopmin typeof:", typeof r1, " .then?", r1 && typeof r1.then === "function");
  const v1 = await r1;
  console.log("[C-1] empty resolved:", JSON.stringify(v1));
  // Case 2: populate
  await inst.zadd(KEY, 10, "hello");
  console.log("[C-2] after zadd, zcard:", await inst.zcard(KEY));
  const r2 = inst.bzpopmin(KEY, 0);
  console.log("[C-3] populated bzpopmin typeof:", typeof r2, " .then?", r2 && typeof r2.then === "function");
  if (!r2 || typeof r2.then !== "function") {
    console.error("[C-FAIL] populated case returned NON-PROMISE value:", JSON.stringify(r2), " — This is #13 root cause!");
    process.exit(1);
  }
  const v2 = await r2;
  console.log("[C-PASS] populated resolved:", JSON.stringify(v2));
  process.exit(0);
}
run().catch(e => { console.error("Uncaught:", e && e.message, e && e.stack); process.exit(2); });
