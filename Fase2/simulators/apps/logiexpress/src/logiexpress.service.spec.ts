import { beforeEach, describe, expect, it } from "vitest";
import {
  BadRequestException,
  InternalServerErrorException,
  NotFoundException,
  UnprocessableEntityException,
} from "@nestjs/common";
import { LogiExpressRepository } from "./infrastructure/logiexpress.repository.js";
import { LogiexpressService } from "./logiexpress.service.js";

describe("LogiexpressService", () => {
  let repository: LogiExpressRepository;
  let service: LogiexpressService;

  beforeEach(() => {
    repository = new LogiExpressRepository();
    service = new LogiexpressService(repository);
  });

  describe("createShipment", () => {
    it("crea un envío exitosamente con trackingId que inicia con LOGI-", async () => {
      const result = await service.createShipment({
        orderId: "ord-123",
        recipientName: "Juan Perez",
        address: "7a Avenida 12-34 Zona 1",
        phone: "55551234",
      });

      expect(result.id).toBeDefined();
      expect(result.trackingId).toMatch(/^LOGI-\d+$/);
      expect(result.status).toBe("CREATED");
      expect(result.recipientName).toBe("Juan Perez");
      expect(result.orderId).toBe("ord-123");
    });

    it("aplica idempotencia cuando se envía la misma Idempotency-Key", async () => {
      const first = await service.createShipment(
        {
          orderId: "ord-100",
          recipientName: "Cliente Uno",
          address: "Zona 10",
          phone: "11112222",
        },
        "idem-key-abc",
      );

      const second = await service.createShipment(
        {
          orderId: "ord-100",
          recipientName: "Cliente Uno",
          address: "Zona 10",
          phone: "11112222",
        },
        "idem-key-abc",
      );

      expect(first.id).toBe(second.id);
      expect(first.trackingId).toBe(second.trackingId);
    });

    it("aplica idempotencia cuando ya existe una guía para el mismo orderId", async () => {
      const first = await service.createShipment({
        orderId: "ord-unique-99",
        recipientName: "Cliente Repetido",
        address: "Zona 14",
        phone: "99998888",
      });

      const second = await service.createShipment({
        orderId: "ord-unique-99",
        recipientName: "Cliente Repetido",
        address: "Zona 14",
        phone: "99998888",
      });

      expect(first.id).toBe(second.id);
    });

    it("lanza BadRequestException si faltan campos obligatorios", async () => {
      await expect(
        service.createShipment({
          orderId: "",
          recipientName: "Juan",
          address: "Zona 1",
          phone: "1234",
        }),
      ).rejects.toThrow(BadRequestException);

      await expect(
        service.createShipment({
          orderId: "ord-1",
          recipientName: "",
          address: "Zona 1",
          phone: "1234",
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it("falla con InternalServerErrorException en escenario HTTP_500", async () => {
      repository.setScenario({
        scenario: "HTTP_500",
        delayMs: 0,
        affectedRequests: null,
        failureCount: 0,
        updatedAt: new Date().toISOString(),
      });

      await expect(
        service.createShipment({
          orderId: "ord-err",
          recipientName: "Juan",
          address: "Zona 1",
          phone: "1234",
        }),
      ).rejects.toThrow(InternalServerErrorException);
    });

    it("falla con UnprocessableEntityException en escenario ADDRESS_REJECTED", async () => {
      repository.setScenario({
        scenario: "ADDRESS_REJECTED",
        delayMs: 0,
        affectedRequests: null,
        failureCount: 0,
        updatedAt: new Date().toISOString(),
      });

      await expect(
        service.createShipment({
          orderId: "ord-addr",
          recipientName: "Juan",
          address: "Lugar Inaccesible",
          phone: "1234",
        }),
      ).rejects.toThrow(UnprocessableEntityException);
    });

    it("falla N veces y luego tiene éxito en escenario FAIL_FIRST_N", async () => {
      repository.setScenario({
        scenario: "FAIL_FIRST_N",
        delayMs: 0,
        affectedRequests: 2,
        failureCount: 0,
        updatedAt: new Date().toISOString(),
      });

      // 1ra llamada falla
      await expect(
        service.createShipment({
          orderId: "ord-retry-1",
          recipientName: "Juan",
          address: "Zona 1",
          phone: "1234",
        }),
      ).rejects.toThrow(InternalServerErrorException);

      // 2da llamada falla
      await expect(
        service.createShipment({
          orderId: "ord-retry-2",
          recipientName: "Juan",
          address: "Zona 1",
          phone: "1234",
        }),
      ).rejects.toThrow(InternalServerErrorException);

      // 3ra llamada pasa
      const success = await service.createShipment({
        orderId: "ord-retry-3",
        recipientName: "Juan",
        address: "Zona 1",
        phone: "1234",
      });

      expect(success.trackingId).toBeDefined();
    });
  });

  describe("getShipment", () => {
    it("obtiene el envío por id o trackingId", async () => {
      const created = await service.createShipment({
        orderId: "ord-find",
        recipientName: "Maria",
        address: "Zona 9",
        phone: "33334444",
      });

      const byId = service.getShipment(created.id);
      expect(byId.id).toBe(created.id);

      const byTracking = service.getShipment(created.trackingId);
      expect(byTracking.trackingId).toBe(created.trackingId);
    });

    it("lanza NotFoundException si no existe", () => {
      expect(() => service.getShipment("non-existent")).toThrow(
        NotFoundException,
      );
    });
  });

  describe("updateShipmentStatus and webhooks", () => {
    it("actualiza estado del envío y genera un webhook firmado con HMAC-SHA256", async () => {
      const shipment = await service.createShipment({
        orderId: "ord-status",
        recipientName: "Carlos",
        address: "Zona 11",
        phone: "55556666",
      });

      const { shipment: updated, webhook } = await service.updateShipmentStatus(
        shipment.id,
        {
          status: "IN_TRANSIT",
          reason: "En ruta de entrega",
        },
      );

      expect(updated.status).toBe("IN_TRANSIT");
      expect(webhook.status).toBe("IN_TRANSIT");
      expect(webhook.signature).toBeDefined();

      // Validar firma criptográfica
      const isValid = service.verifySignature(
        {
          eventId: webhook.eventId,
          eventType: webhook.eventType,
          shipmentId: webhook.shipmentId,
          trackingId: webhook.trackingId,
          orderId: webhook.orderId,
          status: webhook.status,
          timestamp: webhook.timestamp,
          reason: webhook.reason,
        },
        webhook.signature,
      );
      expect(isValid).toBe(true);
    });

    it("emite firma corrupta si el escenario es BAD_SIGNATURE", async () => {
      repository.setScenario({
        scenario: "BAD_SIGNATURE",
        delayMs: 0,
        affectedRequests: null,
        failureCount: 0,
        updatedAt: new Date().toISOString(),
      });

      const shipment = await service.createShipment({
        orderId: "ord-bad-sig",
        recipientName: "Carlos",
        address: "Zona 11",
        phone: "55556666",
      });

      const { webhook } = await service.updateShipmentStatus(shipment.id, {
        status: "DELIVERED",
      });

      expect(webhook.signature.startsWith("corrupted_")).toBe(true);
    });

    it("emite timestamp atrasado si el escenario es OUT_OF_ORDER_WEBHOOK", async () => {
      repository.setScenario({
        scenario: "OUT_OF_ORDER_WEBHOOK",
        delayMs: 0,
        affectedRequests: null,
        failureCount: 0,
        updatedAt: new Date().toISOString(),
      });

      const shipment = await service.createShipment({
        orderId: "ord-out-order",
        recipientName: "Carlos",
        address: "Zona 11",
        phone: "55556666",
      });

      const { webhook } = await service.updateShipmentStatus(shipment.id, {
        status: "DELIVERED",
      });

      expect(webhook.isOutOfOrder).toBe(true);
      const diffMs = Date.now() - new Date(webhook.timestamp).getTime();
      expect(diffMs).toBeGreaterThan(3600000); // Mayor a 1 hora en el pasado
    });
  });
});
