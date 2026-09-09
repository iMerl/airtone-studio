import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";
import { BullModule } from "@nestjs/bullmq";
import { TaskEntity } from "../../database/entities/all-entities";
import { DiagnosticsService } from "./diagnostics.service";
import { DiagnosticsController } from "./diagnostics.controller";
import { MasteringModule } from "../mastering/mastering.module";
import { AeroToneModule } from "../aerotone/aerotone.module";
import { LyricsModule } from "../lyrics/lyrics.module";

@Module({
  imports: [
    TypeOrmModule.forFeature([TaskEntity]),
    BullModule.registerQueue({ name: "mastering" }),
    BullModule.registerQueue({ name: "aerotone" }),
    BullModule.registerQueue({ name: "lyrics" }),
    MasteringModule,
    AeroToneModule,
    LyricsModule,
  ],
  providers: [DiagnosticsService],
  controllers: [DiagnosticsController],
  exports: [DiagnosticsService],
})
export class DiagnosticsModule {}
