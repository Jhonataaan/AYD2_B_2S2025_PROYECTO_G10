import {
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnModuleDestroy,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'node:crypto';
import {
  PaymentReconciliationService,
  PaymentReconciliationStore,
} from '@sgo/payments';

/**
 * Red de seguridad de la contingencia: encola la conciliación de los cobros
 * que quedaron sin resultado y sin trabajo (por ejemplo, la API cayó entre el
 * cobro y su registro). Encolar es idempotente por cobro.
 */
@Injectable()
export class PaymentReconciliationSweeper
  implements OnApplicationBootstrap, OnModuleDestroy
{
  private readonly logger = new Logger(PaymentReconciliationSweeper.name);
  private readonly intervalMs: number;
  private readonly batchSize: number;
  private timer?: NodeJS.Timeout;
  private sweeping = false;

  constructor(
    private readonly store: PaymentReconciliationStore,
    private readonly reconciliation: PaymentReconciliationService,
    config: ConfigService,
  ) {
    this.intervalMs = config.get<number>(
      'PAYMENT_RECONCILIATION_SWEEP_INTERVAL_MS',
      30_000,
    );
    this.batchSize = config.get<number>(
      'PAYMENT_RECONCILIATION_SWEEP_BATCH_SIZE',
      50,
    );
  }

  onApplicationBootstrap(): void {
    this.timer = setInterval(() => void this.sweep(), this.intervalMs);
    this.logger.log(
      `Barrido de conciliación de pagos cada ${this.intervalMs} ms.`,
    );
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }

  /** Devuelve cuántos trabajos se encolaron en esta pasada. */
  async sweep(): Promise<number> {
    if (this.sweeping) return 0;
    this.sweeping = true;
    let enqueued = 0;
    try {
      const pending = await this.store.findUnresolvedWithoutJob(
        this.reconciliation.pendingStaleSeconds,
        this.batchSize,
      );
      for (const payment of pending) {
        try {
          await this.store.ensureReconciliationJob(payment, randomUUID());
          enqueued += 1;
        } catch {
          this.logger.warn(
            `No se pudo encolar la conciliación del pago ${payment.paymentId}.`,
          );
        }
      }
    } catch {
      this.logger.warn('El barrido de conciliación de pagos falló.');
    } finally {
      this.sweeping = false;
    }
    return enqueued;
  }
}
