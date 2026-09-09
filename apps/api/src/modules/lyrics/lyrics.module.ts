import { Module, OnModuleDestroy } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";
import { BullModule } from "@nestjs/bullmq";
import { TaskEntity } from "../../database/entities/all-entities";
import { SettingsModule } from "../settings/settings.module";
import { LicenseModule } from "../license/license.module";
import { LyricsController } from "./lyrics.controller";
import { LyricsService } from "./lyrics.service";
import { LyricsProcessor } from "./processors/lyrics.processor";
import { ModelDownloadManager } from "./engines/model-download.manager";
import { EnginesFactory } from "./engines/asr-transformers.engine";

@Module({
  imports: [
    TypeOrmModule.forFeature([TaskEntity]),
    BullModule.registerQueue({ name: "lyrics" }),
    SettingsModule,
    LicenseModule,
  ],
  providers: [LyricsService, LyricsProcessor, ModelDownloadManager, EnginesFactory],
  controllers: [LyricsController],
  exports: [LyricsService, LyricsProcessor, ModelDownloadManager, EnginesFactory],
})
export class LyricsModule implements OnModuleDestroy {
  onModuleDestroy() {
    // noop; ModelDownloadManager abortCtrls cleared on GC
  }
}
