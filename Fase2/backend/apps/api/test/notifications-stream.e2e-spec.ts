import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  bootstrapSecurityApp,
  teardownSecurityApp,
  type SecurityTestContext,
  type SecurityTestUser,
} from './security/support/security-app.js';

const postgresDescribe =
  process.env.RUN_OUTBOX_POSTGRES_E2E === 'true' ? describe : describe.skip;

interface StreamObserver {
  events: string[];
  close(): Promise<void>;
}

async function observe(
  app: INestApplication,
  token: string,
  lastEventId?: string,
): Promise<StreamObserver> {
  const controller = new AbortController();
  const response = await fetch(
    `${await app.getUrl()}/account/notifications/stream`,
    {
      headers: {
        Authorization: `Bearer ${token}`,
        ...(lastEventId ? { 'Last-Event-ID': lastEventId } : {}),
      },
      signal: controller.signal,
    },
  );
  expect(response.status).toBe(200);
  expect(response.headers.get('content-type')).toContain('text/event-stream');
  expect(response.headers.get('x-accel-buffering')).toBe('no');
  const reader = response.body!.getReader();
  const events: string[] = [];
  const decoder = new TextDecoder();
  let buffer = '';
  const reading = (async () => {
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder
          .decode(value, { stream: true })
          .replace(/\r\n/g, '\n');
        let boundary: number;
        while ((boundary = buffer.indexOf('\n\n')) >= 0) {
          const frame = buffer.slice(0, boundary);
          buffer = buffer.slice(boundary + 2);
          if (frame.includes('event:')) events.push(frame);
        }
      }
    } catch (error) {
      if (!controller.signal.aborted) throw error;
    }
  })();
  // Mantener un handler desde el inicio evita rechazos sin manejar al cerrar sockets.
  let failure: unknown;
  const settled = reading.catch((error) => {
    failure = error;
  });
  return {
    events,
    async close() {
      controller.abort();
      await reader.cancel().catch(() => undefined);
      await settled;
      if (failure) throw failure;
    },
  };
}

const count = (stream: StreamObserver, type: string) =>
  stream.events.filter((event) => event.includes(`event: ${type}`)).length;
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

