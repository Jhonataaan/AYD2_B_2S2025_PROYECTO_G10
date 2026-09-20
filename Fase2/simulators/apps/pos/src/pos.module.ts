import { Module } from "@nestjs/common";
import { SimulatorCoreModule } from "@simulators/simulator-core";
import { PosStoreRepository } from "./infrastructure/pos-store.repository.js";
import { PosAdminController } from "./pos-admin.controller.js";
import { PosAdminService } from "./pos-admin.service.js";
import { PosEventsController } from "./pos-events.controller.js";
import { PosEventsService } from "./pos-events.service.js";

@Module({
  imports: [SimulatorCoreModule.forRoot({ name: "POS" })],
  controllers: [PosEventsController, PosAdminController],
  providers: [PosStoreRepository, PosEventsService, PosAdminService],
})
export class PosModule {}
