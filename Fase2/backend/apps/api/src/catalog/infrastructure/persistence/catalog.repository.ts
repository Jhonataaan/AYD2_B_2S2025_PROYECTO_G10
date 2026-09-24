import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import type {
  CatalogRepositoryPort,
  PaginatedProductsResult,
} from '../../application/ports/catalog-repository.port.js';
import type { FindProductsInput } from '../../application/inputs/find-products.input.js';
import type { Category } from '../../domain/category.js';
import type { Product } from '../../domain/product.js';
import type { Sku } from '../../domain/sku.js';
import { CategoryEntity } from './category.entity.js';
import { ProductEntity } from './product.entity.js';
import { SkuEntity } from './sku.entity.js';
import { ProductPriceEntity } from './product-price.entity.js';

function decimalToMinor(value: string | number | null | undefined): number {
  const normalized = String(value ?? '0').trim();
  const match = /^(-?)(\d+)(?:\.(\d{1,2}))?$/.exec(normalized);
  if (!match) {
    throw new Error(`Invalid monetary value returned by database: ${normalized}`);
  }

  const sign = match[1] === '-' ? -1 : 1;
  const fraction = (match[3] ?? '').padEnd(2, '0');
  return sign * (Number(match[2]) * 100 + Number(fraction));
}

@Injectable()
export class CatalogRepository implements CatalogRepositoryPort {
  constructor(
    private readonly dataSource: DataSource,
    @InjectRepository(CategoryEntity)
    private readonly categoryRepo: Repository<CategoryEntity>,
    @InjectRepository(ProductEntity)
    private readonly productRepo: Repository<ProductEntity>,
    @InjectRepository(SkuEntity)
    private readonly skuRepo: Repository<SkuEntity>,
    @InjectRepository(ProductPriceEntity)
    private readonly priceRepo: Repository<ProductPriceEntity>,
  ) {}

