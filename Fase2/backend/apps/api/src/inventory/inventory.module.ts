import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { InventoryService } from './application/inventory.service.js';
import { INVENTORY_USE_CASES } from './application/ports/inventory-use-cases.port.js';
import { InventoryController } from './inventory.controller.js';

@Module({
  imports: [AuthModule],
  controllers: [InventoryController],
  providers: [
    InventoryService,
    {
      provide: INVENTORY_USE_CASES,
      useExisting: InventoryService,
    },
  ],
  exports: [InventoryService, INVENTORY_USE_CASES],
})
export class InventoryModule {}