postgresDescribe('SSE y señales PostgreSQL entre dos réplicas API', () => {
  let replicaA: SecurityTestContext;
  let replicaB: SecurityTestContext;
  let userA: SecurityTestUser;
  let userB: SecurityTestUser;
  let streamA: StreamObserver;
  let streamAOnB: StreamObserver;
  let streamB: StreamObserver;
  const historyIds: string[] = [];
  const observers: StreamObserver[] = [];

  beforeAll(async () => {
    replicaA = await bootstrapSecurityApp();
    replicaB = await bootstrapSecurityApp();
    await replicaA.app.listen(0, '127.0.0.1');
    await replicaB.app.listen(0, '127.0.0.1');
    userA = await replicaA.createUser('CLIENT');
    userB = await replicaA.createUser('CLIENT');
    streamA = await observe(replicaA.app, userA.token);
    observers.push(streamA);
    streamAOnB = await observe(replicaB.app, userA.token);
    observers.push(streamAOnB);
    streamB = await observe(replicaB.app, userB.token);
    observers.push(streamB);
    await vi.waitFor(() => {
      expect(count(streamA, 'notifications.resync')).toBe(1);
      expect(count(streamAOnB, 'notifications.resync')).toBe(1);
      expect(count(streamB, 'notifications.resync')).toBe(1);
    });
  }, 90_000);

  afterAll(async () => {
    await Promise.all(observers.map((observer) => observer.close()));
    if (replicaA) {
      await replicaA.dataSource.query(
        `DELETE FROM "notifications"."notification_history" WHERE "id" = ANY($1::uuid[])`,
        [historyIds],
      );
    }
    if (replicaB) await teardownSecurityApp(replicaB);
    if (replicaA) await teardownSecurityApp(replicaA);
  });

  function insertHistory(
    executor: Pick<SecurityTestContext['dataSource'], 'query'>,
    id: string,
  ) {
    historyIds.push(id);
    return executor.query(
      `INSERT INTO "notifications"."notification_history"
      ("id", "user_id", "deduplication_key", "event_type", "channel", "status", "payload_version")
      VALUES ($1, $2, $3, 'CREDIT_APPROVED', 'EMAIL', 'PENDING', 1)`,
      [id, userA.id, `stream-test:${id}`],
    );
  }

  it('no avisa antes del commit; después avisa a ambas réplicas sin filtrar al otro usuario', async () => {
    const runner = replicaA.dataSource.createQueryRunner();
    await runner.connect();
    await runner.startTransaction();
    try {
      const baselineA = count(streamA, 'notifications.changed');
      const baselineOnB = count(streamAOnB, 'notifications.changed');
      const baselineB = count(streamB, 'notifications.changed');
      await insertHistory(runner, randomUUID());
      await pause(200);
      expect(count(streamA, 'notifications.changed')).toBe(baselineA);
      expect(count(streamAOnB, 'notifications.changed')).toBe(baselineOnB);
      await runner.commitTransaction();
      await vi.waitFor(
        () => {
          expect(count(streamA, 'notifications.changed')).toBe(baselineA + 1);
          expect(count(streamAOnB, 'notifications.changed')).toBe(
            baselineOnB + 1,
          );
        },
        { timeout: 5_000 },
      );
      expect(count(streamB, 'notifications.changed')).toBe(baselineB);
      for (const stream of [streamA, streamAOnB]) {
        expect(stream.events.join()).not.toContain(userA.id);
        expect(stream.events.join()).not.toContain('CREDIT_APPROVED');
      }
    } finally {
      if (runner.isTransactionActive) await runner.rollbackTransaction();
      await runner.release();
    }
  });

  it('rollback no publica una señal ni conserva una fila', async () => {
    const runner = replicaA.dataSource.createQueryRunner();
    const baseline = count(streamA, 'notifications.changed');
    const id = randomUUID();
    await runner.connect();
    await runner.startTransaction();
    try {
      await insertHistory(runner, id);
      await runner.rollbackTransaction();
    } finally {
      await runner.release();
    }
    await pause(200);
    expect(count(streamA, 'notifications.changed')).toBe(baseline);
    expect(
      await replicaA.dataSource.query(
        `SELECT "id" FROM "notifications"."notification_history" WHERE "id" = $1`,
        [id],
      ),
    ).toEqual([]);
  });

  it('las actualizaciones del historial también notifican y un UPDATE sin cambio no notifica', async () => {
    const baseline = count(streamA, 'notifications.changed');
    const id = historyIds[0];
    await replicaA.dataSource.query(
      `UPDATE "notifications"."notification_history" SET "status" = 'SENT' WHERE "id" = $1`,
      [id],
    );
    await vi.waitFor(() =>
      expect(count(streamA, 'notifications.changed')).toBe(baseline + 1),
    );
    await replicaA.dataSource.query(
      `UPDATE "notifications"."notification_history" SET "status" = 'SENT' WHERE "id" = $1`,
      [id],
    );
    await pause(200);
    expect(count(streamA, 'notifications.changed')).toBe(baseline + 1);
  });

  it('reconecta LISTEN, resincroniza y vuelve a recibir cambios', async () => {
    const beforeResync =
      count(streamA, 'notifications.resync') +
      count(streamAOnB, 'notifications.resync');
    const sessions: Array<{ pid: number }> = await replicaA.dataSource.query(
      `SELECT pid FROM pg_stat_activity
      WHERE datname = current_database() AND query = $1 LIMIT 1`,
      ['LISTEN "sgo_notification_history_changed"'],
    );
    expect(sessions).toHaveLength(1);
    await replicaA.dataSource.query('SELECT pg_terminate_backend($1)', [
      sessions[0].pid,
    ]);
    const id = randomUUID();
    await insertHistory(replicaA.dataSource, id);
    await vi.waitFor(
      () =>
        expect(
          count(streamA, 'notifications.resync') +
            count(streamAOnB, 'notifications.resync'),
        ).toBeGreaterThan(beforeResync),
      { timeout: 8_000 },
    );
    const history = await request(replicaB.app.getHttpServer())
      .get('/account/notifications')
      .set('Authorization', `Bearer ${userA.token}`);
    expect(history.status).toBe(200);
    expect(history.body.items).toContainEqual(
      expect.objectContaining({ id, eventType: 'CREDIT_APPROVED' }),
    );
    const baselineA = count(streamA, 'notifications.changed');
    const baselineB = count(streamAOnB, 'notifications.changed');
    await insertHistory(replicaA.dataSource, randomUUID());
    await vi.waitFor(
      () => {
        expect(count(streamA, 'notifications.changed')).toBeGreaterThan(
          baselineA,
        );
        expect(count(streamAOnB, 'notifications.changed')).toBeGreaterThan(
          baselineB,
        );
      },
      { timeout: 5_000 },
    );
  });

  it('cada conexión nueva recibe resincronización, no reproducción ficticia con Last-Event-ID', async () => {
    const reconnected = await observe(replicaA.app, userA.token, '999999');
    observers.push(reconnected);
    await vi.waitFor(() =>
      expect(count(reconnected, 'notifications.resync')).toBe(1),
    );
    // Nest asigna IDs locales al stream; el backend no los usa como cursor durable.
    expect(count(reconnected, 'notifications.changed')).toBe(0);
    await reconnected.close();
    observers.splice(observers.indexOf(reconnected), 1);
  });

  it('rechaza acceso anónimo, roles ajenos y JWT expirado antes de abrir el stream', async () => {
    const admin = await replicaA.createUser('ADMIN');
    const jwt = replicaA.app.get(JwtService);
    const expired = await jwt.signAsync(
      { sub: userA.id, roles: ['CLIENT'], tokenType: 'access' },
      { expiresIn: -1 },
    );
    expect(
      (
        await request(replicaA.app.getHttpServer()).get(
          '/account/notifications/stream',
        )
      ).status,
    ).toBe(401);
    expect(
      (
        await request(replicaA.app.getHttpServer())
          .get('/account/notifications/stream')
          .set('Authorization', `Bearer ${admin.token}`)
      ).status,
    ).toBe(403);
    expect(
      (
        await request(replicaA.app.getHttpServer())
          .get('/account/notifications/stream')
          .set('Authorization', `Bearer ${expired}`)
      ).status,
    ).toBe(401);
  });
});