  async findProducts(input: FindProductsInput): Promise<PaginatedProductsResult> {
    const page = Math.max(1, Number(input.page) || 1);
    const limit = Math.min(50, Math.max(1, Number(input.limit) || 12));
    const offset = (page - 1) * limit;

    const whereClauses: string[] = ['p."active" = true'];
    const params: any[] = [];
    let paramIndex = 1;

    // Filter by category slug or ID
    if (input.category && input.category.trim() !== '') {
      whereClauses.push(`(c."slug" = $${paramIndex} OR c."id"::text = $${paramIndex})`);
      params.push(input.category.trim().toLowerCase());
      paramIndex++;
    }

    // Filter by search term
    if (input.q && input.q.trim() !== '') {
      const searchTerm = `%${input.q.trim().toLowerCase()}%`;
      whereClauses.push(
        `(LOWER(p."name") LIKE $${paramIndex} OR LOWER(p."description") LIKE $${paramIndex} OR LOWER(COALESCE(p."brand", '')) LIKE $${paramIndex} OR EXISTS (SELECT 1 FROM "catalog"."skus" sk WHERE sk."product_id" = p."id" AND LOWER(sk."code") LIKE $${paramIndex}))`
      );
      params.push(searchTerm);
      paramIndex++;
    }

    const whereSql = whereClauses.length > 0 ? `WHERE ${whereClauses.join(' AND ')}` : '';

    // Order clause
    let orderSql = 'ORDER BY p."created_at" DESC';
    if (input.sort === 'price_asc') {
      orderSql = 'ORDER BY min_price ASC, p."name" ASC';
    } else if (input.sort === 'price_desc') {
      orderSql = 'ORDER BY min_price DESC, p."name" ASC';
    } else if (input.sort === 'name_asc') {
      orderSql = 'ORDER BY p."name" ASC';
    }

    // Count Query
    const countQuery = `
      SELECT COUNT(DISTINCT p."id") AS total
      FROM "catalog"."products" p
      INNER JOIN "catalog"."categories" c ON c."id" = p."category_id"
      ${whereSql};
    `;

    const countResult = await this.dataSource.query(countQuery, params);
    const total = parseInt(countResult[0]?.total || '0', 10);
    const totalPages = Math.ceil(total / limit) || 1;

    // Data query with primary SKU and lowest price
    const dataQuery = `
      WITH product_base AS (
        SELECT 
          p."id" AS product_id,
          p."name" AS product_name,
          p."slug" AS product_slug,
          p."description" AS product_description,
          p."brand" AS product_brand,
          p."image_url" AS product_image_url,
          p."active" AS product_active,
          p."created_at" AS product_created_at,
          p."updated_at" AS product_updated_at,
          c."id" AS category_id,
          c."name" AS category_name,
          c."slug" AS category_slug,
          c."icon" AS category_icon,
          c."created_at" AS category_created_at,
          c."updated_at" AS category_updated_at,
          MIN(pp."amount") AS min_price
        FROM "catalog"."products" p
        INNER JOIN "catalog"."categories" c ON c."id" = p."category_id"
        LEFT JOIN "catalog"."skus" s ON s."product_id" = p."id" AND s."active" = true
        LEFT JOIN "catalog"."product_prices" pp ON pp."sku_id" = s."id" AND pp."is_current" = true
        ${whereSql}
        GROUP BY p."id", c."id"
        ${orderSql}
        LIMIT $${paramIndex} OFFSET $${paramIndex + 1}
      )
      SELECT 
        pb.*,
        s."id" AS sku_id,
        s."code" AS sku_code,
        s."name" AS sku_name,
        s."attributes" AS sku_attributes,
        s."image_url" AS sku_image_url,
        s."active" AS sku_active,
        s."created_at" AS sku_created_at,
        s."updated_at" AS sku_updated_at,
        COALESCE(pp."amount", pb.min_price, 0) AS price_amount,
        COALESCE(pp."currency", 'GTQ') AS price_currency
      FROM product_base pb
      LEFT JOIN LATERAL (
        SELECT s1."id", s1."code", s1."name", s1."attributes", s1."image_url", s1."active", s1."created_at", s1."updated_at"
        FROM "catalog"."skus" s1
        WHERE s1."product_id" = pb.product_id AND s1."active" = true
        ORDER BY s1."created_at" ASC
        LIMIT 1
      ) s ON true
      LEFT JOIN "catalog"."product_prices" pp ON pp."sku_id" = s."id" AND pp."is_current" = true;
    `;

    const rows = await this.dataSource.query(dataQuery, [...params, limit, offset]);

    const items: Product[] = rows.map((r: any) => {
      const minPriceMinor = decimalToMinor(r.min_price || r.price_amount || '0');
      const primarySku: Sku | undefined = r.sku_id
        ? {
            id: r.sku_id,
            productId: r.product_id,
            code: r.sku_code,
            name: r.sku_name || r.product_name,
            attributes: r.sku_attributes || {},
            imageUrl: r.sku_image_url || undefined,
            active: r.sku_active ?? true,
            priceAmountMinor: decimalToMinor(r.price_amount || '0'),
            priceCurrency: r.price_currency || 'GTQ',
            createdAt: new Date(r.sku_created_at),
            updatedAt: new Date(r.sku_updated_at),
          }
        : undefined;

      const category: Category = {
        id: r.category_id,
        name: r.category_name,
        slug: r.category_slug,
        icon: r.category_icon || null,
        createdAt: new Date(r.category_created_at),
        updatedAt: new Date(r.category_updated_at),
      };

      return {
        id: r.product_id,
        categoryId: r.category_id,
        name: r.product_name,
        slug: r.product_slug,
        description: r.product_description,
        brand: r.product_brand || null,
        imageUrl: r.product_image_url || null,
        active: r.product_active,
        category,
        primarySku,
        minPriceMinor,
        priceCurrency: r.price_currency || 'GTQ',
        createdAt: new Date(r.product_created_at),
        updatedAt: new Date(r.product_updated_at),
      };
    });

    return {
      items,
      total,
      page,
      limit,
      totalPages,
    };
  }

