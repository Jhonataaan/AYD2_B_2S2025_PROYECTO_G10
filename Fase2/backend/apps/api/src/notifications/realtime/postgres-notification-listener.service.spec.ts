import { EventEmitter } from 'node:events';
import type { DataSource, QueryRunner, Repository } from 'typeorm';
import {
  NOTIFICATION_HISTORY_SIGNAL_CHANNEL,
  type NotificationHistoryEntity,
} from '@sgo/notifications';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PostgresNotificationListener } from './postgres-notification-listener.service.js';
import type { NotificationStreamService } from './notification-stream.service.js';

describe('PostgresNotificationListener', () => {
  const id = '00000000-0000-4000-8000-000000000001';
  let listener: PostgresNotificationListener;
  let client: EventEmitter;
  let query: ReturnType<typeof vi.fn>;
  let release: ReturnType<typeof vi.fn>;
  let connect: ReturnType<typeof vi.fn>;
  let findOne: ReturnType<typeof vi.fn>;
  let notifyUser: ReturnType<typeof vi.fn>;
  let resyncAll: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(Math, 'random').mockReturnValue(1);
    client = new EventEmitter();
    query = vi.fn().mockResolvedValue([]);
    release = vi.fn().mockResolvedValue(undefined);
    connect = vi.fn().mockResolvedValue(client);
    findOne = vi.fn().mockResolvedValue({ userId: 'propietario' });
    notifyUser = vi.fn();
    resyncAll = vi.fn();
    const createQueryRunner = vi.fn(
      () =>
        ({
          connect,
          query,
          release,
          isReleased: false,
        }) as unknown as QueryRunner,
    );
    listener = new PostgresNotificationListener(
      { createQueryRunner } as unknown as DataSource,
      { findOne } as unknown as Repository<NotificationHistoryEntity>,
      { notifyUser, resyncAll } as unknown as NotificationStreamService,
    );
  });
  afterEach(async () => {
    await listener.onModuleDestroy();
    vi.restoreAllMocks();
    vi.useRealTimers();
  });
  const emit = () =>
    client.emit('notification', {
      channel: NOTIFICATION_HISTORY_SIGNAL_CHANNEL,
      payload: id,
    });

  it('escucha fuera de una transacción y resincroniza tras conectarse', async () => {
    await listener.onModuleInit();
    expect(query).toHaveBeenCalledWith(
      `LISTEN "${NOTIFICATION_HISTORY_SIGNAL_CHANNEL}"`,
    );
    expect(query).not.toHaveBeenCalledWith('BEGIN');
    expect(resyncAll).toHaveBeenCalledOnce();
  });

  it('resuelve el propietario usando TypeORM y no publica el identificador', async () => {
    await listener.onModuleInit();
    emit();
    await vi.advanceTimersByTimeAsync(0);
    expect(findOne).toHaveBeenCalledWith({
      where: { id },
      select: { userId: true },
    });
    expect(notifyUser).toHaveBeenCalledWith('propietario');
  });

  it('ignora canales ajenos y payloads que no son identificadores', async () => {
    await listener.onModuleInit();
    client.emit('notification', { channel: 'otro', payload: id });
    client.emit('notification', {
      channel: NOTIFICATION_HISTORY_SIGNAL_CHANNEL,
      payload: '{"userId":"otro"}',
    });
    await vi.advanceTimersByTimeAsync(0);
    expect(findOne).not.toHaveBeenCalled();
  });

  it('no envía señales de filas que ya no existen', async () => {
    findOne.mockResolvedValue(null);
    await listener.onModuleInit();
    emit();
    await vi.advanceTimersByTimeAsync(0);
    expect(notifyUser).not.toHaveBeenCalled();
  });

  it('agrupa señales repetidas mientras consulta la misma fila', async () => {
    await listener.onModuleInit();
    emit();
    emit();
    await vi.advanceTimersByTimeAsync(0);
    expect(findOne).toHaveBeenCalledOnce();
  });

  it('reconecta ante error y pide recuperar el estado durable', async () => {
    await listener.onModuleInit();
    client.emit('error', new Error('conexion perdida'));
    await vi.advanceTimersByTimeAsync(1_000);
    expect(connect).toHaveBeenCalledTimes(2);
    expect(resyncAll).toHaveBeenCalledTimes(2);
    expect(client.listenerCount('notification')).toBe(1);
  });

  it('reintenta una conexión inicial fallida sin detener la API', async () => {
    connect.mockRejectedValueOnce(new Error('base no disponible'));
    await listener.onModuleInit();
    await vi.advanceTimersByTimeAsync(1_000);
    expect(connect).toHaveBeenCalledTimes(2);
    expect(resyncAll).toHaveBeenCalledOnce();
  });

  it('pide resincronizar si falla resolver el propietario', async () => {
    findOne.mockRejectedValue(new Error('consulta interrumpida'));
    await listener.onModuleInit();
    resyncAll.mockClear();
    emit();
    await vi.advanceTimersByTimeAsync(0);
    expect(resyncAll).toHaveBeenCalledOnce();
    expect(notifyUser).not.toHaveBeenCalled();
  });

  it('detecta una conexión silenciosamente rota mediante heartbeat', async () => {
    await listener.onModuleInit();
    query.mockImplementation(async (sql: string) => {
      if (sql === 'SELECT 1') throw new Error('conexion rota');
      return [];
    });
    await vi.advanceTimersByTimeAsync(31_000);
    expect(connect).toHaveBeenCalledTimes(2);
  });

  it('limpia escucha, timers y configuración de sesión al apagarse', async () => {
    await listener.onModuleInit();
    await listener.onModuleDestroy();
    expect(query).toHaveBeenCalledWith(
      `UNLISTEN "${NOTIFICATION_HISTORY_SIGNAL_CHANNEL}"`,
    );
    expect(query).toHaveBeenCalledWith('RESET statement_timeout');
    expect(release).toHaveBeenCalledOnce();
    expect(client.listenerCount('notification')).toBe(0);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('cancela el reintento cuando la API se apaga', async () => {
    connect.mockRejectedValue(new Error('base no disponible'));
    await listener.onModuleInit();
    await listener.onModuleDestroy();
    await vi.advanceTimersByTimeAsync(30_000);
    expect(connect).toHaveBeenCalledOnce();
  });
});
