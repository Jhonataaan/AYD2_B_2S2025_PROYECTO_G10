import { Module } from "@nestjs/common";
import { SimulatorCoreModule } from "@simulators/simulator-core";
import { PayklikController } from "./payklik.controller.js";
import { PayklikService } from "./payklik.service.js";

@Module({
  imports: [SimulatorCoreModule.forRoot({ name: "PayKlik" })],
  controllers: [PayklikController],
  providers: [PayklikService],
})
export class PayklikModule {}
