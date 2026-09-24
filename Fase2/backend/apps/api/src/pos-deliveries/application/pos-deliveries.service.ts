import { Injectable, NotFoundException } from '@nestjs/common';
import type {
  PaginatedPosDeliveriesResponse,
  PosDeliveriesQueryDto,
  PosDeliveryDto,
} from '@sgo/contracts';
import {
  PosDeliveryStore,
  type PosDeliveryRecord,
} from '@sgo/pos-integration';
import type { PosDeliveriesUseCases } from './ports/pos-deliveries-use-cases.port.js';

@Injectable()
export class PosDeliveriesService implements PosDeliveriesUseCases {
  constructor(private readonly store: PosDeliveryStore) {}

  async listDeliveries(
    query: PosDeliveriesQueryDto,
  ): Promise<PaginatedPosDeliveriesResponse> {
    const result = await this.store.listDeliveries({
      status: query.status,
      storeId: query.storeId,
      sku: query.sku,
      page: query.page,
      limit: query.limit,
    });
    return {
      data: result.data.map((record) => this.toDto(record)),
      meta: result.meta,
    };
  }

  async listDeliveriesForStore(
    storeId: string,
    query: PosDeliveriesQueryDto,
  ): Promise<PaginatedPosDeliveriesResponse> {
    const result = await this.store.listDeliveries({
      status: query.status,
      storeId,
      sku: query.sku,
      page: query.page,
      limit: query.limit,
    });
    return {
      data: result.data.map((record) => this.toDto(record)),
      meta: result.meta,
    };
  }

  async getDelivery(id: string): Promise<PosDeliveryDto> {
    const record = await this.store.getById(id);
    if (!record) {
      throw new NotFoundException('La entrega POS especificada no existe.');
    }
    return this.toDto(record);
  }

  private toDto(record: PosDeliveryRecord): PosDeliveryDto {
    return {
      id: record.id,
      eventId: record.eventId,
      storeId: record.storeId,
      movementId: record.movementId,
      skuId: record.skuId,
      skuCode: record.skuCode,
      productName: record.productName,
      ack: record.ack,
      ackedAt: record.ackedAt ? record.ackedAt.toISOString() : null,
      outboxJobId: record.outboxJobId,
      status: record.status,
      attemptsInCycle: record.attemptsInCycle,
      nextAttemptAt: record.nextAttemptAt
        ? record.nextAttemptAt.toISOString()
        : null,
      lastErrorSanitized: record.lastErrorSanitized,
      correlationId: record.correlationId,
      createdAt: record.createdAt.toISOString(),
      updatedAt: record.updatedAt.toISOString(),
    };
  }
}
