import { Module } from "@nestjs/common";
import { SimulatorCoreModule } from "@simulators/simulator-core";
import { SatController } from "./sat.controller.js";
import { SatService } from "./sat.service.js";

@Module({
  imports: [SimulatorCoreModule.forRoot({ name: "SAT" })],
  controllers: [SatController],
  providers: [SatService],
})
export class SatModule {}
