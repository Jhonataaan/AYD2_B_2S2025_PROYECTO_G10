import { Injectable, type OnApplicationBootstrap } from '@nestjs/common';
import type { OutboxJobHandler } from './outbox-job-handler.js';

@Injectable()
export class OutboxHandlerRegistry implements OnApplicationBootstrap {
  private readonly handlersByType = new Map<string, OutboxJobHandler>();
  private sealed = false;

  register(handler: OutboxJobHandler): void {
    if (this.sealed) {
      throw new Error('Outbox handlers cannot be registered after startup.');
    }

    const jobType = handler.jobType.trim();
    if (!jobType) {
      throw new Error('Outbox handlers must declare a non-empty job type.');
    }
    if (this.handlersByType.has(jobType)) {
      throw new Error(`Duplicate Outbox handler registered for "${jobType}".`);
    }
    this.handlersByType.set(jobType, handler);
  }

  onApplicationBootstrap(): void {
    this.sealed = true;
  }

  get(jobType: string): OutboxJobHandler | undefined {
    return this.handlersByType.get(jobType);
  }

  get registeredJobTypes(): readonly string[] {
    return [...this.handlersByType.keys()];
  }
}
