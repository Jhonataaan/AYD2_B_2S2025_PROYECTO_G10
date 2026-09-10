import { Module } from "@nestjs/common";
import { PayklikController } from "./payklik.controller.js";
import { PayklikService } from "./payklik.service.js";

@Module({
  imports: [],
  controllers: [PayklikController],
  providers: [PayklikService],
})
export class PayklikModule {}
