import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";
import { DistributionAccountEntity, DistributionReleaseLinkEntity } from "../../database/entities/all-entities";
import { DistributionController } from "./distribution.controller";
import { DistributionService } from "./distribution.service";
import { WorkplaceSessionService } from "./workplace-session.service";

@Module({
  imports: [TypeOrmModule.forFeature([DistributionAccountEntity, DistributionReleaseLinkEntity])],
  providers: [WorkplaceSessionService, DistributionService],
  controllers: [DistributionController],
  exports: [DistributionService],
})
export class DistributionModule {}
