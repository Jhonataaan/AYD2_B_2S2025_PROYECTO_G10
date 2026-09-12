import { Controller, Get } from "@nestjs/common";
import { LogiexpressService } from "./logiexpress.service.js";

@Controller()
export class LogiexpressController {
  constructor(private readonly logiexpressService: LogiexpressService) {}

  @Get()
  getHello(): string {
    return this.logiexpressService.getHello();
  }
}
