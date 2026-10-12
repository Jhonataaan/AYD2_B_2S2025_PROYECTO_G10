import {
  HttpException,
  HttpStatus,
  Injectable,
  type MessageEvent,
  type OnModuleDestroy,
  UnauthorizedException,
} from '@nestjs/common';
import { NOTIFICATION_STREAM_EVENTS } from '@sgo/notifications';
import { Observable, type Subscriber } from 'rxjs';

const MAX_STREAMS_PER_USER = 5;
const MAX_STREAMS_PER_REPLICA = 500;
const MAX_STREAM_DURATION_MS = 5 * 60_000;
const HEARTBEAT_MS = 15_000;

/** Mantiene solo conexiones vivas; la fuente durable sigue siendo PostgreSQL. */
@Injectable()
export class NotificationStreamService implements OnModuleDestroy {
  private readonly clients = new Map<string, Set<Subscriber<MessageEvent>>>();
  private connectionCount = 0;
  private stopped = false;

  open(userId: string, tokenExpiresAt: number): Observable<MessageEvent> {
    const duration = Math.min(
      tokenExpiresAt - Date.now(),
      MAX_STREAM_DURATION_MS,
    );
    if (
      !Number.isFinite(tokenExpiresAt) ||
      !Number.isFinite(duration) ||
      duration <= 0
    ) {
      throw new UnauthorizedException('El access token expiró.');
    }
    if (this.stopped) {
      throw new HttpException(
        'El stream no está disponible.',
        HttpStatus.SERVICE_UNAVAILABLE,
      );
    }
    this.ensureCapacity(userId);

    return new Observable<MessageEvent>((subscriber) => {
      this.ensureCapacity(userId);
      if (this.stopped) {
        subscriber.complete();
        return;
      }
      const connections =
        this.clients.get(userId) ?? new Set<Subscriber<MessageEvent>>();
      connections.add(subscriber);
      this.clients.set(userId, connections);
      this.connectionCount += 1;

      const heartbeat = setInterval(() => {
        subscriber.next(this.signal(NOTIFICATION_STREAM_EVENTS.heartbeat));
      }, HEARTBEAT_MS);
      const expiry = setTimeout(
        () => subscriber.complete(),
        Math.max(
          0,
          Math.min(tokenExpiresAt - Date.now(), MAX_STREAM_DURATION_MS),
        ),
      );

      // La conexión ya está registrada cuando se pide consultar el historial.
      subscriber.next(this.signal(NOTIFICATION_STREAM_EVENTS.resync));
      return () => {
        clearInterval(heartbeat);
        clearTimeout(expiry);
        connections.delete(subscriber);
        this.connectionCount -= 1;
        if (connections.size === 0) this.clients.delete(userId);
      };
    });
  }

  notifyUser(userId: string): void {
    for (const client of this.clients.get(userId) ?? []) {
      client.next(this.signal(NOTIFICATION_STREAM_EVENTS.changed));
    }
  }

  resyncAll(): void {
    for (const clients of this.clients.values()) {
      for (const client of clients)
        client.next(this.signal(NOTIFICATION_STREAM_EVENTS.resync));
    }
  }

  onModuleDestroy(): void {
    this.stopped = true;
    for (const connections of this.clients.values()) {
      for (const client of connections) client.complete();
    }
    this.clients.clear();
  }

  private ensureCapacity(userId: string): void {
    if (
      this.connectionCount >= MAX_STREAMS_PER_REPLICA ||
      (this.clients.get(userId)?.size ?? 0) >= MAX_STREAMS_PER_USER
    ) {
      throw new HttpException(
        'Se alcanzó el límite de conexiones de notificaciones.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
  }

  private signal(type: string): MessageEvent {
    // Sin identificadores de usuario, contenido del mensaje ni cursores ficticios.
    return { type, data: { version: 1 } };
  }
}
