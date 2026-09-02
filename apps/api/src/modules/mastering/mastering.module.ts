import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";
import { BullModule } from "@nestjs/bullmq";
import { TaskEntity } from "../../database/entities/all-entities";
import { MasteringController } from "./mastering.controller";
import { MasteringService } from "./mastering.service";
import { MasteringProcessor } from "./processors/mastering.processor";

@Module({
  imports: [
    TypeOrmModule.forFeature([TaskEntity]),
    BullModule.registerQueue({ name: "mastering" }),
  ],
  providers: [MasteringService, MasteringProcessor],
  controllers: [MasteringController],
  exports: [MasteringService, MasteringProcessor],
})
export class MasteringModule {}
