import { beforeEach, describe, expect, it } from "vitest";
import { LogiExpressRepository } from "./infrastructure/logiexpress.repository.js";
import { LogiexpressService } from "./logiexpress.service.js";
import { LogiexpressController } from "./logiexpress.controller.js";

describe("LogiexpressController", () => {
  let controller: LogiexpressController;
  let service: LogiexpressService;
  let repository: LogiExpressRepository;

  beforeEach(() => {
    repository = new LogiExpressRepository();
    service = new LogiexpressService(repository);
    controller = new LogiexpressController(service);
  });

  it("crea un envío a través del controller", async () => {
    const shipment = await controller.createShipment({
      orderId: "ord-ctrl-1",
      recipientName: "Pedro",
      address: "Zona 15",
      phone: "12345678",
    });

    expect(shipment).toBeDefined();
    expect(shipment.trackingId).toMatch(/^LOGI-\d+$/);

    const fetched = controller.getShipment(shipment.id);
    expect(fetched.id).toBe(shipment.id);
  });
});
