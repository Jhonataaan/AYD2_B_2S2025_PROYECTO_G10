import { Module } from "@nestjs/common";
import { MessagingController } from "./messaging.controller.js";
import { MessagingService } from "./messaging.service.js";

@Module({
  imports: [],
  controllers: [MessagingController],
  providers: [MessagingService],
})
export class MessagingModule {}
