/**
 * 计算子进程启动入口（由 compute-client.ts fork）。
 * 只挂 IPC 计算循环，不加载 Nest / 数据库 / HTTP。
 */
import { runComputeLoop } from "./compute-loop";

runComputeLoop();
