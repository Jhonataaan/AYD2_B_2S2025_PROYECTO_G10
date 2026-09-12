import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthModule } from '../auth/auth.module.js';
import { CartModule } from '../cart/cart.module.js';
import { SUPPORT_USE_CASES } from './application/ports/support-use-cases.port.js';
import { SupportAuditLogEntity } from './infrastructure/persistence/support-audit-log.entity.js';
import { SupportSessionEntity } from './infrastructure/persistence/support-session.entity.js';
import { SupportController } from './support.controller.js';
import { SupportService } from './support.service.js';

@Module({
  imports: [
    AuthModule,
    CartModule,
    TypeOrmModule.forFeature([SupportSessionEntity, SupportAuditLogEntity]),
  ],
  controllers: [SupportController],
  providers: [
    SupportService,
    {
      provide: SUPPORT_USE_CASES,
      useExisting: SupportService,
    },
  ],
  exports: [SupportService, SUPPORT_USE_CASES],
})
export class SupportModule {}
