import { Module } from "@nestjs/common";
import { LogiexpressController } from "./logiexpress.controller.js";
import { LogiexpressService } from "./logiexpress.service.js";

@Module({
  imports: [],
  controllers: [LogiexpressController],
  providers: [LogiexpressService],
})
export class LogiexpressModule {}
