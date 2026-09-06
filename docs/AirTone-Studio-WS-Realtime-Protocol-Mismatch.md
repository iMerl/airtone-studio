# AirTone Studio · WebSocket 实时进度通道 Bug 与修复计划

> 状态：**已确认，计划下个版本修复**
> 发现时间：2026-09-06
> 影响模块：智能母带 / 物理音色 / 音乐分轨（任务详情页实时进度）

---

## 1. 问题概述

提交执行任务（智能母带、物理音色、音乐分轨）成功后，任务详情页的 WebSocket（WS）实时进度通道会断开，前端退化为 HTTP 轮询兜底；同时服务端日志出现 Socket.IO 协议解析错误，并伴随每 3.5s 一次的无效重连刷屏。

**用户可感知现象**：任务详情页的 `WS` 状态标识短暂显示 `OPEN` 后变为 `CLOSED`，进度仍能更新（靠 HTTP 轮询），但控制台 / 服务端日志有错误信息。

---

## 2. 根因分析

前后端实时通道存在**协议不匹配**：

| 端 | 实现 | 协议 |
|----|------|------|
| 后端 | `@nestjs/platform-socket.io`（`socket.io` 服务端） | Socket.IO / engine.io |
| 前端 | 原生 `new WebSocket(...)` + 手写 JSON | 裸 WebSocket |

两者无法互相通信，导致订阅从未真正建立。

### 失败链路（详细）

1. 前端 [useTaskRealtime.ts](../../apps/web/src/hooks/useTaskRealtime.ts) 创建 `new WebSocket("ws://127.0.0.1:4001/ws/tasks?EIO=4&transport=websocket")`，经 Vite 代理转发到 API。
2. Socket.IO 服务端接受 WebSocket 连接后，发送 engine.io `0{...}` open 包。
3. 前端 `onopen` 触发，发送裸 JSON `{"event":"subscribe","data":{"taskId":"..."}}`。
4. Socket.IO 服务端无法解析该报文——它要求客户端先发 `40`（namespace 连接）、再以 `42["event",...]` 帧格式发送事件；前端缺少 engine.io 帧类型前缀，未完成 namespace 连接。
5. 服务端解析失败 / 主动断开，前端 `onclose` 触发，3.5s 定时器触发重连，形成「连接 → 失败 → 关闭 → 重连」死循环。

### 关键结论

- 前端的 `subscribe` 事件**从未到达**后端 `@SubscribeMessage("subscribe")` 处理器，因此后端从未执行 `client.join("task:xxx")`。
- 后端 `server.to("task:xxx").emit("message", ...)` 的进度推送进入空房间，前端**永远收不到** WS 实时消息。

---

## 3. 为什么任务仍能完成

[Tasks/Detail/index.tsx](../../apps/web/src/pages/Tasks/Detail/index.tsx) 内还有一套 2.5s 的 HTTP 轮询兜底（`fetch /api/tasks/:id`），进度更新由该轮询驱动。因此 WS 通道完全失效，但功能未中断。

---

## 4. 严重性评估：中等

- ✅ 不丢数据、不崩溃，任务可正常跑完（HTTP 轮询兜底）
- ❌ WS 实时通道 100% 失效（progress / completed / failed 推送全部收不到）
- ❌ 服务端日志被 Socket.IO 解析错误 + 每 3.5s 重连刷屏
- ❌ 冗余双通道（失效 WS + HTTP 轮询）浪费资源

---

## 5. 修复方案（推荐）

**前端改用 `socket.io-client`，与后端 Socket.IO 协议对齐。**

### 5.1 新增依赖

```bash
pnpm --filter @airtone/web add socket.io-client
```

### 5.2 重写前端 WS Hook

重写 [useTaskRealtime.ts](../../apps/web/src/hooks/useTaskRealtime.ts)：

```ts
import { io, type Socket } from "socket.io-client";

// 连接（dev 经 Vite 代理 /ws → 4000，prod 同源）
const socket = io({
  path: "/ws/tasks",
  transports: ["websocket"],
  query: apiKey ? { api_key: apiKey } : {},
});

socket.on("connect", () => {
  socket.emit("subscribe", { taskId });
});
socket.on("message", (msg: WSMessage) => {
  setLast(msg);
  if (msg.type === "progress") setLastProgress(msg.progress);
});
```

要点：

- 使用 `socket.io-client` 自带的自动重连，移除手写 3.5s 定时器。
- 后端鉴权读取的是 `handshake.query.api_key`，因此 `api_key` 通过 `query` 传递。
- 后端事件名保持 `subscribe`（请求）与 `message`（推送）。

### 5.3 （可选）优化 HTTP 轮询兜底

保留 [Tasks/Detail/index.tsx](../../apps/web/src/pages/Tasks/Detail/index.tsx) 的 2.5s HTTP 轮询作为兜底；WS 正常时可降低轮询频率或按需触发。

### 5.4 不推荐的替代方案

把后端从 Socket.IO 改为原生 `ws`：改动面更大、收益为负，不采用。

---

## 6. 相关文件清单

| 文件 | 角色 |
|------|------|
| [apps/api/src/modules/realtime/task-progress.gateway.ts](../../apps/api/src/modules/realtime/task-progress.gateway.ts) | 后端 Socket.IO 网关（`path=/ws/tasks`） |
| [apps/web/src/hooks/useTaskRealtime.ts](../../apps/web/src/hooks/useTaskRealtime.ts) | 前端 WS Hook（当前用原生 WebSocket，需重写） |
| [apps/web/src/contexts/ApiKeyContext.tsx](../../apps/web/src/contexts/ApiKeyContext.tsx) | `buildWsUrl` WS URL 构造（`api_key` 传递） |
| [apps/web/src/pages/Tasks/Detail/index.tsx](../../apps/web/src/pages/Tasks/Detail/index.tsx) | 任务详情页（WS + HTTP 轮询兜底） |
| [apps/web/vite.config.ts](../../apps/web/vite.config.ts) | Vite 代理 `/ws` → `ws://127.0.0.1:4000`（`ws: true`） |
| [packages/shared/src/realtime.dto.ts](../../packages/shared/src/realtime.dto.ts) | `WSMessage` 类型定义 |

---

## 7. 验证方法（修复后）

1. 提交任一任务（母带 / 音色 / 分轨），进入任务详情页。
2. 页面 `WS` 状态标识应持续显示 `OPEN`，不再频繁变为 `CLOSED`。
3. 后端日志应出现 `[WS 接入]` 与 `[WS push]`，且无 Socket.IO 解析错误。
4. 处理过程中，进度应能通过 WS 实时更新（可临时关闭 HTTP 轮询验证）。
