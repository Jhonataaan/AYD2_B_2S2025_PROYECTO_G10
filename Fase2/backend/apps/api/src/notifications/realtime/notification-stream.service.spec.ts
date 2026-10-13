import { HttpException, type MessageEvent } from '@nestjs/common';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NotificationStreamService } from './notification-stream.service.js';

describe('NotificationStreamService', () => {
  let streams: NotificationStreamService;
  beforeEach(() => {
    vi.useFakeTimers();
    streams = new NotificationStreamService();
  });
  afterEach(() => {
    streams.onModuleDestroy();
    vi.useRealTimers();
  });

  it('resincroniza al conectar y no transmite contenido ni identificadores', () => {
    const events: MessageEvent[] = [];
    streams
      .open('cliente-a', Date.now() + 60_000)
      .subscribe((event) => events.push(event));
    expect(events).toEqual([
      { type: 'notifications.resync', data: { version: 1 } },
    ]);
  });

  it('avisa únicamente a las conexiones del propietario', () => {
    const a = vi.fn();
    const b = vi.fn();
    streams.open('cliente-a', Date.now() + 60_000).subscribe(a);
    streams.open('cliente-b', Date.now() + 60_000).subscribe(b);
    a.mockClear();
    b.mockClear();
    streams.notifyUser('cliente-a');
    expect(a).toHaveBeenCalledWith({
      type: 'notifications.changed',
      data: { version: 1 },
    });
    expect(b).not.toHaveBeenCalled();
  });

  it('solicita resincronizar todas las conexiones cuando LISTEN vuelve', () => {
    const a = vi.fn();
    const b = vi.fn();
    streams.open('a', Date.now() + 60_000).subscribe(a);
    streams.open('b', Date.now() + 60_000).subscribe(b);
    a.mockClear();
    b.mockClear();
    streams.resyncAll();
    expect(a).toHaveBeenCalledWith({
      type: 'notifications.resync',
      data: { version: 1 },
    });
    expect(b).toHaveBeenCalledWith({
      type: 'notifications.resync',
      data: { version: 1 },
    });
  });

  it('envía heartbeat y libera timers al desconectar', () => {
    const next = vi.fn();
    const subscription = streams.open('a', Date.now() + 60_000).subscribe(next);
    vi.advanceTimersByTime(15_000);
    expect(next).toHaveBeenLastCalledWith({
      type: 'notifications.heartbeat',
      data: { version: 1 },
    });
    subscription.unsubscribe();
    expect(vi.getTimerCount()).toBe(0);
    next.mockClear();
    streams.notifyUser('a');
    expect(next).not.toHaveBeenCalled();
  });

  it('cierra la conexión cuando vence el access token', () => {
    const complete = vi.fn();
    streams.open('a', Date.now() + 2_000).subscribe({ complete });
    vi.advanceTimersByTime(2_000);
    expect(complete).toHaveBeenCalledOnce();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('limita la duración incluso cuando el token dura más', () => {
    const complete = vi.fn();
    streams.open('a', Date.now() + 3_600_000).subscribe({ complete });
    vi.advanceTimersByTime(300_000);
    expect(complete).toHaveBeenCalledOnce();
  });

  it('rechaza expiraciones inválidas o ya vencidas', () => {
    for (const expiration of [NaN, Infinity, Date.now() - 1]) {
      expect(() => streams.open('a', expiration)).toThrow(HttpException);
    }
  });

  it('limita conexiones por usuario y recupera capacidad al cerrarlas', () => {
    const subscriptions = Array.from({ length: 5 }, () =>
      streams.open('a', Date.now() + 60_000).subscribe(),
    );
    expect(() => streams.open('a', Date.now() + 60_000)).toThrow(HttpException);
    subscriptions[0].unsubscribe();
    expect(() =>
      streams.open('a', Date.now() + 60_000).subscribe(),
    ).not.toThrow();
  });

  it('limita conexiones totales de la réplica', () => {
    for (let i = 0; i < 500; i++)
      streams.open(`cliente-${i}`, Date.now() + 60_000).subscribe();
    expect(() => streams.open('otro', Date.now() + 60_000)).toThrow(
      HttpException,
    );
  });

  it('cierra conexiones y no acepta otras durante el apagado', () => {
    const complete = vi.fn();
    streams.open('a', Date.now() + 60_000).subscribe({ complete });
    streams.onModuleDestroy();
    expect(complete).toHaveBeenCalledOnce();
    expect(vi.getTimerCount()).toBe(0);
    expect(() => streams.open('a', Date.now() + 60_000)).toThrow(HttpException);
  });
});
