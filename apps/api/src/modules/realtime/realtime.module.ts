import { Module, Global } from "@nestjs/common";
import { TaskProgressGateway } from "./task-progress.gateway";
import { SettingsModule } from "../settings/settings.module";

@Global()
@Module({
  imports: [SettingsModule],
  providers: [TaskProgressGateway],
  exports: [TaskProgressGateway],
})
export class RealtimeModule {}
