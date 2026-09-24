import { Test, TestingModule } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { MessagingModule } from './../src/messaging.module.js';

describe('MessagingController (e2e)', () => {
  let app: INestApplication;

  beforeEach(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [MessagingModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    await app.init();
  });

  it('acepta y lista mensajes sin exponer el contenido personal', async () => {
    await request(app.getHttpServer())
      .post('/messages')
      .set('Idempotency-Key', 'e2e-email-1')
      .send({
        channel: 'EMAIL',
        recipient: 'cliente@example.com',
        template: 'order.confirmed.v1',
        variables: { orderId: 'order-101' },
      })
      .expect(201)
      .expect(({ body }) => {
        expect(body).toMatchObject({
          channel: 'EMAIL',
          idempotencyKey: 'e2e-email-1',
          status: 'SENT',
          attempts: 1,
        });
      });

    const response = await request(app.getHttpServer())
      .get('/messages')
      .expect(200);

    expect(response.body.meta).toMatchObject({ total: 1, page: 1, limit: 20 });
    expect(JSON.stringify(response.body)).not.toContain('cliente@example.com');
    expect(JSON.stringify(response.body)).not.toContain('order-101');
  });

  it('no duplica un mensaje exitoso al reintentar la misma llave', async () => {
    const send = () =>
      request(app.getHttpServer())
        .post('/messages')
        .set('Idempotency-Key', 'e2e-idempotent')
        .send({
          channel: 'PUSH',
          recipient: 'synthetic-device-token',
          template: 'order.preparing.v1',
        });

    const first = await send().expect(201);
    const duplicate = await send().expect(201);
    const history = await request(app.getHttpServer()).get(
      '/messages?channel=PUSH',
    );

    expect(duplicate.body).toEqual(first.body);
    expect(history.body.data).toHaveLength(1);
  });

  it('simula FAIL_FIRST_N y permite recuperar el mismo mensaje', async () => {
    await request(app.getHttpServer())
      .put('/__admin/scenario')
      .send({ channel: 'SMS', scenario: 'FAIL_FIRST_N', failFirstN: 2 })
      .expect(200);

    const send = () =>
      request(app.getHttpServer())
        .post('/messages')
        .set('Idempotency-Key', 'e2e-recovery')
        .send({
          channel: 'SMS',
          recipient: '+50200000000',
          template: 'order.in_transit.v1',
        });

    await send().expect(503);
    await send().expect(503);
    const recovered = await send().expect(201);

    expect(recovered.body).toMatchObject({ status: 'SENT', attempts: 3 });
    const history = await request(app.getHttpServer()).get(
      '/messages?channel=SMS',
    );
    expect(history.body.data).toHaveLength(1);
    expect(history.body.data[0].sanitizedErrors).toEqual([
      'TRANSIENT_FAILURE',
      'TRANSIENT_FAILURE',
    ]);
  });

  it('consulta el escenario de un canal', async () => {
    await request(app.getHttpServer())
      .put('/__admin/scenario')
      .send({ channel: 'PUSH', scenario: 'CHANNEL_DOWN' })
      .expect(200);

    const response = await request(app.getHttpServer())
      .get('/__admin/scenario?channel=PUSH')
      .expect(200);

    expect(response.body).toMatchObject({
      channel: 'PUSH',
      scenario: 'CHANNEL_DOWN',
    });
  });

  it('valida la llave, el canal y el escenario FAIL_FIRST_N', async () => {
    await request(app.getHttpServer())
      .post('/messages')
      .send({
        channel: 'EMAIL',
        recipient: 'cliente@example.com',
        template: 'test',
      })
      .expect(400);
    await request(app.getHttpServer())
      .put('/__admin/scenario')
      .send({ channel: 'PUSH', scenario: 'FAIL_FIRST_N' })
      .expect(400);
  });

  it('resetea un canal sin afectar los demás', async () => {
    await request(app.getHttpServer())
      .post('/messages')
      .set('Idempotency-Key', 'e2e-reset-email')
      .send({
        channel: 'EMAIL',
        recipient: 'cliente@example.com',
        template: 'test',
      })
      .expect(201);
    await request(app.getHttpServer())
      .post('/messages')
      .set('Idempotency-Key', 'e2e-reset-sms')
      .send({ channel: 'SMS', recipient: '+50200000000', template: 'test' })
      .expect(201);

    await request(app.getHttpServer())
      .post('/__admin/reset')
      .send({ channel: 'EMAIL' })
      .expect(200);

    await request(app.getHttpServer())
      .get('/messages?channel=EMAIL')
      .expect(({ body }) => {
        expect(body.meta.total).toBe(0);
      });
    await request(app.getHttpServer())
      .get('/messages?channel=SMS')
      .expect(({ body }) => {
        expect(body.meta.total).toBe(1);
      });
  });

  it('/health/ready (GET)', () => {
    return request(app.getHttpServer())
      .get('/health/ready')
      .expect(200)
      .expect(({ body }) => {
        expect(body).toMatchObject({
          status: 'ready',
          service: 'Messaging',
          timestamp: expect.any(String),
        });
      });
  });

  afterEach(async () => {
    await app.close();
  });
});
