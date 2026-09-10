import { Module } from "@nestjs/common";
import { SatController } from "./sat.controller.js";
import { SatService } from "./sat.service.js";

@Module({
  imports: [],
  controllers: [SatController],
  providers: [SatService],
})
export class SatModule {}
