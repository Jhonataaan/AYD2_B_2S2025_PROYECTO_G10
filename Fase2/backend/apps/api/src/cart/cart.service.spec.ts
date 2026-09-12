import { ConflictException, NotFoundException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DataSource } from 'typeorm';
import { CartService } from './application/cart.service.js';

describe('CartService', () => {
  let service: CartService;
  let mockDataSource: {
    query: ReturnType<typeof vi.fn>;
    createQueryRunner: ReturnType<typeof vi.fn>;
  };
  let mockQueryRunner: {
    connect: ReturnType<typeof vi.fn>;
    startTransaction: ReturnType<typeof vi.fn>;
    commitTransaction: ReturnType<typeof vi.fn>;
    rollbackTransaction: ReturnType<typeof vi.fn>;
    release: ReturnType<typeof vi.fn>;
    query: ReturnType<typeof vi.fn>;
  };

  const mockCartRow = {
    id: 'cart-123',
    customer_id: 'cust-456',
    status: 'ACTIVE',
    version: 1,
    last_channel: 'WEB',
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };

  const mockCartItems = [
    {
      item_id: 'item-001',
      quantity: 2,
      sku_id: 'sku-001',
      sku_code: 'NV-PRO-4821-BLK',
      sku_name: 'Audífonos Nova Pro - Negro',
      sku_attributes: { color: 'Negro' },
      product_id: 'prod-001',
      product_name: 'Audífonos Nova Pro',
      product_slug: 'audifonos-nova-pro',
      product_brand: 'NOVA',
      product_image_url: 'headphones',
      current_price_amount: '899.00',
      current_price_currency: 'GTQ',
    },
  ];

  const mockSku = {
    id: 'sku-001',
    code: 'NV-PRO-4821-BLK',
    price_amount: '899.00',
  };

  beforeEach(() => {
    mockQueryRunner = {
      connect: vi.fn().mockResolvedValue(undefined),
      startTransaction: vi.fn().mockResolvedValue(undefined),
      commitTransaction: vi.fn().mockResolvedValue(undefined),
      rollbackTransaction: vi.fn().mockResolvedValue(undefined),
      release: vi.fn().mockResolvedValue(undefined),
      query: vi.fn().mockImplementation((sql: string) => {
        if (sql.includes('UPDATE "cart"."carts"')) {
          return Promise.resolve([
            { ...mockCartRow, version: mockCartRow.version + 1 },
          ]);
        }
        if (sql.includes('SELECT "id", "quantity" FROM "cart"."cart_items"')) {
          return Promise.resolve([]);
        }
        if (sql.includes('SELECT "id" FROM "cart"."cart_items"')) {
          return Promise.resolve([{ id: 'item-001' }]);
        }
        return Promise.resolve([]);
      }),
    };

    mockDataSource = {
      query: vi.fn().mockImplementation((sql: string, params?: any[]) => {
        if (sql.includes('FROM "cart"."carts" WHERE "customer_id" =')) {
          return Promise.resolve([mockCartRow]);
        }
        if (sql.includes('FROM "cart"."cart_items" ci')) {
          return Promise.resolve(mockCartItems);
        }
        if (sql.includes('FROM "catalog"."skus" s')) {
          if (params && params[0] === 'non-existent') {
            return Promise.resolve([]);
          }
          return Promise.resolve([mockSku]);
        }
        return Promise.resolve([]);
      }),
      createQueryRunner: vi.fn().mockReturnValue(mockQueryRunner),
    };

    service = new CartService(mockDataSource as unknown as DataSource);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('getOrCreateCart', () => {
    it('should retrieve active cart, recalculate totals and generate CartSnapshot', async () => {
      const result = await service.getOrCreateCart('cust-456', 'WEB');

      expect(result).toBeDefined();
      expect(result.id).toBe('cart-123');
      expect(result.customerId).toBe('cust-456');
      expect(result.items).toHaveLength(1);
      expect(result.items[0].quantity).toBe(2);
      expect(result.items[0].unitPrice.amount).toBe(899);
      expect(result.items[0].subtotal.amount).toBe(1798);
      expect(result.total.amount).toBe(1798);
      expect(result.totalItems).toBe(2);

      // Verify immutable snapshot
      expect(result.snapshot).toBeDefined();
      expect(result.snapshot.cartId).toBe('cart-123');
      expect(result.snapshot.total.amountMinor).toBe(179800);
      expect(result.snapshot.items[0].product.sku).toBe('NV-PRO-4821-BLK');
    });
  });

  describe('addItem', () => {
    it('should add item and increment version', async () => {
      const result = await service.addItem('cust-456', 'WEB', {
        skuCode: 'NV-PRO-4821-BLK',
        quantity: 1,
      });

      expect(result).toBeDefined();
      expect(mockQueryRunner.commitTransaction).toHaveBeenCalled();
    });

    it('should throw ConflictException if expectedVersion does not match (CART_VERSION_CONFLICT)', async () => {
      await expect(
        service.addItem('cust-456', 'WEB', {
          skuCode: 'NV-PRO-4821-BLK',
          quantity: 1,
          expectedVersion: 999, // Stale version
        }),
      ).rejects.toThrow(ConflictException);
    });

    it('should throw NotFoundException if SKU is not found', async () => {
      await expect(
        service.addItem('cust-456', 'WEB', {
          skuCode: 'non-existent',
          quantity: 1,
        }),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('updateItemQuantity', () => {
    it('should update item quantity', async () => {
      const result = await service.updateItemQuantity(
        'cust-456',
        'WEB',
        'sku-001',
        {
          quantity: 5,
        },
      );

      expect(result).toBeDefined();
      expect(mockQueryRunner.commitTransaction).toHaveBeenCalled();
    });

    it('should throw ConflictException on version mismatch', async () => {
      await expect(
        service.updateItemQuantity('cust-456', 'WEB', 'sku-001', {
          quantity: 3,
          expectedVersion: 888,
        }),
      ).rejects.toThrow(ConflictException);
    });
  });

  describe('removeItem and clearCart', () => {
    it('should remove a single item from cart', async () => {
      const result = await service.removeItem('cust-456', 'WEB', 'sku-001');
      expect(result).toBeDefined();
      expect(mockQueryRunner.commitTransaction).toHaveBeenCalled();
    });

    it('should clear entire cart', async () => {
      const result = await service.clearCart('cust-456', 'WEB');
      expect(result).toBeDefined();
      expect(mockQueryRunner.commitTransaction).toHaveBeenCalled();
    });
  });
});
