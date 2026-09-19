import { OnGatewayConnection, OnGatewayDisconnect, SubscribeMessage, WebSocketGateway, WebSocketServer } from "@nestjs/websockets";
import { OnModuleDestroy, OnModuleInit, Logger } from "@nestjs/common";
import { Server, Socket } from "socket.io";
import type { WSMessage } from "@airtone/shared";
import { SettingsService } from "../settings/settings.service";

interface GatewaySocketData {
  taskId: string | null;
}

@WebSocketGateway({
  cors: { origin: true },
  transports: ["websocket", "polling"],
  path: "/ws/tasks",
  serveClient: false,
})
export class TaskProgressGateway implements OnModuleInit, OnModuleDestroy, OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer() server!: Server;
  private readonly logger = new Logger(TaskProgressGateway.name);
  private cachedKey = "";
  private cachedKeyAt = 0;
  private readonly CACHE_MS = 10_000;

  constructor(private readonly settings: SettingsService) {}

  onModuleInit() {
    this.logger.verbose("TaskProgressGateway 初始化");
  }

  onModuleDestroy(): void {
    try { this.server?.close(); } catch {}
  }

  async handleConnection(client: Socket): Promise<void> {
    const clientKey = (client.handshake.query?.api_key as string)?.trim() ?? "";
    const headerKey = (client.handshake.headers?.authorization as string | undefined)?.trim() ?? "";
    const given = clientKey || headerKey;
    const expected = await this.getExpectedKey();

    if (expected && expected !== given) {
      this.logger.warn(`[WS 拒绝] 连接未提供正确 api_key`);
      client.emit("unauthorized", { code: 401, message: "请在 ApiKeyContext 中填写内网访问密钥" });
      client.disconnect(true);
      return;
    }
    this.logger.debug(`[WS 接入] socketId=${client.id}`);
  }

  private async getExpectedKey(): Promise<string> {
    const env = (process.env.AIRTONE_API_KEY ?? "").trim();
    if (env) return env;
    if (this.cachedKeyAt && Date.now() - this.cachedKeyAt < this.CACHE_MS) return this.cachedKey;
    const eff = await this.settings.getEffective();
    this.cachedKey = (eff.api_key_protect ?? "").trim();
    this.cachedKeyAt = Date.now();
    return this.cachedKey;
  }

  handleDisconnect(client: Socket): void {
    const taskId = (client.data as GatewaySocketData).taskId;
    if (taskId) client.leave(`task:${taskId}`);
    this.logger.debug(`[WS 断开] socketId=${client.id}`);
  }

  @SubscribeMessage("subscribe")
  async onSubscribe(client: Socket, data: { taskId: string }) {
    const { taskId } = data ?? {};
    if (!taskId) return;
    const prev = (client.data as GatewaySocketData).taskId;
    if (prev && prev !== taskId) client.leave(`task:${prev}`);
    await client.join(`task:${taskId}`);
    (client.data as GatewaySocketData).taskId = taskId;
    client.emit("subscribed", { taskId, ok: true });
  }

  public push<T extends WSMessage["type"]>(
    taskId: string,
    type: T,
    payload: Omit<Extract<WSMessage, { type: T }>, "taskId" | "type">,
  ): void {
    if (!this.server) return;
    const msg: WSMessage = { type, taskId, ...(payload as any) } as WSMessage;
    this.server.to(`task:${taskId}`).emit("message", msg);
    this.logger.verbose(`[WS push] taskId=${taskId} type=${type}`);
  }

  public broadcast(taskId: string, message: WSMessage) {
    if (!this.server) return;
    this.server.to(`task:${taskId}`).emit("message", message);
  }
}
