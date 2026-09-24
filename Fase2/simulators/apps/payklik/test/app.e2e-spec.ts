import { Test, TestingModule } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { PayklikModule } from './../src/payklik.module.js';

const AUTHORIZATION = 'Bearer payklik-demo-key';

describe('PayklikController (e2e)', () => {
  let app: INestApplication;

  const payment = {
    orderId: 'order-e2e-1',
    amount: { amountMinor: 25000, currency: 'GTQ' },
    method: 'CARD',
    paymentToken: 'tok_demo_e2e',
  };

  const createPayment = (key: string, body: object = payment) =>
    request(app.getHttpServer())
      .post('/payments')
      .set('Authorization', AUTHORIZATION)
      .set('Idempotency-Key', key)
      .send(body);

  beforeEach(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [PayklikModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    await app.init();
  });

  afterEach(async () => {
    await app.close();
  });

  it('/health/ready (GET)', () => {
    return request(app.getHttpServer())
      .get('/health/ready')
      .expect(200)
      .expect(({ body }) => {
        expect(body).toMatchObject({
          status: 'ready',
          service: 'PayKlik',
          timestamp: expect.any(String),
        });
      });
  });

  it('exige la credencial de demostración en los pagos pero no en salud ni administración', async () => {
    await request(app.getHttpServer()).get('/payments').expect(401);
    await request(app.getHttpServer())
      .get('/payments')
      .set('Authorization', 'Bearer otra-clave')
      .expect(401);
    await request(app.getHttpServer()).get('/health').expect(200);
    await request(app.getHttpServer()).get('/__admin/scenario').expect(200);
  });

  it('crea un pago, lo consulta por id y por llave, y repetir la llave devuelve el mismo pago', async () => {
    const first = await createPayment('e2e-key-1').expect(201);
    const replay = await createPayment('e2e-key-1').expect(201);

    expect(first.body).toMatchObject({
      status: 'APPROVED',
      orderId: 'order-e2e-1',
      amountMinor: 25000,
    });
    expect(replay.body).toEqual(first.body);
    expect(JSON.stringify(first.body)).not.toContain('tok_demo_e2e');

    await request(app.getHttpServer())
      .get(`/payments/${first.body.paymentId}`)
      .set('Authorization', AUTHORIZATION)
      .expect(200)
      .expect(({ body }) => expect(body).toEqual(first.body));
    await request(app.getHttpServer())
      .get('/payments/by-idempotency-key/e2e-key-1')
      .set('Authorization', AUTHORIZATION)
      .expect(200)
      .expect(({ body }) => expect(body.paymentId).toBe(first.body.paymentId));

    const history = await request(app.getHttpServer())
      .get('/payments')
      .set('Authorization', AUTHORIZATION)
      .expect(200);
    expect(history.body.meta).toMatchObject({ total: 1, page: 1, limit: 20 });
  });

  it('rechaza datos de tarjeta y llaves reutilizadas con otro monto', async () => {
    await createPayment('e2e-key-2', { ...payment, cvv: '123' }).expect(400);
    await createPayment('e2e-key-2').expect(201);
    await createPayment('e2e-key-2', {
      ...payment,
      amount: { amountMinor: 1, currency: 'GTQ' },
    }).expect(409);
  });

  it('TIMEOUT_AFTER_PROCESSING corta la respuesta pero conserva el pago consultable', async () => {
    await request(app.getHttpServer())
      .put('/__admin/scenario')
      .send({ scenario: 'TIMEOUT_AFTER_PROCESSING', delayMs: 10 })
      .expect(200);

    await createPayment('e2e-key-3').expect(504);
    await request(app.getHttpServer())
      .get('/payments/by-idempotency-key/e2e-key-3')
      .set('Authorization', AUTHORIZATION)
      .expect(200)
      .expect(({ body }) => expect(body.status).toBe('APPROVED'));
  });

  it('simula FAIL_FIRST_N y recupera el mismo cobro', async () => {
    await request(app.getHttpServer())
      .put('/__admin/scenario')
      .send({ scenario: 'FAIL_FIRST_N', failFirstN: 2 })
      .expect(200);

    await createPayment('e2e-key-4').expect(503);
    await createPayment('e2e-key-4').expect(503);
    await createPayment('e2e-key-4').expect(201);

    const scenario = await request(app.getHttpServer())
      .get('/__admin/scenario')
      .expect(200);
    expect(scenario.body).toMatchObject({
      scenario: 'FAIL_FIRST_N',
      remainingFailures: 0,
      requestCount: 3,
    });
  });

  it('reembolsa un pago y reset limpia el simulador', async () => {
    const created = await createPayment('e2e-key-5').expect(201);

    await request(app.getHttpServer())
      .post(`/payments/${created.body.paymentId}/refunds`)
      .set('Authorization', AUTHORIZATION)
      .set('Idempotency-Key', 'e2e-refund-1')
      .send({ amount: { amountMinor: 25000, currency: 'GTQ' } })
      .expect(201)
      .expect(({ body }) =>
        expect(body).toMatchObject({
          paymentStatus: 'REFUNDED',
          remainingAmountMinor: 0,
        }),
      );

    await request(app.getHttpServer()).post('/__admin/reset').expect(200);
    await request(app.getHttpServer())
      .get('/payments')
      .set('Authorization', AUTHORIZATION)
      .expect(200)
      .expect(({ body }) => expect(body.meta.total).toBe(0));
  });
});
