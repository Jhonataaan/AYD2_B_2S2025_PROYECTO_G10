import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import type { RoleName } from '@sgo/contracts';
import {
  authHeader,
  bootstrapSecurityApp,
  teardownSecurityApp,
  type SecurityTestContext,
  type SecurityTestUser,
} from './support/security-app.js';

/**
 * SGO2-22 — Finanzas y ADMIN son las únicas puertas a la auditoría fiscal, la
 * conciliación y el panel administrativo de simuladores. Todo lo demás,
 * incluido "sin token", debe rechazarse.
 */
const securityDescribe =
  process.env.RUN_OUTBOX_POSTGRES_E2E === 'true' ? describe : describe.skip;

const NON_FINANCE_ROLES: RoleName[] = [
  'CLIENT',
  'CALL_CENTER',
  'INVENTORY',
  'LOGISTICS',
];
const NON_ADMIN_ROLES: RoleName[] = [
  'CLIENT',
  'CALL_CENTER',
  'INVENTORY',
  'LOGISTICS',
  'FINANCE',
];

securityDescribe('Autorización por rol en rutas sensibles', () => {
  let ctx: SecurityTestContext;
  const usersByRole = new Map<RoleName, SecurityTestUser>();

  beforeAll(async () => {
    ctx = await bootstrapSecurityApp();
    for (const role of [
      'CLIENT',
      'CALL_CENTER',
      'INVENTORY',
      'LOGISTICS',
      'FINANCE',
      'ADMIN',
    ] as RoleName[]) {
      usersByRole.set(role, await ctx.createUser(role));
    }
  }, 60_000);

  afterAll(async () => {
    await teardownSecurityApp(ctx);
  });

  describe.each([
    ['GET', '/finance/payment-reconciliation'],
    ['GET', '/finance/audit/payments'],
  ])('%s %s exige rol financiero', (method, path) => {
    it.each(NON_FINANCE_ROLES)('rechaza el rol %s con 403', async (role) => {
      const user = usersByRole.get(role)!;
      const response = await sendRequest(ctx, method, path, user);
      expect(response.status).toBe(403);
    });

    it('acepta FINANCE y ADMIN', async () => {
      for (const role of ['FINANCE', 'ADMIN'] as RoleName[]) {
        const response = await sendRequest(
          ctx,
          method,
          path,
          usersByRole.get(role)!,
        );
        expect(response.status).toBe(200);
      }
    });

    it('rechaza sin token con 401', async () => {
      const response = await request(ctx.app.getHttpServer())[
        method.toLowerCase() as 'get'
      ](path);
      expect(response.status).toBe(401);
    });
  });

  describe('GET /admin/payklik-simulator/health exige rol ADMIN', () => {
    it.each(NON_ADMIN_ROLES)('rechaza el rol %s con 403', async (role) => {
      const response = await sendRequest(
        ctx,
        'GET',
        '/admin/payklik-simulator/health',
        usersByRole.get(role)!,
      );
      expect(response.status).toBe(403);
    });

    it('rechaza sin token con 401', async () => {
      const response = await request(ctx.app.getHttpServer()).get(
        '/admin/payklik-simulator/health',
      );
      expect(response.status).toBe(401);
    });

    it('acepta ADMIN', async () => {
      const response = await sendRequest(
        ctx,
        'GET',
        '/admin/payklik-simulator/health',
        usersByRole.get('ADMIN')!,
      );
      expect(response.status).toBe(200);
    });
  });

  describe('GET /admin/outbox/metrics exige rol ADMIN', () => {
    it.each([...NON_FINANCE_ROLES, 'FINANCE'] as RoleName[])(
      'rechaza el rol %s con 403',
      async (role) => {
        const response = await sendRequest(
          ctx,
          'GET',
          '/admin/outbox/metrics',
          usersByRole.get(role)!,
        );
        expect(response.status).toBe(403);
      },
    );

    it('acepta ADMIN', async () => {
      const response = await sendRequest(
        ctx,
        'GET',
        '/admin/outbox/metrics',
        usersByRole.get('ADMIN')!,
      );
      expect(response.status).toBe(200);
    });
  });
});

function sendRequest(
  ctx: SecurityTestContext,
  method: string,
  path: string,
  user: SecurityTestUser,
) {
  const agent = request(ctx.app.getHttpServer());
  const [header, value] = authHeader(user);
  switch (method) {
    case 'GET':
      return agent.get(path).set(header, value);
    case 'POST':
      return agent.post(path).set(header, value);
    default:
      throw new Error(`Método no soportado en la suite: ${method}`);
  }
}
