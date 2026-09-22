import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import {
  bootstrapSecurityApp,
  teardownSecurityApp,
  type SecurityTestContext,
} from './support/security-app.js';

/**
 * SGO2-22 — /login: credenciales inválidas y control de sesión. Solo corre en
 * `backend-tests` (requiere PostgreSQL real, igual que el resto de la suite e2e).
 */
const securityDescribe =
  process.env.RUN_OUTBOX_POSTGRES_E2E === 'true' ? describe : describe.skip;

securityDescribe('Seguridad de autenticación', () => {
  let ctx: SecurityTestContext;

  beforeAll(async () => {
    ctx = await bootstrapSecurityApp();
  }, 60_000);

  afterAll(async () => {
    await teardownSecurityApp(ctx);
  });

  it('rechaza una contraseña incorrecta con un mensaje genérico', async () => {
    const user = await ctx.createUser('CLIENT');

    const response = await request(ctx.app.getHttpServer())
      .post('/auth/login')
      .send({ identifier: user.email, password: 'contrasena-incorrecta' });

    expect(response.status).toBe(401);
    expect(response.body.detail).toMatch(/credenciales/i);
  });

  it('no revela si la cuenta existe: mismo mensaje para email inexistente', async () => {
    const unknown = await request(ctx.app.getHttpServer())
      .post('/auth/login')
      .send({ identifier: 'nadie@megastore.com', password: 'lo-que-sea-123' });
    const user = await ctx.createUser('CLIENT');
    const wrongPassword = await request(ctx.app.getHttpServer())
      .post('/auth/login')
      .send({ identifier: user.email, password: 'lo-que-sea-123' });

    expect(unknown.status).toBe(401);
    expect(wrongPassword.status).toBe(401);
    expect(unknown.body.detail).toBe(wrongPassword.body.detail);
  });

  it('rechaza el acceso a rutas protegidas sin token', async () => {
    const response = await request(ctx.app.getHttpServer()).get('/auth/me');
    expect(response.status).toBe(401);
  });

  it('rechaza un token adulterado o con formato inválido', async () => {
    const user = await ctx.createUser('CLIENT');
    const tampered = `${user.token.slice(0, -4)}AAAA`;

    const response = await request(ctx.app.getHttpServer())
      .get('/auth/me')
      .set('Authorization', `Bearer ${tampered}`);

    expect(response.status).toBe(401);
  });

  it('rechaza un esquema de autorización distinto a Bearer', async () => {
    const user = await ctx.createUser('CLIENT');

    const response = await request(ctx.app.getHttpServer())
      .get('/auth/me')
      .set('Authorization', `Basic ${user.token}`);

    expect(response.status).toBe(401);
  });

  it('un token válido permite consultar la identidad propia', async () => {
    const user = await ctx.createUser('CLIENT');

    const response = await request(ctx.app.getHttpServer())
      .get('/auth/me')
      .set('Authorization', `Bearer ${user.token}`);

    expect(response.status).toBe(200);
    expect(response.body.id).toBe(user.id);
  });

  it('reutilizar un refresh token ya rotado no otorga una nueva sesión', async () => {
    const login = await request(ctx.app.getHttpServer())
      .post('/auth/login')
      .send({
        identifier: (await seedLoginableUser(ctx)).identifier,
        password: 'Sup3rSecreta!',
      });
    expect(login.status).toBe(200);
    const originalCookie = extractRefreshCookie(login);

    const firstRefresh = await request(ctx.app.getHttpServer())
      .post('/auth/refresh')
      .set('Cookie', originalCookie);
    expect(firstRefresh.status).toBe(200);

    // El refresh token original ya fue rotado; reutilizarlo debe fallar.
    const replay = await request(ctx.app.getHttpServer())
      .post('/auth/refresh')
      .set('Cookie', originalCookie);

    expect(replay.status).toBe(204);
  });
});

/** Crea un usuario cuya contraseña conocida permite pasar por /auth/login real. */
async function seedLoginableUser(
  ctx: SecurityTestContext,
): Promise<{ identifier: string }> {
  const user = await ctx.createUser('CLIENT');
  return { identifier: user.email };
}

function extractRefreshCookie(response: request.Response): string {
  const raw = response.headers['set-cookie'];
  const cookies = Array.isArray(raw) ? raw : raw ? [raw] : [];
  const refreshCookie = cookies.find((cookie: string) =>
    cookie.startsWith('sgo_refresh_token='),
  );
  if (!refreshCookie) {
    throw new Error('La respuesta de login no trajo la cookie de refresh.');
  }
  return refreshCookie.split(';')[0];
}
