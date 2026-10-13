// Verifica el transporte en staging; las filas de prueba no son decisiones de crédito.
const { Client } = require('pg');
const { randomUUID, randomBytes } = require('node:crypto');
const assert = require('node:assert/strict');

async function main() {
  const origin = process.env.SGO_FRONTEND_URL;
  if (!origin || process.env.DB_NAME !== 'sgo' || process.env.DB_USER !== 'sgo_app') {
    throw new Error('Configuración de staging incompleta.');
  }
  const database = new Client({ host: process.env.DB_HOST, port: 5432, database: 'sgo',
    user: 'sgo_app', password: process.env.DB_PASSWORD, ssl: false,
    connectionTimeoutMillis: 10_000, statement_timeout: 10_000 });
  const users = [];
  const streams = [];
  const controllers = [];
  await database.connect();
  try {
    const anonymous = await fetch(`${origin}/api/account/notifications/stream`, { signal: AbortSignal.timeout(20_000) });
    assert.equal(anonymous.status, 401); await anonymous.body?.cancel();
    for (let index = 0; index < 2; index++) {
      const registered = await fetch(`${origin}/api/auth/register`, {
        method: 'POST', headers: { 'content-type': 'application/json' }, signal: AbortSignal.timeout(30_000),
        body: JSON.stringify({ email: `verify-sse-${randomUUID()}@example.com`, password: randomBytes(24).toString('hex'), fullName: `Verificación SSE ${index}`, nit: 'CF' }),
      });
      assert.equal(registered.status, 201);
      const session = await registered.json(); users.push(session.user.id);
      const controller = new AbortController(); controllers.push(controller);
      const response = await fetch(`${origin}/api/account/notifications/stream`, {
        headers: { Authorization: `Bearer ${session.accessToken}`, Accept: 'text/event-stream' }, signal: controller.signal,
      });
      assert.equal(response.status, 200);
      assert.ok(response.headers.get('content-type').includes('text/event-stream'));
      const events = []; const reader = response.body.getReader();
      const reading = (async () => {
        const decoder = new TextDecoder(); let buffer = '';
        try {
          while (true) {
            const chunk = await reader.read(); if (chunk.done) break;
            buffer += decoder.decode(chunk.value, { stream: true }).replace(/\r\n/g, '\n');
            let boundary;
            while ((boundary = buffer.indexOf('\n\n')) >= 0) {
              const frame = buffer.slice(0, boundary); buffer = buffer.slice(boundary + 2);
              const type = frame.split('\n').find((line) => line.startsWith('event: '));
              const data = frame.split('\n').find((line) => line.startsWith('data: '));
              if (type && data) { assert.deepEqual(JSON.parse(data.slice(6)), { version: 1 }); events.push(type.slice(7)); }
            }
          }
        } catch (error) { if (!controller.signal.aborted) throw error; }
      })();
      let failure;
      const settled = reading.catch((error) => { failure = error; });
      streams.push({ events, reader, settled, get failure() { return failure; } });
    }
    async function waitUntil(condition) {
      const deadline = Date.now() + 25_000;
      while (!condition()) {
        for (const stream of streams) if (stream.failure) throw stream.failure;
        if (Date.now() > deadline) throw new Error('La señal SSE no llegó dentro de la espera de verificación.');
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
    }
    await waitUntil(() => streams.every((stream) => stream.events.includes('notifications.resync')));
    await database.query(`INSERT INTO notifications.notification_history
      (user_id,deduplication_key,event_type,channel,status,payload_version)
      VALUES ($1,$2,'SMOKE_STREAM','EMAIL','PENDING',1)`, [users[0], `smoke-sse:${randomUUID()}`]);
    await waitUntil(() => streams[0].events.includes('notifications.changed'));
    await waitUntil(() => streams.every((stream) => stream.events.includes('notifications.heartbeat')));
    assert.ok(!streams[1].events.includes('notifications.changed'));
    console.log(JSON.stringify({ ok: true, checks: ['anonymous-401','authenticated-SSE','resync','PostgreSQL-NOTIFY','owner-isolation','heartbeat'], scope: 'staging transport smoke' }));
  } finally {
    controllers.forEach((controller) => controller.abort());
    for (const stream of streams) { await stream.reader.cancel().catch(() => {}); await stream.settled; }
    if (users.length) {
      await database.query('DELETE FROM notifications.notification_history WHERE user_id = ANY($1::uuid[])', [users]);
      await database.query('DELETE FROM identity.users WHERE id = ANY($1::uuid[])', [users]);
    }
    await database.end();
  }
}
main().catch((error) => { console.error(error.message); process.exitCode = 1; });
