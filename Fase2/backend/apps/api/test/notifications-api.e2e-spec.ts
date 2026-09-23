import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  authHeader,
  bootstrapSecurityApp,
  teardownSecurityApp,
  type SecurityTestContext,
  type SecurityTestUser,
} from './security/support/security-app.js';

const apiDescribe =
  process.env.RUN_OUTBOX_POSTGRES_E2E === 'true' ? describe : describe.skip;

apiDescribe('API de historial y preferencias de notificaciones', () => {
  let context: SecurityTestContext;
  let clientA: SecurityTestUser;
  let clientB: SecurityTestUser;

  beforeAll(async () => {
    context = await bootstrapSecurityApp();
    clientA = await context.createUser('CLIENT');
    clientB = await context.createUser('CLIENT');

    await context.dataSource.query(
      `INSERT INTO "notifications"."notification_history"
        ("id", "user_id", "order_id", "outbox_job_id", "deduplication_key",
         "event_type", "channel", "status", "payload_version", "attempt_count",
         "sanitized_error_code", "correlation_id", "sent_at")
       VALUES ($1, $2, NULL, NULL, $3, 'ORDER_STATUS_CHANGED', 'EMAIL', 'SENT', 1, 1, NULL, $4, now()),
              ($5, $6, NULL, NULL, $7, 'ORDER_STATUS_CHANGED', 'EMAIL', 'FAILED', 1, 1,
               'PROVIDER_UNAVAILABLE', $8, NULL)`,
      [
        randomUUID(),
        clientA.id,
        `notification-api-a-${randomUUID()}`,
        randomUUID(),
        randomUUID(),
        clientB.id,
        `notification-api-b-${randomUUID()}`,
        randomUUID(),
      ],
    );
  }, 60_000);

  afterAll(async () => {
    await teardownSecurityApp(context);
  });

  it('devuelve historial filtrado y aislado por usuario autenticado', async () => {
    const own = await request(context.app.getHttpServer())
      .get('/account/notifications')
      .query({ channel: 'EMAIL', status: 'SENT', limit: 10 })
      .set(...authHeader(clientA));

    expect(own.status).toBe(200);
    expect(own.body).toMatchObject({
      total: 1,
      page: 1,
      limit: 10,
      items: [
        expect.objectContaining({
          eventType: 'ORDER_STATUS_CHANGED',
          channel: 'EMAIL',
          status: 'SENT',
          attemptCount: 1,
        }),
      ],
    });
    expect(own.body.items[0]).not.toHaveProperty('recipient');
    expect(own.body.items[0]).not.toHaveProperty('payload');

    const other = await request(context.app.getHttpServer())
      .get('/account/notifications')
      .set(...authHeader(clientB));
    expect(other.status).toBe(200);
    expect(other.body.total).toBe(1);
    expect(other.body.items[0].status).toBe('FAILED');
  });

  it('consulta y actualiza preferencias sin exponer preferencias ajenas', async () => {
    const defaults = await request(context.app.getHttpServer())
      .get('/account/notifications/preferences')
      .set(...authHeader(clientA));
    expect(defaults.status).toBe(200);
    expect(defaults.body).toMatchObject({
      email: true,
      sms: false,
      push: false,
      updatedAt: null,
    });

    const updated = await request(context.app.getHttpServer())
      .put('/account/notifications/preferences')
      .set(...authHeader(clientA))
      .send({ email: false, sms: true, push: true });
    expect(updated.status).toBe(200);
    expect(updated.body).toMatchObject({
      email: false,
      sms: true,
      push: true,
    });
    expect(updated.body.updatedAt).toEqual(expect.any(String));

    const otherDefaults = await request(context.app.getHttpServer())
      .get('/account/notifications/preferences')
      .set(...authHeader(clientB));
    expect(otherDefaults.body).toMatchObject({
      email: true,
      sms: false,
      push: false,
    });
  });

  it('rechaza el acceso anónimo al historial y preferencias', async () => {
    const history = await request(context.app.getHttpServer()).get(
      '/account/notifications',
    );
    const preferences = await request(context.app.getHttpServer()).get(
      '/account/notifications/preferences',
    );

    expect(history.status).toBe(401);
    expect(preferences.status).toBe(401);
  });
});
