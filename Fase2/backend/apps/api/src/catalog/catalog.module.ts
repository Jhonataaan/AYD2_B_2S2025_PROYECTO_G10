import { Module } from '@nestjs/common';
import { CatalogController, ProductsController } from './catalog.controller.js';
import { CatalogService } from './catalog.service.js';

@Module({
  controllers: [ProductsController, CatalogController],
  providers: [CatalogService],
  exports: [CatalogService],
})
export class CatalogModule {}
