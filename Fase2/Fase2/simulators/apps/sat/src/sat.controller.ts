import { Controller, Get } from "@nestjs/common";
import { SatService } from "./sat.service.js";

@Controller()
export class SatController {
  constructor(private readonly satService: SatService) {}

  @Get()
  getHello(): string {
    return this.satService.getHello();
  }
}
