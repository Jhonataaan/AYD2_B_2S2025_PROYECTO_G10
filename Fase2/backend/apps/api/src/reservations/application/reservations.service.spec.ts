import { BadRequestException, NotFoundException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AuthUserContext, CartDto, OperationContext } from '@sgo/contracts';
import type { ReservationRecord, ReservationsStore } from '@sgo/reservations';
import { ReservationsService } from './reservations.service.js';

describe('ReservationsService', () => {
  let service: ReservationsService;
  let mockStore: {
    createReservation: ReturnType<typeof vi.fn>;
    getReservation: ReturnType<typeof vi.fn>;
    consumeReservation: ReturnType<typeof vi.fn>;
    releaseReservation: ReturnType<typeof vi.fn>;
    listReservations: ReturnType<typeof vi.fn>;
  };
  let mockCartService: {
    getOrCreateCart: ReturnType<typeof vi.fn>;
  };

  const clientUser: AuthUserContext = {
    id: 'cust-1',
    email: 'cliente@megastore.com',
    fullName: 'Cliente E2E',
    roles: ['CLIENT'],
    channel: 'WEB',
  };
  const otherClientUser: AuthUserContext = {
    ...clientUser,
    id: 'cust-2',
  };
  const opsUser: AuthUserContext = {
    id: 'ops-1',
    email: 'inventario@megastore.com',
    fullName: 'Inventario E2E',
    roles: ['INVENTORY'],
    channel: 'WEB',
  };

  const context: OperationContext = {
    correlationId: 'corr-1',
    idempotencyKey: 'idem-1',
  };

  function sampleRecord(overrides: Partial<ReservationRecord> = {}): ReservationRecord {
    return {
      id: 'res-1',
      status: 'ACTIVE',
      expiresAt: new Date(),
      cartId: 'cart-1',
      customerId: 'cust-1',
      channel: 'WEB',
      items: [
        { skuId: 'sku-1', skuCode: 'SKU-1', productName: 'Producto 1', quantity: 2, locationId: 'DC-01' },
      ],
      createdAt: new Date(),
      updatedAt: new Date(),
      ...overrides,
    };
  }

  beforeEach(() => {
    mockStore = {
      createReservation: vi.fn(),
      getReservation: vi.fn(),
      consumeReservation: vi.fn(),
      releaseReservation: vi.fn(),
      listReservations: vi.fn(),
    };
    mockCartService = { getOrCreateCart: vi.fn() };

    service = new ReservationsService(
      mockStore as unknown as ReservationsStore,
      mockCartService as any,
    );
  });

  describe('createReservation', () => {
    it('deriva los ítems del carrito vigente cuando el DTO no trae ítems explícitos', async () => {
      mockCartService.getOrCreateCart.mockResolvedValue({
        items: [{ id: 'item-1' }],
        snapshot: {
          cartId: 'cart-1',
          items: [{ product: { skuId: 'sku-1' }, quantity: 2 }],
        },
      } as unknown as CartDto);
      mockStore.createReservation.mockResolvedValue(sampleRecord());

      const result = await service.createReservation(clientUser, {}, context);

      expect(mockStore.createReservation).toHaveBeenCalledWith(
        expect.objectContaining({
          customerId: 'cust-1',
          channel: 'WEB',
          cartId: 'cart-1',
          items: [{ skuId: 'sku-1', quantity: 2 }],
        }),
      );
      expect(result.id).toBe('res-1');
    });

    it('usa ítems explícitos del DTO sin consultar el carrito', async () => {
      mockStore.createReservation.mockResolvedValue(sampleRecord());

      await service.createReservation(
        clientUser,
        { items: [{ skuId: 'SKU-1', quantity: 1 }] },
        context,
      );

      expect(mockCartService.getOrCreateCart).not.toHaveBeenCalled();
      expect(mockStore.createReservation).toHaveBeenCalledWith(
        expect.objectContaining({ cartId: null, items: [{ skuId: 'SKU-1', quantity: 1 }] }),
      );
    });

    it('rechaza si el carrito está vacío y no hay ítems explícitos', async () => {
      mockCartService.getOrCreateCart.mockResolvedValue({ items: [] } as unknown as CartDto);

      await expect(
        service.createReservation(clientUser, {}, context),
      ).rejects.toThrow(NotFoundException);
    });

    it('exige Idempotency-Key', async () => {
      await expect(
        service.createReservation(
          clientUser,
          { items: [{ skuId: 'SKU-1', quantity: 1 }] },
          { correlationId: 'corr-1' },
        ),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('control de acceso por dueño de la reserva', () => {
    it('permite al dueño consultar su propia reserva', async () => {
      mockStore.getReservation.mockResolvedValue(sampleRecord());
      const result = await service.getReservation('res-1', clientUser);
      expect(result.id).toBe('res-1');
    });

    it('oculta (404) una reserva ajena a otro cliente', async () => {
      mockStore.getReservation.mockResolvedValue(sampleRecord());
      await expect(
        service.getReservation('res-1', otherClientUser),
      ).rejects.toThrow(NotFoundException);
    });

    it('permite a un rol operativo (INVENTORY) ver cualquier reserva', async () => {
      mockStore.getReservation.mockResolvedValue(sampleRecord());
      const result = await service.getReservation('res-1', opsUser);
      expect(result.id).toBe('res-1');
    });

    it('lanza 404 si la reserva no existe', async () => {
      mockStore.getReservation.mockResolvedValue(null);
      await expect(
        service.getReservation('res-inexistente', clientUser),
      ).rejects.toThrow(NotFoundException);
    });

    it('bloquea consumir/liberar una reserva ajena antes de llegar al store', async () => {
      mockStore.getReservation.mockResolvedValue(sampleRecord());
      await expect(
        service.consumeReservation('res-1', otherClientUser),
      ).rejects.toThrow(NotFoundException);
      expect(mockStore.consumeReservation).not.toHaveBeenCalled();
    });
  });
});
