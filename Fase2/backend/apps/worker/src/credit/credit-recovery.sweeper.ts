import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnModuleDestroy,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'node:crypto';
import {
  CREDIT_APPLICATION_PORT,
  type CreditApplicationPort,
} from '@sgo/contracts';
import { CreditStore } from '@sgo/credit';

/**
 * Recupera pedidos que quedaron en CREDIT_PENDING sin solicitud (por ejemplo,
 * la API cayó entre confirmar el pedido y registrar el crédito). Crear la
 * solicitud es idempotente por orden, así que el barrido nunca duplica.
 */
@Injectable()
export class CreditRecoverySweeper
  implements OnApplicationBootstrap, OnModuleDestroy
{
  private readonly logger = new Logger(CreditRecoverySweeper.name);
  private readonly intervalMs: number;
  private readonly orphanAfterSeconds: number;
  private readonly batchSize: number;
  private timer?: NodeJS.Timeout;
  private sweeping = false;

  constructor(
    private readonly store: CreditStore,
    @Inject(CREDIT_APPLICATION_PORT)
    private readonly applications: CreditApplicationPort,
    config: ConfigService,
  ) {
    this.intervalMs = Number(
      config.get('CREDIT_RECOVERY_SWEEP_INTERVAL_MS', 60_000),
    );
    this.orphanAfterSeconds = Number(
      config.get('CREDIT_ORPHAN_ORDER_SECONDS', 120),
    );
    this.batchSize = Number(config.get('CREDIT_RECOVERY_BATCH_SIZE', 25));
  }

  onApplicationBootstrap(): void {
    this.timer = setInterval(() => void this.sweep(), this.intervalMs);
    this.logger.log(
      `Barrido de solicitudes de crédito pendientes cada ${this.intervalMs} ms.`,
    );
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }

  /** Devuelve cuántas solicitudes se recuperaron en esta pasada. */
  async sweep(): Promise<number> {
    if (this.sweeping) return 0;
    this.sweeping = true;
    let recovered = 0;
    try {
      const orders = await this.store.findOrdersAwaitingApplication(
        this.orphanAfterSeconds,
        this.batchSize,
      );
      for (const order of orders) {
        try {
          await this.applications.createApplication({
            orderId: order.orderId,
            customerId: order.customerId,
            amount: { amountMinor: order.amountMinor, currency: order.currency },
            context: {
              correlationId: randomUUID(),
              idempotencyKey: `credit-recovery:${order.orderId}`,
            },
          });
          recovered += 1;
        } catch {
          this.logger.warn(
            `No se pudo recuperar la solicitud de crédito del pedido ${order.orderId}.`,
          );
        }
      }
    } catch {
      this.logger.warn('El barrido de solicitudes de crédito falló.');
    } finally {
      this.sweeping = false;
    }
    return recovered;
  }
}
