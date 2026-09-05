import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";
import { BullModule } from "@nestjs/bullmq";
import { TaskEntity, IrAssetEntity } from "../../database/entities/all-entities";
import { SettingsModule } from "../settings/settings.module";
import { LicenseModule } from "../license/license.module";
import { AeroToneController } from "./aerotone.controller";
import { AeroToneService } from "./aerotone.service";
import { AeroToneProcessor } from "./processors/aerotone.processor";

@Module({
  imports: [
    TypeOrmModule.forFeature([TaskEntity, IrAssetEntity]),
    BullModule.registerQueue({ name: "aerotone" }),
    SettingsModule,
    LicenseModule,
  ],
  providers: [AeroToneService, AeroToneProcessor],
  controllers: [AeroToneController],
  exports: [AeroToneService, AeroToneProcessor],
})
export class AeroToneModule {}
