import {
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import {
  NOTIFICATION_HISTORY_SIGNAL_CHANNEL,
  NotificationHistoryEntity,
} from '@sgo/notifications';
import { EventEmitter } from 'node:events';
import { DataSource, Repository, type QueryRunner } from 'typeorm';
import { NotificationStreamService } from './notification-stream.service.js';

interface NotificationSignal {
  channel: string;
  payload?: string;
}
interface ListenerSession {
  runner: QueryRunner;
  client: EventEmitter | null;
  onNotification: (signal: NotificationSignal) => void;
  onLost: () => void;
}

/** Cada réplica reserva una conexión de sesión; LISTEN no usa una transacción larga. */
@Injectable()
export class PostgresNotificationListener
  implements OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(PostgresNotificationListener.name);
  private session: ListenerSession | null = null;
  private retryTimer?: ReturnType<typeof setTimeout>;
  private healthTimer?: ReturnType<typeof setInterval>;
  private connectionTask?: Promise<void>;
  private stopped = false;
  private failures = 0;
  private checkingHealth = false;
  private readonly pendingSignals = new Set<string>();

  constructor(
    private readonly dataSource: DataSource,
    @InjectRepository(NotificationHistoryEntity)
    private readonly history: Repository<NotificationHistoryEntity>,
    private readonly streams: NotificationStreamService,
  ) {}

  async onModuleInit(): Promise<void> {
    await this.connect();
  }

  async onModuleDestroy(): Promise<void> {
    this.stopped = true;
    clearTimeout(this.retryTimer);
    clearInterval(this.healthTimer);
    await this.connectionTask;
    await this.releaseSession();
  }

  private connect(): Promise<void> {
    if (this.stopped || this.session) return Promise.resolve();
    if (this.connectionTask) return this.connectionTask;
    this.connectionTask = this.establishSession().finally(() => {
      this.connectionTask = undefined;
    });
    return this.connectionTask;
  }

  private async establishSession(): Promise<void> {
    const runner = this.dataSource.createQueryRunner('master');
    const session: ListenerSession = {
      runner,
      client: null,
      onNotification: (signal) => {
        if (this.session === session && !this.stopped)
          void this.receiveSignal(signal);
      },
      onLost: () => {
        if (this.session === session && !this.stopped) void this.reconnect();
      },
    };
    this.session = session;
    try {
      session.client = (await runner.connect()) as EventEmitter;
      session.client.on('error', session.onLost);
      session.client.on('end', session.onLost);
      session.client.on('notification', session.onNotification);
      if (this.stopped) {
        await this.releaseSession();
        return;
      }
      // Solo afecta la conexión reservada, no las consultas de negocio del pool.
      await runner.query(`SET statement_timeout = '5s'`);
      await runner.query(`LISTEN "${NOTIFICATION_HISTORY_SIGNAL_CHANNEL}"`);
      if (this.stopped || this.session !== session) return;
      this.failures = 0;
      this.healthTimer = setInterval(
        () => void this.checkHealth(session),
        30_000,
      );
      // Cubre los cambios perdidos durante la desconexión y la carrera inicial de LISTEN.
      this.streams.resyncAll();
    } catch {
      this.logger.warn(
        'La escucha de notificaciones no está disponible; se reintentará.',
      );
      if (this.session === session) await this.releaseSession();
      this.scheduleReconnect();
    }
  }

  private async receiveSignal(signal: NotificationSignal): Promise<void> {
    if (
      signal.channel !== NOTIFICATION_HISTORY_SIGNAL_CHANNEL ||
      !signal.payload ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        signal.payload,
      )
    )
      return;
    if (this.pendingSignals.has(signal.payload)) return;
    if (this.pendingSignals.size >= 1_000) {
      this.streams.resyncAll();
      return;
    }
    this.pendingSignals.add(signal.payload);
    try {
      const row = await this.history.findOne({
        where: { id: signal.payload },
        select: { userId: true },
      });
      // El propietario se resuelve en la base; NOTIFY nunca indica el destinatario.
      if (row && !this.stopped) this.streams.notifyUser(row.userId);
    } catch {
      if (!this.stopped) this.streams.resyncAll();
      this.logger.warn(
        'No se pudo resolver una señal; se solicita resincronizar el historial.',
      );
    } finally {
      this.pendingSignals.delete(signal.payload);
    }
  }

  private async checkHealth(session: ListenerSession): Promise<void> {
    if (this.stopped || this.checkingHealth || this.session !== session) return;
    this.checkingHealth = true;
    try {
      await session.runner.query('SELECT 1');
    } catch {
      if (this.session === session) await this.reconnect();
    } finally {
      this.checkingHealth = false;
    }
  }

  private async reconnect(): Promise<void> {
    await this.releaseSession();
    this.scheduleReconnect();
  }

  private scheduleReconnect(): void {
    if (this.stopped || this.retryTimer) return;
    const base = Math.min(30_000, 1_000 * 2 ** Math.min(this.failures++, 5));
    const delay = Math.round(base * (0.8 + Math.random() * 0.2));
    this.retryTimer = setTimeout(() => {
      this.retryTimer = undefined;
      void this.connect();
    }, delay);
    this.retryTimer.unref();
  }

  private async releaseSession(): Promise<void> {
    const session = this.session;
    if (!session) return;
    this.session = null;
    clearInterval(this.healthTimer);
    try {
      if (session.client && !session.runner.isReleased) {
        try {
          await session.runner.query(
            `UNLISTEN "${NOTIFICATION_HISTORY_SIGNAL_CHANNEL}"`,
          );
          await session.runner.query('RESET statement_timeout');
        } catch {
          /* La conexión rota igualmente debe liberarse. */
        }
      }
      await session.runner.release();
    } catch {
      this.logger.warn(
        'No se pudo liberar normalmente la conexión de escucha.',
      );
    } finally {
      session.client?.removeListener('notification', session.onNotification);
      session.client?.removeListener('error', session.onLost);
      session.client?.removeListener('end', session.onLost);
    }
  }
}
