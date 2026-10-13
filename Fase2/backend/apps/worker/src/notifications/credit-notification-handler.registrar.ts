import { Injectable, type OnModuleInit } from '@nestjs/common';
import { OutboxHandlerRegistry } from '@sgo/outbox';
import { CreditDecisionNotificationHandler } from './credit-decision-notification.handler.js';

@Injectable()
export class CreditNotificationHandlerRegistrar implements OnModuleInit {
  constructor(
    private readonly registry: OutboxHandlerRegistry,
    private readonly handler: CreditDecisionNotificationHandler,
  ) {}

  onModuleInit(): void {
    this.registry.register(this.handler);
  }
}
