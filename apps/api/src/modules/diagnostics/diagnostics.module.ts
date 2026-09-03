import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";
import { BullModule } from "@nestjs/bullmq";
import { TaskEntity } from "../../database/entities/all-entities";
import { DiagnosticsService } from "./diagnostics.service";
import { DiagnosticsController } from "./diagnostics.controller";
import { MasteringModule } from "../mastering/mastering.module";
import { AeroToneModule } from "../aerotone/aerotone.module";

@Module({
  imports: [
    TypeOrmModule.forFeature([TaskEntity]),
    BullModule.registerQueue({ name: "mastering" }),
    BullModule.registerQueue({ name: "aerotone" }),
    MasteringModule,
    AeroToneModule,
  ],
  providers: [DiagnosticsService],
  controllers: [DiagnosticsController],
  exports: [DiagnosticsService],
})
export class DiagnosticsModule {}