  async findProductByIdOrSlug(idOrSlug: string): Promise<Product | null> {
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(idOrSlug);

    const productQuery = `
      SELECT 
        p."id" AS product_id,
        p."name" AS product_name,
        p."slug" AS product_slug,
        p."description" AS product_description,
        p."brand" AS product_brand,
        p."image_url" AS product_image_url,
        p."active" AS product_active,
        p."created_at" AS product_created_at,
        p."updated_at" AS product_updated_at,
        c."id" AS category_id,
        c."name" AS category_name,
        c."slug" AS category_slug,
        c."icon" AS category_icon,
        c."created_at" AS category_created_at,
        c."updated_at" AS category_updated_at
      FROM "catalog"."products" p
      INNER JOIN "catalog"."categories" c ON c."id" = p."category_id"
      WHERE (${isUuid ? 'p."id" = $1' : 'p."slug" = $1'}) AND p."active" = true
      LIMIT 1;
    `;

    const productRows = await this.dataSource.query(productQuery, [idOrSlug]);
    if (!productRows || productRows.length === 0) {
      return null;
    }

    const prod = productRows[0];

    // Fetch SKUs and their active prices
    const skusQuery = `
      SELECT 
        s."id" AS sku_id,
        s."code" AS sku_code,
        s."name" AS sku_name,
        s."attributes",
        s."image_url" AS sku_image_url,
        s."active" AS sku_active,
        s."created_at" AS sku_created_at,
        s."updated_at" AS sku_updated_at,
        COALESCE(pp."amount", 0) AS price_amount,
        COALESCE(pp."currency", 'GTQ') AS price_currency
      FROM "catalog"."skus" s
      LEFT JOIN "catalog"."product_prices" pp ON pp."sku_id" = s."id" AND pp."is_current" = true
      WHERE s."product_id" = $1 AND s."active" = true
      ORDER BY s."created_at" ASC;
    `;

    const skuRows = await this.dataSource.query(skusQuery, [prod.product_id]);

    const skus: Sku[] = skuRows.map((s: any) => ({
      id: s.sku_id,
      productId: prod.product_id,
      code: s.sku_code,
      name: s.sku_name || prod.product_name,
      attributes: s.attributes || {},
      imageUrl: s.sku_image_url || null,
      active: s.sku_active,
      priceAmountMinor: decimalToMinor(s.price_amount || '0'),
      priceCurrency: s.price_currency || 'GTQ',
      createdAt: new Date(s.sku_created_at),
      updatedAt: new Date(s.sku_updated_at),
    }));

    const category: Category = {
      id: prod.category_id,
      name: prod.category_name,
      slug: prod.category_slug,
      icon: prod.category_icon || null,
      createdAt: new Date(prod.category_created_at),
      updatedAt: new Date(prod.category_updated_at),
    };

    return {
      id: prod.product_id,
      categoryId: prod.category_id,
      name: prod.product_name,
      slug: prod.product_slug,
      description: prod.product_description,
      brand: prod.product_brand || null,
      imageUrl: prod.product_image_url || null,
      active: prod.product_active,
      category,
      skus,
      createdAt: new Date(prod.product_created_at),
      updatedAt: new Date(prod.product_updated_at),
    };
  }

  async findAllCategories(): Promise<Category[]> {
    const rows = await this.categoryRepo.find({
      order: { name: 'ASC' },
    });

    return rows.map((c) => ({
      id: c.id,
      name: c.name,
      slug: c.slug,
      description: c.description,
      icon: c.icon,
      createdAt: c.createdAt,
      updatedAt: c.updatedAt,
    }));
  }
}
