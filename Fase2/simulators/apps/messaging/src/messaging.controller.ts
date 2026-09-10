import { Controller, Get } from "@nestjs/common";
import { MessagingService } from "./messaging.service.js";

@Controller()
export class MessagingController {
  constructor(private readonly messagingService: MessagingService) {}

  @Get()
  getHello(): string {
    return this.messagingService.getHello();
  }
}
