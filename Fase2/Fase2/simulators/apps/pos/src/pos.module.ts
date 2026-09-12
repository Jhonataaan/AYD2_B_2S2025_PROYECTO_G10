import { Module } from "@nestjs/common";
import { SimulatorCoreModule } from "@simulators/simulator-core";
import { PosController } from "./pos.controller.js";
import { PosService } from "./pos.service.js";

@Module({
  imports: [SimulatorCoreModule.forRoot({ name: "POS" })],
  controllers: [PosController],
  providers: [PosService],
})
export class PosModule {}
