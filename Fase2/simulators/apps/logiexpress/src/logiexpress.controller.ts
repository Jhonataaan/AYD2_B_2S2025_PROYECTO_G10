import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  Post,
} from "@nestjs/common";
import {
  type CreateShipmentInput,
  LogiexpressService,
  type UpdateShipmentStatusInput,
} from "./logiexpress.service.js";
import type {
  ShipmentRecord,
  WebhookRecord,
} from "./domain/logiexpress-shipment.js";

@Controller("shipments")
export class LogiexpressController {
  constructor(private readonly service: LogiexpressService) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  async createShipment(
    @Body() body: CreateShipmentInput,
    @Headers("idempotency-key") idempotencyKeyHeader?: string,
    @Headers("x-idempotency-key") xIdempotencyKeyHeader?: string,
  ): Promise<ShipmentRecord> {
    const idempotencyKey = idempotencyKeyHeader || xIdempotencyKeyHeader;
    return this.service.createShipment(body, idempotencyKey);
  }

  @Get(":id")
  getShipment(@Param("id") id: string): ShipmentRecord {
    return this.service.getShipment(id);
  }

  @Post(":id/status")
  @HttpCode(HttpStatus.OK)
  async updateStatus(
    @Param("id") id: string,
    @Body() body: UpdateShipmentStatusInput,
  ): Promise<{ shipment: ShipmentRecord; webhook: WebhookRecord }> {
    return this.service.updateShipmentStatus(id, body);
  }
}
