import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Put,
  Query,
} from "@nestjs/common";
import {
  type EmitWebhookInput,
  LogiexpressAdminService,
  type SetLogiExpressScenarioInput,
} from "./logiexpress-admin.service.js";
import type { LogiExpressScenarioState } from "./domain/logiexpress-scenario.js";
import type {
  PaginatedResult,
  ShipmentRecord,
  WebhookRecord,
} from "./domain/logiexpress-shipment.js";

@Controller("__admin")
export class LogiexpressAdminController {
  constructor(private readonly adminService: LogiexpressAdminService) {}

  @Get("scenario")
  getScenario(): LogiExpressScenarioState {
    return this.adminService.getScenario();
  }

  @Put("scenario")
  setScenario(@Body() body: SetLogiExpressScenarioInput): LogiExpressScenarioState {
    return this.adminService.setScenario(body);
  }

  @Post("reset")
  @HttpCode(HttpStatus.OK)
  reset(): { reset: true } {
    return this.adminService.reset();
  }

  @Get("shipments")
  listShipments(
    @Query("page") page?: number,
    @Query("limit") limit?: number,
  ): PaginatedResult<ShipmentRecord> {
    return this.adminService.listShipments(page, limit);
  }

  @Get("webhooks")
  listWebhooks(
    @Query("page") page?: number,
    @Query("limit") limit?: number,
  ): PaginatedResult<WebhookRecord> {
    return this.adminService.listWebhooks(page, limit);
  }

  @Post("webhooks/emit")
  @HttpCode(HttpStatus.OK)
  emitWebhook(@Body() body: EmitWebhookInput): WebhookRecord {
    return this.adminService.emitWebhook(body || {});
  }

  @Get("stats")
  getStats() {
    return this.adminService.getStats();
  }
}
