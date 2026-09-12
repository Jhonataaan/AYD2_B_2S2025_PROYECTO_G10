import { Controller, Get } from "@nestjs/common";
import { PayklikService } from "./payklik.service.js";

@Controller()
export class PayklikController {
  constructor(private readonly payklikService: PayklikService) {}

  @Get()
  getHello(): string {
    return this.payklikService.getHello();
  }
}
