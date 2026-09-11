import { NotFoundException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DataSource } from 'typeorm';
import { CatalogService } from './catalog.service.js';

describe('CatalogService', () => {
  let service: CatalogService;
  let mockDataSource: { query: ReturnType<typeof vi.fn> };

  const mockCategories = [
    {
      id: 'c0000000-0000-0000-0000-000000000001',
      name: 'Tecnología',
      slug: 'tecnologia',
      description: 'Dispositivos tecnológicos',
      icon: 'laptop',
      product_count: '5',
    },
    {
      id: 'c0000000-0000-0000-0000-000000000002',
      name: 'Audio',
      slug: 'audio',
      description: 'Equipos de audio',
      icon: 'headphones',
      product_count: '3',
    },
  ];

  const mockProductRows = [
    {
      product_id: 'p0000000-0000-0000-0000-000000000001',
      product_name: 'Audífonos Nova Pro',
      product_slug: 'audifonos-nova-pro',
      product_description: 'Audio envolvente con cancelación activa',
      product_brand: 'NOVA',
      product_image_url: 'headphones',
      product_active: true,
      category_id: 'c0000000-0000-0000-0000-000000000002',
      category_name: 'Audio',
      category_slug: 'audio',
      category_icon: 'headphones',
      sku_id: 's0000000-0000-0000-0000-000000000001',
      sku_code: 'NV-PRO-4821-BLK',
      sku_name: 'Audífonos Nova Pro - Negro',
      price_amount: '899.00',
      price_currency: 'GTQ',
    },
  ];

  const mockSkuRows = [
    {
      sku_id: 's0000000-0000-0000-0000-000000000001',
      sku_code: 'NV-PRO-4821-BLK',
      sku_name: 'Audífonos Nova Pro - Negro',
      attributes: { color: 'Negro' },
      sku_image_url: 'headphones-blk',
      sku_active: true,
      price_amount: '899.00',
      price_currency: 'GTQ',
    },
    {
      sku_id: 's0000000-0000-0000-0000-000000000002',
      sku_code: 'NV-PRO-4821-BLU',
      sku_name: 'Audífonos Nova Pro - Azul',
      attributes: { color: 'Azul' },
      sku_image_url: 'headphones-blu',
      sku_active: true,
      price_amount: '899.00',
      price_currency: 'GTQ',
    },
  ];

  beforeEach(() => {
    mockDataSource = {
      query: vi.fn().mockImplementation((sql: string, params?: any[]) => {
        if (sql.includes('COUNT(DISTINCT p."id")')) {
          return Promise.resolve([{ total: '1' }]);
        }
        if (sql.includes('WITH product_base AS')) {
          return Promise.resolve(mockProductRows);
        }
        if (
          sql.includes('SELECT') &&
          sql.includes('FROM "catalog"."categories"')
        ) {
          return Promise.resolve(mockCategories);
        }
        if (
          sql.includes('FROM "catalog"."products" p') &&
          sql.includes('WHERE')
        ) {
          if (params && params[0] === 'non-existent') {
            return Promise.resolve([]);
          }
          return Promise.resolve([mockProductRows[0]]);
        }
        if (sql.includes('FROM "catalog"."skus" s')) {
          return Promise.resolve(mockSkuRows);
        }
        return Promise.resolve([]);
      }),
    };

    service = new CatalogService(mockDataSource as unknown as DataSource);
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
      expect(result.data[0].price.amount).toBe(899);
      expect(result.data[0].price.currency).toBe('GTQ');
      expect(result.data[0].price.formatted).toContain('899');
      expect(result.data[0].primarySku.code).toBe('NV-PRO-4821-BLK');
      expect(result.meta.total).toBe(1);
      expect(result.meta.page).toBe(1);
    });

    it('should handle search filtering', async () => {
      const result = await service.findAll({ q: 'Nova', page: 1, limit: 10 });

      expect(mockDataSource.query).toHaveBeenCalled();
      expect(result.data).toBeDefined();
    });

    it('should handle category filtering', async () => {
      const result = await service.findAll({
        category: 'audio',
        page: 1,
        limit: 10,
      });

      expect(mockDataSource.query).toHaveBeenCalled();
      expect(result.data).toBeDefined();
    });
  });

  describe('findById', () => {
    it('should return product detail with all active SKUs and prices', async () => {
      const result = await service.findById('audifonos-nova-pro');

      expect(result).toBeDefined();
      expect(result.name).toBe('Audífonos Nova Pro');
      expect(result.skus).toHaveLength(2);
      expect(result.skus[0].code).toBe('NV-PRO-4821-BLK');
      expect(result.skus[0].price.amount).toBe(899);
      expect(result.skus[1].code).toBe('NV-PRO-4821-BLU');
    });

    it('should throw NotFoundException for non-existent product', async () => {
      await expect(service.findById('non-existent')).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('findCategories', () => {
    it('should return categories list with product count', async () => {
      const result = await service.findCategories();

      expect(result).toHaveLength(2);
      expect(result[0].name).toBe('Tecnología');
      expect(result[0].productCount).toBe(5);
    });
  });
});
