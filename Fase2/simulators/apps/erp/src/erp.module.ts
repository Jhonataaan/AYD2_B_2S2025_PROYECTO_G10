import { Module } from "@nestjs/common";
import { ErpController } from "./erp.controller.js";
import { ErpService } from "./erp.service.js";

@Module({
  imports: [],
  controllers: [ErpController],
  providers: [ErpService],
})
export class ErpModule {}
