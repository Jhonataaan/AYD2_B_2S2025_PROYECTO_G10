import { Module } from "@nestjs/common";
import { SimulatorCoreModule } from "@simulators/simulator-core";
import { ErpController } from "./erp.controller.js";
import { ErpService } from "./erp.service.js";

@Module({
  imports: [SimulatorCoreModule.forRoot({ name: "ERP-Core" })],
  controllers: [ErpController],
  providers: [ErpService],
})
export class ErpModule {}
