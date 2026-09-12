import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { CATALOG_REPOSITORY } from './application/ports/catalog-repository.port.js';
import { CatalogController, ProductsController } from './catalog.controller.js';
import { CatalogService } from './catalog.service.js';
import { CategoryEntity } from './infrastructure/persistence/category.entity.js';
import { ProductEntity } from './infrastructure/persistence/product.entity.js';
import { SkuEntity } from './infrastructure/persistence/sku.entity.js';
import { ProductPriceEntity } from './infrastructure/persistence/product-price.entity.js';
import { CatalogRepository } from './infrastructure/persistence/catalog.repository.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      CategoryEntity,
      ProductEntity,
      SkuEntity,
      ProductPriceEntity,
    ]),
  ],
  controllers: [ProductsController, CatalogController],
  providers: [
    CatalogService,
    CatalogRepository,
    {
      provide: CATALOG_REPOSITORY,
      useExisting: CatalogRepository,
    },
  ],
  exports: [CatalogService, CATALOG_REPOSITORY],
})
export class CatalogModule {}
