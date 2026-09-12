import { NotFoundException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { CatalogRepositoryPort } from './application/ports/catalog-repository.port.js';
import { CatalogService } from './catalog.service.js';

describe('CatalogService', () => {
  let service: CatalogService;
  let mockRepo: CatalogRepositoryPort;

  const mockCategories = [
    {
      id: 'c0000000-0000-0000-0000-000000000001',
      name: 'Tecnología',
      slug: 'tecnologia',
      description: 'Dispositivos tecnológicos',
      icon: 'laptop',
      createdAt: new Date(),
      updatedAt: new Date(),
    },
    {
      id: 'c0000000-0000-0000-0000-000000000002',
      name: 'Audio',
      slug: 'audio',
      description: 'Equipos de audio',
      icon: 'headphones',
      createdAt: new Date(),
      updatedAt: new Date(),
    },
  ];

  const mockProduct = {
    id: 'p0000000-0000-0000-0000-000000000001',
    categoryId: 'c0000000-0000-0000-0000-000000000002',
    name: 'Audífonos Nova Pro',
    slug: 'audifonos-nova-pro',
    description: 'Audio envolvente con cancelación activa',
    brand: 'NOVA',
    imageUrl: 'headphones',
    active: true,
    category: mockCategories[1],
    primarySku: {
      id: 's0000000-0000-0000-0000-000000000001',
      productId: 'p0000000-0000-0000-0000-000000000001',
      code: 'NV-PRO-4821-BLK',
      name: 'Audífonos Nova Pro - Negro',
      attributes: { color: 'Negro' },
      active: true,
      priceAmountMinor: 89900,
      priceCurrency: 'GTQ',
      createdAt: new Date(),
      updatedAt: new Date(),
    },
    skus: [
      {
        id: 's0000000-0000-0000-0000-000000000001',
        productId: 'p0000000-0000-0000-0000-000000000001',
        code: 'NV-PRO-4821-BLK',
        name: 'Audífonos Nova Pro - Negro',
        attributes: { color: 'Negro' },
        active: true,
        priceAmountMinor: 89900,
        priceCurrency: 'GTQ',
        createdAt: new Date(),
        updatedAt: new Date(),
      },
      {
        id: 's0000000-0000-0000-0000-000000000002',
        productId: 'p0000000-0000-0000-0000-000000000001',
        code: 'NV-PRO-4821-BLU',
        name: 'Audífonos Nova Pro - Azul',
        attributes: { color: 'Azul' },
        active: true,
        priceAmountMinor: 89900,
        priceCurrency: 'GTQ',
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    ],
    minPriceMinor: 89900,
    priceCurrency: 'GTQ',
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  beforeEach(() => {
    mockRepo = {
      findProducts: vi.fn().mockResolvedValue({
        items: [mockProduct],
        total: 1,
        page: 1,
        limit: 12,
        totalPages: 1,
      }),
      findProductByIdOrSlug: vi.fn().mockImplementation((idOrSlug: string) => {
        if (idOrSlug === 'non-existent') {
          return Promise.resolve(null);
        }
        return Promise.resolve(mockProduct);
      }),
      findAllCategories: vi.fn().mockResolvedValue(mockCategories),
    };

    service = new CatalogService(mockRepo);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('findAll', () => {
    it('should return paginated products with primary SKU and formatted prices', async () => {
      const result = await service.findAll({ page: 1, limit: 12 });

      expect(result).toBeDefined();
      expect(result.data).toHaveLength(1);
      expect(result.data[0].name).toBe('Audífonos Nova Pro');
      expect(result.data[0].price.amountMinor).toBe(89900);
      expect(result.data[0].price.currency).toBe('GTQ');
      expect(result.data[0].price.formatted).toContain('899');
      expect(result.data[0].primarySku.code).toBe('NV-PRO-4821-BLK');
      expect(result.meta.total).toBe(1);
      expect(result.meta.page).toBe(1);
    });

    it('should handle search and category filtering', async () => {
      await service.findAll({ q: 'Nova', category: 'audio', page: 1, limit: 10 });
      expect(mockRepo.findProducts).toHaveBeenCalledWith({
        q: 'Nova',
        category: 'audio',
        sort: undefined,
        page: 1,
        limit: 10,
      });
    });
  });

  describe('findById', () => {
    it('should return product detail with all active SKUs and prices', async () => {
      const result = await service.findById('audifonos-nova-pro');

      expect(result).toBeDefined();
      expect(result.name).toBe('Audífonos Nova Pro');
      expect(result.skus).toHaveLength(2);
      expect(result.skus[0].code).toBe('NV-PRO-4821-BLK');
      expect(result.skus[0].price.amountMinor).toBe(89900);
      expect(result.skus[1].code).toBe('NV-PRO-4821-BLU');
    });

    it('should throw NotFoundException for non-existent product', async () => {
      await expect(service.findById('non-existent')).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('findAllCategories', () => {
    it('should return categories list', async () => {
      const result = await service.findAllCategories();

      expect(result).toHaveLength(2);
      expect(result[0].name).toBe('Tecnología');
      expect(result[1].name).toBe('Audio');
    });
  });
});
