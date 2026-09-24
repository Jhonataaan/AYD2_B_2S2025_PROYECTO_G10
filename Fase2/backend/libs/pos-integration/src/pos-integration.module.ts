import { Module } from '@nestjs/common';
import { PosDeliveryHttpAdapter } from './pos-delivery-http.adapter.js';
import { PosDeliveryStore } from './pos-delivery.store.js';

/** Entrega de eventos de inventario al POS Simulator; la comparten la API y el worker. */
@Module({
  providers: [PosDeliveryHttpAdapter, PosDeliveryStore],
  exports: [PosDeliveryHttpAdapter, PosDeliveryStore],
})
export class PosIntegrationModule {}
