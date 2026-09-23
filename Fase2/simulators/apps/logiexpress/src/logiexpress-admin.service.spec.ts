import { beforeEach, describe, expect, it } from "vitest";
import { BadRequestException } from "@nestjs/common";
import { LogiExpressRepository } from "./infrastructure/logiexpress.repository.js";
import { LogiexpressService } from "./logiexpress.service.js";
import { LogiexpressAdminService } from "./logiexpress-admin.service.js";

describe("LogiexpressAdminService", () => {
  let repository: LogiExpressRepository;
  let logiexpressService: LogiexpressService;
  let adminService: LogiexpressAdminService;

  beforeEach(() => {
    repository = new LogiExpressRepository();
    logiexpressService = new LogiexpressService(repository);
    adminService = new LogiexpressAdminService(repository, logiexpressService);
  });

  it("retorna el escenario por defecto inicial", () => {
    const scenario = adminService.getScenario();
    expect(scenario.scenario).toBe("SUCCESS");
    expect(scenario.delayMs).toBe(0);
  });

  it("permite actualizar el escenario activo", () => {
    const updated = adminService.setScenario({
      scenario: "TIMEOUT_AFTER_GUIDE",
      delayMs: 3000,
      affectedRequests: 5,
    });

    expect(updated.scenario).toBe("TIMEOUT_AFTER_GUIDE");
    expect(updated.delayMs).toBe(3000);
    expect(updated.affectedRequests).toBe(5);
  });

  it("rechaza escenarios no válidos", () => {
    expect(() =>
      adminService.setScenario({
        // @ts-expect-error testing invalid scenario
        scenario: "INVALID_SCENARIO",
      }),
    ).toThrow(BadRequestException);
  });

  it("reinicia correctamente el estado del simulador", async () => {
    await logiexpressService.createShipment({
      orderId: "ord-to-reset",
      recipientName: "Test",
      address: "Dir",
      phone: "123",
    });

    expect(adminService.listShipments().total).toBe(1);

    const resetResult = adminService.reset();
    expect(resetResult.reset).toBe(true);

    expect(adminService.listShipments().total).toBe(0);
    expect(adminService.getScenario().scenario).toBe("SUCCESS");
  });
});
