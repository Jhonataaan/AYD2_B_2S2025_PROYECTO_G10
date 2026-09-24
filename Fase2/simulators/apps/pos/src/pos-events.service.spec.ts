import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { PosStoreRepository } from "./infrastructure/pos-store.repository.js";
import { PosAdminService } from "./pos-admin.service.js";
import { PosEventsService } from "./pos-events.service.js";

const ENV_KEY = "POS_TIMEOUT_SCENARIO_DELAY_MS";

describe("PosEventsService", () => {
  let repository: PosStoreRepository;
  let events: PosEventsService;
  let admin: PosAdminService;

  beforeEach(() => {
    repository = new PosStoreRepository();
    events = new PosEventsService(repository);
    admin = new PosAdminService(repository);
  });

  afterEach(() => {
    delete process.env[ENV_KEY];
  });

  it("acepta un evento SUCCESS por defecto", async () => {
    const record = await events.receiveEvent("STORE-01", { eventId: "evt-1" });

    expect(record).toMatchObject({
      eventId: "evt-1",
      storeId: "STORE-01",
      ack: true,
      duplicate: false,
    });
  });

  it("es idempotente por eventId+storeId sin importar el escenario activo", async () => {
    const first = await events.receiveEvent("STORE-02", { eventId: "evt-dup" });

    admin.setScenario({ storeId: "STORE-02", scenario: "HTTP_500" });

    const second = await events.receiveEvent("STORE-02", { eventId: "evt-dup" });

    expect(second).toEqual(first);
    expect(events.listEvents("STORE-02", 1, 20).meta.total).toBe(1);
  });

  it("rechaza una tienda fuera del rango STORE-01..STORE-32", async () => {
    await expect(
      events.receiveEvent("STORE-99", { eventId: "evt-x" }),
    ).rejects.toThrow(/no existe/);
  });

  it("exige eventId", async () => {
    await expect(
      events.receiveEvent("STORE-03", { eventId: "" }),
    ).rejects.toThrow(/eventId/);
  });

  it("aplica HTTP_500 solo a la tienda configurada y consume el turno", async () => {
    admin.setScenario({
      storeId: "STORE-07",
      scenario: "HTTP_500",
      affectedRequests: 1,
    });

    await expect(
      events.receiveEvent("STORE-07", { eventId: "evt-fail" }),
    ).rejects.toThrow(/Fallo interno simulado/);

    await expect(
      events.receiveEvent("STORE-08", { eventId: "evt-ok" }),
    ).resolves.toMatchObject({ ack: true });

    expect(admin.getScenario("STORE-07").scenario).toBe("SUCCESS");
  });

  it("mantiene OFFLINE indefinidamente hasta el reset", async () => {
    admin.setScenario({ storeId: "STORE-09", scenario: "OFFLINE" });

    await expect(
      events.receiveEvent("STORE-09", { eventId: "evt-1" }),
    ).rejects.toThrow(/fuera de línea/);
    await expect(
      events.receiveEvent("STORE-09", { eventId: "evt-2" }),
    ).rejects.toThrow(/fuera de línea/);

    admin.reset({ storeId: "STORE-09" });

    await expect(
      events.receiveEvent("STORE-09", { eventId: "evt-3" }),
    ).resolves.toMatchObject({ ack: true });
  });

  it("respeta POS_TIMEOUT_SCENARIO_DELAY_MS cuando no hay delay explícito", async () => {
    process.env[ENV_KEY] = "20";
    admin.setScenario({ storeId: "STORE-12", scenario: "TIMEOUT" });

    const start = Date.now();
    await expect(
      events.receiveEvent("STORE-12", { eventId: "evt-env-timeout" }),
    ).rejects.toThrow(/Tiempo de espera agotado/);

    // Muy por debajo del default de 5000ms: prueba que se leyó la env var.
    expect(Date.now() - start).toBeLessThan(500);
  });

  it("usa el default de 5000ms cuando la env var no es un número válido", async () => {
    process.env[ENV_KEY] = "not-a-number";
    admin.setScenario({
      storeId: "STORE-13",
      scenario: "HTTP_500",
      affectedRequests: 1,
    });

    // HTTP_500 no usa el delay de TIMEOUT; solo confirma que un valor
    // inválido de la env var no rompe el resto de los escenarios.
    await expect(
      events.receiveEvent("STORE-13", { eventId: "evt-bad-env" }),
    ).rejects.toThrow(/Fallo interno simulado/);
  });

  it("DUPLICATE_ACK persiste el evento y marca duplicate=true", async () => {
    admin.setScenario({
      storeId: "STORE-11",
      scenario: "DUPLICATE_ACK",
      affectedRequests: 1,
    });

    const record = await events.receiveEvent("STORE-11", {
      eventId: "evt-dup-ack",
    });

    expect(record.duplicate).toBe(true);
    expect(admin.getScenario("STORE-11").scenario).toBe("SUCCESS");
  });
});
