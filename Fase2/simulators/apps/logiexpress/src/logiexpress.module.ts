import { Module } from "@nestjs/common";
import { SimulatorCoreModule } from "@simulators/simulator-core";
import { LogiexpressAdminController } from "./logiexpress-admin.controller.js";
import { LogiexpressAdminService } from "./logiexpress-admin.service.js";
import { LogiexpressController } from "./logiexpress.controller.js";
import { LogiexpressService } from "./logiexpress.service.js";
import { LogiExpressRepository } from "./infrastructure/logiexpress.repository.js";

@Module({
  imports: [SimulatorCoreModule.forRoot({ name: "LogiExpress" })],
  controllers: [LogiexpressController, LogiexpressAdminController],
  providers: [
    LogiExpressRepository,
    LogiexpressService,
    LogiexpressAdminService,
  ],
  exports: [LogiexpressService, LogiexpressAdminService, LogiExpressRepository],
})
export class LogiexpressModule {}
