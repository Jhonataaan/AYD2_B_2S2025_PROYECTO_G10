import { Controller, Get } from "@nestjs/common";
import { PosService } from "./pos.service.js";

@Controller()
export class PosController {
  constructor(private readonly posService: PosService) {}

  @Get()
  getHello(): string {
    return this.posService.getHello();
  }
}
