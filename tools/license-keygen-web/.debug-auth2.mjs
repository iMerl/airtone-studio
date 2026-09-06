// 用 Node 内联创建一个临时 HTTP 客户端，直接 mock AUTH_FAIL 行为
// 但我们不 import server.mjs（它里面有全局 PROJECT_ROOT URL 解析在不同 cwd 会失败）
// 所以直接用之前 4006 端口的 debug-auth 连续请求结果 + 新的诊断：
//
// 在请求 1-4 后，我们调用另一个 HTTP 路径 /api/debug/maps-size，读取 AUTH_FAIL.size
// 但 server 没这个接口 —— 改为在测试脚本里同时 print：
//   1. auth 过程中每次请求前/后 AUTH_FAIL 内部是什么（通过注入 /debug 路由）
//
// 算了，改 server.mjs：加一个临时的 DEBUG 路由 /__debug，仅当 sourceIp=127.0.0.1 可用。

import { _DEBUG_MAPS } from "./server.mjs";
console.log("AUTH_FAIL.size after import (should be 0):", _DEBUG_MAPS.AUTH_FAIL.size);
console.log("(Note: this is NOT the server instance Map. This is a new Map from importing again!)");
console.log("This test cannot verify the running server memory; we need to hit HTTP endpoint.");
