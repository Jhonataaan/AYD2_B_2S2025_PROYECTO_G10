import { Module } from "@nestjs/common";
import { SimulatorCoreModule } from "@simulators/simulator-core";
import { MessagingController } from "./messaging.controller.js";
import { MessagingService } from "./messaging.service.js";

@Module({
  imports: [SimulatorCoreModule.forRoot({ name: "Messaging" })],
  controllers: [MessagingController],
  providers: [MessagingService],
})
export class MessagingModule {}
