import {
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnModuleDestroy,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ReservationsStore } from '@sgo/reservations';

/**
 * Barrido idempotente de reservas de inventario vencidas: cada pasada libera
 * "reserved" de los ítems de toda reserva ACTIVE cuyo expires_at ya pasó y la
 * marca EXPIRED. Sigue el mismo patrón que PaymentReconciliationSweeper.
 */
@Injectable()
export class ReservationExpirationSweeper
  implements OnApplicationBootstrap, OnModuleDestroy
{
  private readonly logger = new Logger(ReservationExpirationSweeper.name);
  private readonly intervalMs: number;
  private readonly batchSize: number;
  private timer?: NodeJS.Timeout;
  private sweeping = false;

  constructor(
    private readonly store: ReservationsStore,
    config: ConfigService,
  ) {
    this.intervalMs = config.get<number>(
      'RESERVATION_EXPIRATION_SWEEP_INTERVAL_MS',
      15_000,
    );
    this.batchSize = config.get<number>(
      'RESERVATION_EXPIRATION_SWEEP_BATCH_SIZE',
      100,
    );
  }

  onApplicationBootstrap(): void {
    this.timer = setInterval(() => void this.sweep(), this.intervalMs);
    this.logger.log(
      `Barrido de expiración de reservas cada ${this.intervalMs} ms.`,
    );
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }

  /** Devuelve cuántas reservas se expiraron en esta pasada. */
  async sweep(): Promise<number> {
    if (this.sweeping) return 0;
    this.sweeping = true;
    try {
      return await this.store.expireDueReservations(this.batchSize);
    } catch {
      this.logger.warn('El barrido de expiración de reservas falló.');
      return 0;
    } finally {
      this.sweeping = false;
    }
  }
}
