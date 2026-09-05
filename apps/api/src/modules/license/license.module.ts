import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";
import { SettingKVEntity } from "../../database/entities/all-entities";
import { LicenseService } from "./license.service";
import { LicenseController } from "./license.controller";

@Module({
  imports: [TypeOrmModule.forFeature([SettingKVEntity])],
  providers: [LicenseService],
  controllers: [LicenseController],
  exports: [LicenseService],
})
export class LicenseModule {}
