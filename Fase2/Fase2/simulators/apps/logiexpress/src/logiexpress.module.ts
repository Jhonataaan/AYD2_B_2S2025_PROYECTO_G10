import { Module } from "@nestjs/common";
import { SimulatorCoreModule } from "@simulators/simulator-core";
import { LogiexpressController } from "./logiexpress.controller.js";
import { LogiexpressService } from "./logiexpress.service.js";

@Module({
  imports: [SimulatorCoreModule.forRoot({ name: "LogiExpress" })],
  controllers: [LogiexpressController],
  providers: [LogiexpressService],
})
export class LogiexpressModule {}
