import { Test, TestingModule } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import request from "supertest";
import { ErpModule } from "./../src/erp.module.js";

describe("ERP-Core Simulator (e2e)", () => {
  let app: INestApplication;

  // CSV con columna "total" explicita -> 30.00 + 20.00 = 50.00 (2 lneas)
  const SAMPLE_CSV = `sku,quantity,total\nITEM-001,2,30.00\nITEM-002,1,20.00`;
  const INVALID_CSV = `sku,quantity,total\nITEM-001,2`; // Discrepancia en conteo de columnas
  
  // XML con etiquetas <item> y <total> compatibles con el regex del servicio -> 35.00 + 15.00 = 50.00 (2 lineas)
  const SAMPLE_XML = `<salesImport><item><sku>ITEM-001</sku><total>35.00</total></item><item><sku>ITEM-002</sku><total>15.00</total></item></salesImport>`;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [ErpModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(async () => {
    await request(app.getHttpServer())
      .post("/__admin/reset")
      .expect((res) => expect([200, 201]).toContain(res.status));
  });

  describe("Health & Admin Endpoints", () => {
    it("GET /health o /health/ready - responde OK con identificación de simulador", async () => {
      const res = await request(app.getHttpServer()).get("/health");
      expect(res.status).toBe(200);
      expect(res.body.service).toBe("erp-core-simulator");
      expect(res.body.system).toBe("AS/400 Legacy Sales Importer");
    });

    it("GET y PUT /__admin/scenario - configura y consulta el escenario activo", async () => {
      await request(app.getHttpServer())
        .put("/__admin/scenario")
        .send({ scenario: "REJECTED_FORMAT" })
        .expect((res) => expect([200, 201]).toContain(res.status));

      const res = await request(app.getHttpServer())
        .get("/__admin/scenario")
        .expect(200);

      expect(res.body.scenario).toBe("REJECTED_FORMAT");
    });
  });

  describe("Importaciones (CSV / XML) y Recálculo", () => {
    it("POST /imports/sales (CSV) - procesa y recalcula cantidad y total correctamente", async () => {
      const res = await request(app.getHttpServer())
        .post("/imports/sales")
        .set("idempotency-key", "idemp-csv-01")
        .send({
          content: SAMPLE_CSV,
          format: "CSV",
        })
        .expect((r) => expect([200, 201]).toContain(r.status));

      expect(res.body).toHaveProperty("importId");
      expect(res.body.totalCalculated).toBe(50.00);
      expect(res.body.lineCount).toBe(2);
      expect(res.body.status).toBe("RECEIVED");
    });

    it("POST /imports/sales (XML) - procesa y recalcula estructura XML", async () => {
      const res = await request(app.getHttpServer())
        .post("/imports/sales")
        .set("idempotency-key", "idemp-xml-01")
        .send({
          content: SAMPLE_XML,
          format: "XML",
        })
        .expect((r) => expect([200, 201]).toContain(r.status));

      expect(res.body).toHaveProperty("importId");
      expect(res.body.totalCalculated).toBe(50.00);
      expect(res.body.lineCount).toBe(2);
      expect(res.body.status).toBe("RECEIVED");
    });

    it("Consulta por ID y por Idempotencia (No duplica)", async () => {
      const key = "idemp-dup-01";

      const first = await request(app.getHttpServer())
        .post("/imports/sales")
        .set("idempotency-key", key)
        .send({
          content: SAMPLE_CSV,
          format: "CSV",
        })
        .expect((r) => expect([200, 201]).toContain(r.status));

      const second = await request(app.getHttpServer())
        .post("/imports/sales")
        .set("idempotency-key", key)
        .send({
          content: SAMPLE_CSV,
          format: "CSV",
        })
        .expect((r) => expect([200, 201]).toContain(r.status));

      // Mismo registro devuelto
      expect(second.body.importId).toBe(first.body.importId);

      // Consulta GET /imports/:id
      const byId = await request(app.getHttpServer())
        .get(`/imports/${first.body.importId}`)
        .expect(200);
      expect(byId.body.importId).toBe(first.body.importId);

      // Consulta GET /imports/search?idempotencyKey=...
      const byKey = await request(app.getHttpServer())
        .get(`/imports/search?idempotencyKey=${key}`)
        .expect(200);
      expect(byKey.body.importId).toBe(first.body.importId);
    });
  });

  describe("Escenarios de Falla Simulados", () => {
    it("REJECTED_FORMAT - rechaza archivo corrupto o inválido", async () => {
      await request(app.getHttpServer())
        .put("/__admin/scenario")
        .send({ scenario: "REJECTED_FORMAT" })
        .expect((res) => expect([200, 201]).toContain(res.status));

      await request(app.getHttpServer())
        .post("/imports/sales")
        .send({
          content: INVALID_CSV,
          format: "CSV",
        })
        .expect(400);
    });

    it("HTTP_500 - fuerza error interno del servidor simulado", async () => {
      await request(app.getHttpServer())
        .put("/__admin/scenario")
        .send({ scenario: "HTTP_500" })
        .expect((res) => expect([200, 201]).toContain(res.status));

      await request(app.getHttpServer())
        .post("/imports/sales")
        .send({
          content: SAMPLE_CSV,
          format: "CSV",
        })
        .expect(500);
    });
  });
});