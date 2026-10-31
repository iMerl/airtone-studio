import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";
import { BullModule } from "@nestjs/bullmq";
import { TaskEntity } from "../../database/entities/all-entities";
import { SettingsModule } from "../settings/settings.module";
import { ForensicsController } from "./forensics.controller";
import { ForensicsService } from "./forensics.service";
import { ForensicsProcessor } from "./processors/forensics.processor";
import { CleanupProcessor } from "./processors/cleanup.processor";

@Module({
  imports: [
    TypeOrmModule.forFeature([TaskEntity]),
    BullModule.registerQueue({ name: "forensics" }, { name: "cleanup" }),
    SettingsModule,
  ],
  providers: [ForensicsService, ForensicsProcessor, CleanupProcessor],
  controllers: [ForensicsController],
  exports: [ForensicsService],
})
export class ForensicsModule {}
