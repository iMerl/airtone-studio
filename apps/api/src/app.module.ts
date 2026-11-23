import { Module, OnModuleDestroy } from "@nestjs/common";
import { APP_GUARD } from "@nestjs/core";
import { TypeOrmModule } from "@nestjs/typeorm";
import { BullModule } from "@nestjs/bullmq";
import * as os from "os";
import * as path from "path";
import * as BullMQ from "bullmq";
import RedisMockCtor = require("ioredis-mock");
import { DATA_SOURCE_OPTIONS } from "./database/data-source";
import {
  TaskEntity,
  TemplateEntity,
  IrAssetEntity,
  SettingKVEntity,
  DistributionAccountEntity,
  DistributionReleaseLinkEntity,
} from "./database/entities/all-entities";
import { SimpleApiKeyGuard } from "./common/guards/simple-api-key.guard";
import { SettingsModule } from "./modules/settings/settings.module";
import { DiagnosticsModule } from "./modules/diagnostics/diagnostics.module";
import { RealtimeModule } from "./modules/realtime/realtime.module";
import { QueueModule } from "./modules/queue/queue.module";
import { MasteringModule } from "./modules/mastering/mastering.module";
import { AeroToneModule } from "./modules/aerotone/aerotone.module";
import { StemModule } from "./modules/stem/stem.module";
import { LyricsModule } from "./modules/lyrics/lyrics.module";
import { TasksModule } from "./modules/tasks/tasks.module";
import { TemplatesModule } from "./modules/templates/templates.module";
import { UploadModule } from "./modules/upload/upload.module";
import { LicenseModule } from "./modules/license/license.module";
import { AppInfoModule } from "./modules/app-info/app-info.module";
import { ForensicsModule } from "./modules/forensics/forensics.module";
import { DistributionModule } from "./modules/distribution/distribution.module";

const bullmqMode = process.env.BULLMQ_MODE || "memory";

type MemoryRedisConn = BullMQ.ConnectionOptions & { disconnect?: () => void };
let sharedRedisMock: MemoryRedisConn | undefined;
function getMemoryConnection(): MemoryRedisConn {
  if (!sharedRedisMock) {
    const mock = new RedisMockCtor() as any;
    const origEmit = mock.emit.bind(mock);
    let connectedEmitted = false;
    mock.emit = (ev: string, ...args: any[]) => {
      if (ev === "end" && !connectedEmitted) {
        connectedEmitted = true;
        setImmediate(() => origEmit("ready"));
        return true;
      }
      if (ev === "error") {
        return true;
      }
      return origEmit(ev, ...args);
    };
    mock.status = "ready";
    mock.disconnect = () => {
      try { mock.removeAllListeners?.(); } catch {}
    };
    sharedRedisMock = mock as MemoryRedisConn;
  }
  return sharedRedisMock;
}

const bullRootConfig = bullmqMode === "redis"
  ? {
      connection: {
        host: (process.env.BULLMQ_REDIS_URL ?? "redis://127.0.0.1:6379").replace("redis://", "").split(":")[0],
        port: Number((process.env.BULLMQ_REDIS_URL ?? "redis://127.0.0.1:6379").replace("redis://", "").split(":")[1] ?? "6379"),
      } as BullMQ.ConnectionOptions,
      sharedConnection: true,
    }
  : ({
      connection: getMemoryConnection(),
      sharedConnection: true,
    } as const);

@Module({
  imports: [
    TypeOrmModule.forRoot(DATA_SOURCE_OPTIONS),
    TypeOrmModule.forFeature([
      TaskEntity,
      TemplateEntity,
      IrAssetEntity,
      SettingKVEntity,
      DistributionAccountEntity,
      DistributionReleaseLinkEntity,
    ]),
    BullModule.forRoot(bullRootConfig),
    BullModule.registerQueue(
      { name: "mastering" },
      { name: "aerotone" },
      { name: "stem" },
      { name: "vocal_enhance" },
      { name: "lyrics" },
      { name: "forensics" },
      { name: "cleanup" },
    ),
    QueueModule,
    SettingsModule,
    DiagnosticsModule,
    RealtimeModule,
    MasteringModule,
    AeroToneModule,
    StemModule,
    LyricsModule,
    TasksModule,
    TemplatesModule,
    UploadModule,
    LicenseModule,
    AppInfoModule,
    ForensicsModule,
    DistributionModule,
  ],
  controllers: [],
  providers: [
    {
      provide: APP_GUARD,
      useClass: SimpleApiKeyGuard,
    },
  ],
})
export class AppModule implements OnModuleDestroy {
  onModuleDestroy() {
    try { (sharedRedisMock as any)?.disconnect?.(); } catch (_) {}
    sharedRedisMock = undefined;
  }
}
