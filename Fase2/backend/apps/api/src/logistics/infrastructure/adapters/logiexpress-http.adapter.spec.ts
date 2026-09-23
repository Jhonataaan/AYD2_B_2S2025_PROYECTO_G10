import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BadGatewayException, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHmac } from 'node:crypto';
import { LogiExpressHttpAdapter } from './logiexpress-http.adapter.js';

describe('LogiExpressHttpAdapter', () => {
  let adapter: LogiExpressHttpAdapter;
  let configService: ConfigService;
  const mockSecret = 'test_webhook_secret';

  beforeEach(() => {
    configService = {
      get: vi.fn((key: string) => {
        if (key === 'LOGIEXPRESS_BASE_URL') return 'http://logiexpress:3000';
        if (key === 'LOGIEXPRESS_TIMEOUT_MS') return '2000';
        if (key === 'LOGIEXPRESS_WEBHOOK_SECRET') return mockSecret;
        return undefined;
      }),
    } as unknown as ConfigService;

    adapter = new LogiExpressHttpAdapter(configService);
    vi.restoreAllMocks();
  });

  describe('createShipment', () => {
    it('crea una guía exitosamente llamando al simulador', async () => {
      global.fetch = vi.fn().mockResolvedValue({
        status: 201,
        ok: true,
        json: async () => ({
          id: 'ship-uuid-1',
          trackingId: 'LOGI-123456',
          status: 'CREATED',
        }),
      } as Response);

      const result = await adapter.createShipment(
        {
          orderId: 'ord-100',
          originLocationId: 'DC-01',
          recipientName: 'Carlos Lopez',
          address: 'Avenida Las Americas',
          phone: '12345678',
        },
        { correlationId: 'corr-1', idempotencyKey: 'idem-1' },
      );

      expect(result.status).toBe('CREATED');
      expect(result.externalShipmentId).toBe('ship-uuid-1');
      expect(result.trackingCode).toBe('LOGI-123456');
      expect(global.fetch).toHaveBeenCalledWith(
        'http://logiexpress:3000/shipments',
        expect.objectContaining({
          method: 'POST',
          headers: expect.objectContaining({
            'Idempotency-Key': 'idem-1',
          }),
        }),
      );
    });

    it('maneja el escenario 422 ADDRESS_REJECTED retornando status REJECTED', async () => {
      global.fetch = vi.fn().mockResolvedValue({
        status: 422,
        ok: false,
        json: async () => ({
          message: 'Dirección fuera de cobertura',
        }),
      } as Response);

      const result = await adapter.createShipment(
        {
          orderId: 'ord-100',
          originLocationId: 'DC-01',
          recipientName: 'Carlos Lopez',
          address: 'Zona Roja Inaccesible',
          phone: '12345678',
        },
        { correlationId: 'corr-2' },
      );

      expect(result.status).toBe('REJECTED');
      expect(result.reason).toContain('Dirección fuera de cobertura');
    });

    it('lanza BadGatewayException cuando el simulador responde HTTP 500', async () => {
      global.fetch = vi.fn().mockResolvedValue({
        status: 500,
        ok: false,
        json: async () => ({
          message: 'Error interno en LogiExpress',
        }),
      } as Response);

      await expect(
        adapter.createShipment(
          {
            orderId: 'ord-100',
            originLocationId: 'DC-01',
            recipientName: 'Carlos Lopez',
            address: 'Calle 1',
            phone: '12345678',
          },
          { correlationId: 'corr-3' },
        ),
      ).rejects.toThrow(BadGatewayException);
    });
  });

  describe('getShipment', () => {
    it('obtiene la información de la guía existente', async () => {
      global.fetch = vi.fn().mockResolvedValue({
        status: 200,
        ok: true,
        json: async () => ({
          id: 'ship-uuid-2',
          trackingId: 'LOGI-654321',
          status: 'IN_TRANSIT',
        }),
      } as Response);

      const result = await adapter.getShipment('LOGI-654321', { correlationId: 'corr-4' });
      expect(result.externalShipmentId).toBe('ship-uuid-2');
      expect(result.trackingCode).toBe('LOGI-654321');
    });

    it('lanza NotFoundException si el envío no existe (404)', async () => {
      global.fetch = vi.fn().mockResolvedValue({
        status: 404,
        ok: false,
        json: async () => ({}),
      } as Response);

      await expect(adapter.getShipment('LOGI-NONE', { correlationId: 'corr-5' })).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('validateWebhook', () => {
    it('valida exitosamente la firma criptográfica HMAC-SHA256', () => {
      const payload = JSON.stringify({
        eventId: 'evt-1',
        trackingId: 'LOGI-123456',
        status: 'DELIVERED',
      });

      const signature = createHmac('sha256', mockSecret)
        .update(payload)
        .digest('hex');

      const isValid = adapter.validateWebhook(payload, signature);
      expect(isValid).toBe(true);
    });

    it('rechaza una firma inválida o alterada', () => {
      const payload = JSON.stringify({
        eventId: 'evt-1',
        trackingId: 'LOGI-123456',
        status: 'DELIVERED',
      });

      const invalidSignature = 'a'.repeat(64);
      const isValid = adapter.validateWebhook(payload, invalidSignature);
      expect(isValid).toBe(false);
    });
  });
});
