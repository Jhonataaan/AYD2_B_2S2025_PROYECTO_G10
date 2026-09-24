import type { INestApplication } from "@nestjs/common";
import { Test, TestingModule } from "@nestjs/testing";
import request from "supertest";
import { PosModule } from "./../src/pos.module.js";

describe("POS Simulator (e2e)", () => {
  let app: INestApplication;

  beforeEach(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [PosModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    await app.init();
  });

  afterEach(async () => {
    await app.close();
  });

  it("/health/ready (GET)", () => {
    return request(app.getHttpServer())
      .get("/health/ready")
      .expect(200)
      .expect(({ body }) => {
        expect(body).toMatchObject({
          status: "ready",
          service: "POS",
          timestamp: expect.any(String),
        });
      });
  });

  it("acepta un evento con el escenario SUCCESS por defecto", async () => {
    const response = await request(app.getHttpServer())
      .post("/stores/STORE-01/events")
      .send({ eventId: "evt-1", type: "SALE" })
      .expect(200);

    expect(response.body).toMatchObject({
      eventId: "evt-1",
      storeId: "STORE-01",
      ack: true,
      duplicate: false,
    });
  });

  it("es idempotente ante el mismo eventId", async () => {
    const first = await request(app.getHttpServer())
      .post("/stores/STORE-02/events")
      .send({ eventId: "evt-dup" })
      .expect(200);

    const second = await request(app.getHttpServer())
      .post("/stores/STORE-02/events")
      .send({ eventId: "evt-dup" })
      .expect(200);

    expect(second.body).toEqual(first.body);

    const history = await request(app.getHttpServer())
      .get("/stores/STORE-02/events")
      .expect(200);
    expect(history.body.meta.total).toBe(1);
  });

  it("aplica HTTP_500 a una tienda sin afectar otra (aislamiento)", async () => {
    await request(app.getHttpServer())
      .put("/__admin/scenario")
      .send({ storeId: "STORE-07", scenario: "HTTP_500", affectedRequests: 1 })
      .expect(200);

    await request(app.getHttpServer())
      .post("/stores/STORE-07/events")
      .send({ eventId: "evt-fail" })
      .expect(500);

    await request(app.getHttpServer())
      .post("/stores/STORE-08/events")
      .send({ eventId: "evt-ok" })
      .expect(200);

    const scenario = await request(app.getHttpServer())
      .get("/__admin/scenario")
      .query({ storeId: "STORE-07" })
      .expect(200);
    expect(scenario.body.scenario).toBe("SUCCESS");
  });

  it("simula OFFLINE de forma indefinida hasta el reset", async () => {
    await request(app.getHttpServer())
      .put("/__admin/scenario")
      .send({ storeId: "STORE-09", scenario: "OFFLINE" })
      .expect(200);

    await request(app.getHttpServer())
      .post("/stores/STORE-09/events")
      .send({ eventId: "evt-offline-1" })
      .expect(503);
    await request(app.getHttpServer())
      .post("/stores/STORE-09/events")
      .send({ eventId: "evt-offline-2" })
      .expect(503);

    await request(app.getHttpServer())
      .post("/__admin/reset")
      .send({ storeId: "STORE-09" })
      .expect(200);

    await request(app.getHttpServer())
      .post("/stores/STORE-09/events")
      .send({ eventId: "evt-after-reset" })
      .expect(200);
  });

  it("simula TIMEOUT respetando el delay configurado", async () => {
    await request(app.getHttpServer())
      .put("/__admin/scenario")
      .send({
        storeId: "STORE-10",
        scenario: "TIMEOUT",
        delayMs: 50,
        affectedRequests: 1,
      })
      .expect(200);

    await request(app.getHttpServer())
      .post("/stores/STORE-10/events")
      .send({ eventId: "evt-timeout" })
      .expect(408);
  }, 10_000);

  it("simula DUPLICATE_ACK marcando el evento como duplicado desde el origen", async () => {
    await request(app.getHttpServer())
      .put("/__admin/scenario")
      .send({
        storeId: "STORE-11",
        scenario: "DUPLICATE_ACK",
        affectedRequests: 1,
      })
      .expect(200);

    const response = await request(app.getHttpServer())
      .post("/stores/STORE-11/events")
      .send({ eventId: "evt-dup-ack" })
      .expect(200);

    expect(response.body.duplicate).toBe(true);
  });

  it("rechaza una tienda fuera del rango STORE-01..STORE-32", () => {
    return request(app.getHttpServer())
      .post("/stores/STORE-99/events")
      .send({ eventId: "evt-x" })
      .expect(404);
  });
});
