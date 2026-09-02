import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";
import { BullModule } from "@nestjs/bullmq";
import { TaskEntity } from "../../database/entities/all-entities";
import { AeroToneController } from "./aerotone.controller";
import { AeroToneService } from "./aerotone.service";
import { AeroToneProcessor } from "./processors/aerotone.processor";

@Module({
  imports: [
    TypeOrmModule.forFeature([TaskEntity]),
    BullModule.registerQueue({ name: "aerotone" }),
  ],
  providers: [AeroToneService, AeroToneProcessor],
  controllers: [AeroToneController],
  exports: [AeroToneService, AeroToneProcessor],
})
export class AeroToneModule {}
