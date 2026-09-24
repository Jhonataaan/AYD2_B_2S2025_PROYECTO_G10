import { Module } from '@nestjs/common';
import { SimulatorCoreModule } from '@simulators/simulator-core';
import { PayklikController } from './payklik.controller.js';
import { PayklikAdminController } from './payklik-admin.controller.js';
import { PayklikAdminService } from './payklik-admin.service.js';
import { PayklikService } from './payklik.service.js';
import { PayklikStoreRepository } from './infrastructure/payklik-store.repository.js';

@Module({
  imports: [SimulatorCoreModule.forRoot({ name: 'PayKlik' })],
  controllers: [PayklikController, PayklikAdminController],
  providers: [PayklikService, PayklikAdminService, PayklikStoreRepository],
})
export class PayklikModule {}
