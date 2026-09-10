import { Module } from "@nestjs/common";
import { PosController } from "./pos.controller.js";
import { PosService } from "./pos.service.js";

@Module({
  imports: [],
  controllers: [PosController],
  providers: [PosService],
})
export class PosModule {}
