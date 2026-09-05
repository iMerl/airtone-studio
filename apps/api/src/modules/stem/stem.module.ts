import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";
import { BullModule } from "@nestjs/bullmq";
import { TaskEntity } from "../../database/entities/all-entities";
import { SettingsModule } from "../settings/settings.module";
import { LicenseModule } from "../license/license.module";
import { StemController } from "./stem.controller";
import { StemService } from "./stem.service";
import { StemProcessor } from "./processors/stem.processor";

@Module({
  imports: [
    TypeOrmModule.forFeature([TaskEntity]),
    BullModule.registerQueue({ name: "stem" }),
    SettingsModule,
    LicenseModule,
  ],
  providers: [StemService, StemProcessor],
  controllers: [StemController],
  exports: [StemService, StemProcessor],
})
export class StemModule {}
