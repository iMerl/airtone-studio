import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";
import { TaskEntity } from "../../database/entities/all-entities";
import { DiagnosticsService } from "./diagnostics.service";
import { DiagnosticsController } from "./diagnostics.controller";

@Module({
  imports: [TypeOrmModule.forFeature([TaskEntity])],
  providers: [DiagnosticsService],
  controllers: [DiagnosticsController],
  exports: [DiagnosticsService],
})
export class DiagnosticsModule {}
