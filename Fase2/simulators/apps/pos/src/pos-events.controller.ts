import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
} from "@nestjs/common";
import type { PaginatedResult, PosEventRecord, ReceivePosEventInput } from "./domain/pos-event.js";
import { PosEventsService } from "./pos-events.service.js";

@Controller("stores/:storeId/events")
export class PosEventsController {
  constructor(private readonly posEvents: PosEventsService) {}

  @Post()
  @HttpCode(HttpStatus.OK)
  receive(
    @Param("storeId") storeId: string,
    @Body() body: ReceivePosEventInput,
  ): Promise<PosEventRecord> {
    return this.posEvents.receiveEvent(storeId, body);
  }

  @Get()
  list(
    @Param("storeId") storeId: string,
    @Query("page") page?: string,
    @Query("limit") limit?: string,
  ): PaginatedResult<PosEventRecord> {
    const parsedPage = Math.max(1, Number.parseInt(page ?? "1", 10) || 1);
    const parsedLimit = Math.min(
      100,
      Math.max(1, Number.parseInt(limit ?? "20", 10) || 20),
    );
    return this.posEvents.listEvents(storeId, parsedPage, parsedLimit);
  }
}
