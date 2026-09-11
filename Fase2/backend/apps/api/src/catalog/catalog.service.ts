import { Injectable, NotFoundException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import type {
  CategoryDto,
  PaginatedProductsResponse,
  ProductDetailDto,
  ProductQueryDto,
  ProductSummaryDto,
  SkuDto,
} from '@sgo/contracts';

interface ProductRow {
  product_id: string;
  product_name: string;
  product_slug: string;
  product_description: string;
  product_brand: string | null;
  product_image_url: string | null;
  product_active: boolean;
  category_id: string;
  category_name: string;
  category_slug: string;
  category_icon: string | null;
  sku_id: string;
  sku_code: string;
  sku_name: string | null;
  price_amount: string;
  price_currency: string;
}

interface SkuRow {
  sku_id: string;
  sku_code: string;
  sku_name: string | null;
  attributes: Record<string, string>;
  sku_image_url: string | null;
  sku_active: boolean;
  price_amount: string;
  price_currency: string;
}

@Injectable()
export class CatalogService {
  constructor(private readonly dataSource: DataSource) {}

  async findAll(query: ProductQueryDto): Promise<PaginatedProductsResponse> {
    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.min(50, Math.max(1, Number(query.limit) || 12));
    const offset = (page - 1) * limit;

    const whereClauses: string[] = ['p."active" = true'];
    const params: any[] = [];
    let paramIndex = 1;

    // Filter by category slug or ID
    if (query.category && query.category.trim() !== '') {
      whereClauses.push(
        `(c."slug" = $${paramIndex} OR c."id"::text = $${paramIndex})`,
      );
      params.push(query.category.trim().toLowerCase());
      paramIndex++;
    }

    // Filter by search term
    if (query.q && query.q.trim() !== '') {
      const searchTerm = `%${query.q.trim().toLowerCase()}%`;
      whereClauses.push(
        `(LOWER(p."name") LIKE $${paramIndex} OR LOWER(p."description") LIKE $${paramIndex} OR LOWER(COALESCE(p."brand", '')) LIKE $${paramIndex} OR EXISTS (SELECT 1 FROM "catalog"."skus" sk WHERE sk."product_id" = p."id" AND LOWER(sk."code") LIKE $${paramIndex}))`,
      );
      params.push(searchTerm);
      paramIndex++;
    }

    const whereSql =
      whereClauses.length > 0 ? `WHERE ${whereClauses.join(' AND ')}` : '';

    // Order clause
    let orderSql = 'ORDER BY p."created_at" DESC';
    if (query.sort === 'price_asc') {
      orderSql = 'ORDER BY min_price ASC, p."name" ASC';
    } else if (query.sort === 'price_desc') {
      orderSql = 'ORDER BY min_price DESC, p."name" ASC';
    } else if (query.sort === 'name_asc') {
      orderSql = 'ORDER BY p."name" ASC';
    }

    // 1. Total count query
    const countQuery = `
      SELECT COUNT(DISTINCT p."id") AS total
      FROM "catalog"."products" p
      INNER JOIN "catalog"."categories" c ON c."id" = p."category_id"
      ${whereSql};
    `;

    const countResult = await this.dataSource.query(countQuery, params);
    const total = parseInt(countResult[0]?.total || '0', 10);
    const totalPages = Math.ceil(total / limit) || 1;

    // 2. Data query with primary SKU and lowest price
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
          c."id" AS category_id,
          c."name" AS category_name,
          c."slug" AS category_slug,
          c."icon" AS category_icon,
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
        COALESCE(pp."amount", pb.min_price, 0) AS price_amount,
        COALESCE(pp."currency", 'GTQ') AS price_currency
      FROM product_base pb
      LEFT JOIN LATERAL (
        SELECT s1."id", s1."code", s1."name"
        FROM "catalog"."skus" s1
        WHERE s1."product_id" = pb.product_id AND s1."active" = true
        ORDER BY s1."created_at" ASC
        LIMIT 1
      ) s ON true
      LEFT JOIN "catalog"."product_prices" pp ON pp."sku_id" = s."id" AND pp."is_current" = true;
    `;

    const rows: ProductRow[] = await this.dataSource.query(dataQuery, [
      ...params,
      limit,
      offset,
    ]);

    const data: ProductSummaryDto[] = rows.map((r) => {
      const amount = parseFloat(r.price_amount || '0');
      return {
        id: r.product_id,
        name: r.product_name,
        slug: r.product_slug,
        description: r.product_description,
        brand: r.product_brand ?? undefined,
        imageUrl: r.product_image_url ?? undefined,
        category: {
          id: r.category_id,
          name: r.category_name,
          slug: r.category_slug,
          icon: r.category_icon ?? undefined,
        },
        primarySku: {
          id: r.sku_id,
          code: r.sku_code,
          name: r.sku_name || r.product_name,
        },
        price: {
          amount,
          currency: r.price_currency || 'GTQ',
          formatted: this.formatCurrency(amount, r.price_currency || 'GTQ'),
        },
        active: r.product_active,
      };
    });

    return {
      data,
      meta: {
        page,
        limit,
        total,
        totalPages,
      },
    };
  }

  async findById(idOrSlug: string): Promise<ProductDetailDto> {
    const isUuid =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        idOrSlug,
      );

    const productQuery = `
      SELECT 
        p."id" AS product_id,
        p."name" AS product_name,
        p."slug" AS product_slug,
        p."description" AS product_description,
        p."brand" AS product_brand,
        p."image_url" AS product_image_url,
        p."active" AS product_active,
        c."id" AS category_id,
        c."name" AS category_name,
        c."slug" AS category_slug,
        c."icon" AS category_icon
      FROM "catalog"."products" p
      INNER JOIN "catalog"."categories" c ON c."id" = p."category_id"
      WHERE (${isUuid ? 'p."id" = $1' : 'p."slug" = $1'}) AND p."active" = true
      LIMIT 1;
    `;

    const productRows = await this.dataSource.query(productQuery, [idOrSlug]);

    if (!productRows || productRows.length === 0) {
      throw new NotFoundException(
        `Producto no encontrado con el identificador: ${idOrSlug}`,
      );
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
        COALESCE(pp."amount", 0) AS price_amount,
        COALESCE(pp."currency", 'GTQ') AS price_currency
      FROM "catalog"."skus" s
      LEFT JOIN "catalog"."product_prices" pp ON pp."sku_id" = s."id" AND pp."is_current" = true
      WHERE s."product_id" = $1 AND s."active" = true
      ORDER BY s."created_at" ASC;
    `;

    const skuRows: SkuRow[] = await this.dataSource.query(skusQuery, [
      prod.product_id,
    ]);

    const skus: SkuDto[] = skuRows.map((s) => {
      const amount = parseFloat(s.price_amount || '0');
      return {
        id: s.sku_id,
        code: s.sku_code,
        name: s.sku_name || prod.product_name,
        attributes: s.attributes || {},
        imageUrl: s.sku_image_url ?? undefined,
        price: {
          amount,
          currency: s.price_currency || 'GTQ',
          formatted: this.formatCurrency(amount, s.price_currency || 'GTQ'),
        },
        active: s.sku_active,
      };
    });

    return {
      id: prod.product_id,
      name: prod.product_name,
      slug: prod.product_slug,
      description: prod.product_description,
      brand: prod.product_brand ?? undefined,
      imageUrl: prod.product_image_url ?? undefined,
      category: {
        id: prod.category_id,
        name: prod.category_name,
        slug: prod.category_slug,
        icon: prod.category_icon ?? undefined,
      },
      skus,
      active: prod.product_active,
    };
  }

  async findCategories(): Promise<CategoryDto[]> {
    const query = `
      SELECT 
        c."id",
        c."name",
        c."slug",
        c."description",
        c."icon",
        COUNT(p."id") AS product_count
      FROM "catalog"."categories" c
      LEFT JOIN "catalog"."products" p ON p."category_id" = c."id" AND p."active" = true
      GROUP BY c."id"
      ORDER BY c."name" ASC;
    `;

    const rows = await this.dataSource.query(query);

    return rows.map((r: any) => ({
      id: r.id,
      name: r.name,
      slug: r.slug,
      description: r.description ?? undefined,
      icon: r.icon ?? undefined,
      productCount: parseInt(r.product_count || '0', 10),
    }));
  }

  private formatCurrency(amount: number, currency: string): string {
    const symbol = currency === 'GTQ' ? 'Q' : '$';
    return `${symbol} ${amount.toLocaleString('es-GT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }
}
