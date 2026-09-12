import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import type {
  CategoryDto,
  PaginatedProductsResponse,
  ProductDetailDto,
  ProductQueryDto,
  ProductSummaryDto,
  SkuDto,
} from '@sgo/contracts';
import {
  CATALOG_REPOSITORY,
  type CatalogRepositoryPort,
} from './application/ports/catalog-repository.port.js';

@Injectable()
export class CatalogService {
  constructor(
    @Inject(CATALOG_REPOSITORY)
    private readonly catalogRepo: CatalogRepositoryPort,
  ) {}

  async findAll(query: ProductQueryDto): Promise<PaginatedProductsResponse> {
    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.min(50, Math.max(1, Number(query.limit) || 12));

    const result = await this.catalogRepo.findProducts({
      q: query.q,
      category: query.category,
      sort: query.sort as any,
      page,
      limit,
    });

    const data: ProductSummaryDto[] = result.items.map((p) => {
      const amountMinor = p.minPriceMinor ?? 0;
      const currency = p.priceCurrency || 'GTQ';

      return {
        id: p.id,
        name: p.name,
        slug: p.slug,
        description: p.description,
        brand: p.brand ?? undefined,
        imageUrl: p.imageUrl ?? undefined,
        category: {
          id: p.category?.id || p.categoryId,
          name: p.category?.name || 'General',
          slug: p.category?.slug || 'general',
          icon: p.category?.icon ?? undefined,
        },
        primarySku: p.primarySku
          ? {
              id: p.primarySku.id,
              code: p.primarySku.code,
              name: p.primarySku.name || p.name,
            }
          : {
              id: p.id,
              code: 'DEFAULT-SKU',
              name: p.name,
            },
        price: {
          amount: Math.trunc(amountMinor / 100),
          amountMinor,
          currency,
          formatted: this.formatCurrency(amountMinor, currency),
        },
        active: p.active,
      };
    });

    return {
      data,
      meta: {
        page: result.page,
        limit: result.limit,
        total: result.total,
        totalPages: result.totalPages,
      },
    };
  }

  async findById(idOrSlug: string): Promise<ProductDetailDto> {
    const product = await this.catalogRepo.findProductByIdOrSlug(idOrSlug);
    if (!product) {
      throw new NotFoundException(
        `Producto no encontrado con el identificador: ${idOrSlug}`,
      );
    }

    const skus: SkuDto[] = (product.skus || []).map((s) => ({
      id: s.id,
      code: s.code,
      name: s.name || product.name,
      attributes: s.attributes || {},
      imageUrl: s.imageUrl ?? undefined,
      active: s.active,
      price: {
        amount: Math.trunc(s.priceAmountMinor / 100),
        amountMinor: s.priceAmountMinor,
        currency: s.priceCurrency,
        formatted: this.formatCurrency(s.priceAmountMinor, s.priceCurrency),
      },
    }));

    return {
      id: product.id,
      name: product.name,
      slug: product.slug,
      description: product.description,
      brand: product.brand ?? undefined,
      imageUrl: product.imageUrl ?? undefined,
      category: {
        id: product.category?.id || product.categoryId,
        name: product.category?.name || 'General',
        slug: product.category?.slug || 'general',
        icon: product.category?.icon ?? undefined,
      },
      skus,
      active: product.active,
    };
  }

  async findAllCategories(): Promise<CategoryDto[]> {
    const categories = await this.catalogRepo.findAllCategories();

    return categories.map((c) => ({
      id: c.id,
      name: c.name,
      slug: c.slug,
      description: c.description ?? undefined,
      icon: c.icon ?? undefined,
    }));
  }

  private formatCurrency(amountMinor: number, currency = 'GTQ'): string {
    const absoluteMinor = Math.abs(amountMinor);
    const integerPart = Math.floor(absoluteMinor / 100).toLocaleString('es-GT');
    const fractionPart = String(absoluteMinor % 100).padStart(2, '0');
    const formatted = `${amountMinor < 0 ? '-' : ''}${integerPart}.${fractionPart}`;

    if (currency === 'GTQ') {
      return `Q ${formatted}`;
    }
    return `${currency} ${formatted}`;
  }
}
