import { existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import request from 'supertest';
import { PasswordHasher } from '@sgo/security';
import { IdentityRepository } from '../src/auth/infrastructure/persistence/identity.repository.js';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  createCreditNotificationContext,
  type CreditNotificationContext,
} from './notifications/support/credit-notification.context.js';

const liveDescribe =
  process.env.CREDIT_BROWSER_BRIDGE_DIR === '/bridge'
    ? describe
    : describe.skip;

/** Puente de sincronización solo para pruebas; no agrega endpoints de negocio artificiales. */
liveDescribe('Crédito real y navegador conectado por SSE', () => {
  let context: CreditNotificationContext;
  beforeAll(async () => {
    context = await createCreditNotificationContext(3017);
    await context.resetProviders();
  }, 90_000);
  afterAll(async () => {
    if (!existsSync('/bridge/fixture.json'))
      writeFileSync(
        '/bridge/backend-error',
        'Falló la preparación de las credenciales de prueba.',
      );
    if (context) await context.close();
  });

  it('procesa ambas decisiones después de que los clientes observen el historial vacío', async () => {
    const approved = await context.createFixture(true);
    const rejected = await context.createFixture(false);
    const account = await context.api.app
      .get(IdentityRepository)
      .findAccountByIdentifier(approved.user.email);
    expect(account?.isActive).toBe(true);
    expect(account?.roles).toContain('CLIENT');
    expect(
      await context.api.app
        .get(PasswordHasher)
        .verify(account!.passwordHash, 'Sup3rSecreta!'),
    ).toBe(true);
    const login = await request(context.api.app.getHttpServer())
      .post('/auth/login')
      .send({ identifier: approved.user.email, password: 'Sup3rSecreta!' });
    expect(login.status).toBe(200);
    writeFileSync(
      '/bridge/fixture.json',
      JSON.stringify({
        approved: { email: approved.user.email },
        rejected: { email: rejected.user.email },
        password: 'Sup3rSecreta!',
      }),
    );
    await vi.waitFor(
      () => {
        expect(
          existsSync(join('/bridge', 'browser-ready')) ||
            existsSync(join('/bridge', 'browser-done')),
        ).toBe(true);
      },
      { timeout: 90_000 },
    );
    expect(existsSync(join('/bridge', 'browser-ready'))).toBe(true);
    expect(await context.dispatcher.processBatch()).toBe(2);
    expect(await context.dispatcher.processBatch()).toBe(2);
    expect(await context.historyFor(approved.orderId)).toEqual([
      expect.objectContaining({ eventType: 'CREDIT_APPROVED', status: 'SENT' }),
    ]);
    expect(await context.historyFor(rejected.orderId)).toEqual([
      expect.objectContaining({ eventType: 'CREDIT_REJECTED', status: 'SENT' }),
    ]);
    expect((await context.providerMessages()).meta.total).toBe(2);
    await vi.waitFor(
      () => expect(existsSync(join('/bridge', 'browser-done'))).toBe(true),
      { timeout: 90_000 },
    );
  }, 180_000);
});
