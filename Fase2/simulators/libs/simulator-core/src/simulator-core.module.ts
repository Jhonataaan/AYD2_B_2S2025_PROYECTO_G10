import { Module } from "@nestjs/common";
import { SimulatorCoreService } from "./simulator-core.service.js";

@Module({
  providers: [SimulatorCoreService],
  exports: [SimulatorCoreService],
})
export class SimulatorCoreModule {}
