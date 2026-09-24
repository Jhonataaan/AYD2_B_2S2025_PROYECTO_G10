import { beforeEach, describe, expect, it } from "vitest";
import { PosStoreRepository } from "./infrastructure/pos-store.repository.js";
import { PosAdminService } from "./pos-admin.service.js";

describe("PosAdminService", () => {
  let repository: PosStoreRepository;
  let admin: PosAdminService;

  beforeEach(() => {
    repository = new PosStoreRepository();
    admin = new PosAdminService(repository);
  });

  it("devuelve SUCCESS por defecto para una tienda nunca configurada", () => {
    expect(admin.getScenario("STORE-05")).toMatchObject({
      storeId: "STORE-05",
      scenario: "SUCCESS",
      affectedRequests: null,
    });
  });

  it("valida el formato de storeId", () => {
    expect(() => admin.getScenario("TIENDA-1")).toThrow(/no existe/);
    expect(() => admin.getScenario(undefined)).toThrow(/requerido/);
  });

  it("valida el escenario permitido", () => {
    expect(() =>
      admin.setScenario({
        storeId: "STORE-01",
        // @ts-expect-error escenario inválido a propósito
        scenario: "BOGUS",
      }),
    ).toThrow(/scenario debe ser uno de/);
  });

  it("resetea una sola tienda sin afectar las demás", () => {
    admin.setScenario({ storeId: "STORE-01", scenario: "OFFLINE" });
    admin.setScenario({ storeId: "STORE-02", scenario: "HTTP_500" });

    admin.reset({ storeId: "STORE-01" });

    expect(admin.getScenario("STORE-01").scenario).toBe("SUCCESS");
    expect(admin.getScenario("STORE-02").scenario).toBe("HTTP_500");
  });

  it("resetea todas las tiendas cuando no se indica storeId", () => {
    admin.setScenario({ storeId: "STORE-01", scenario: "OFFLINE" });
    admin.setScenario({ storeId: "STORE-02", scenario: "HTTP_500" });

    admin.reset({});

    expect(admin.getScenario("STORE-01").scenario).toBe("SUCCESS");
    expect(admin.getScenario("STORE-02").scenario).toBe("SUCCESS");
  });
});
