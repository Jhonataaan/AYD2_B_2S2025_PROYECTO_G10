import {
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Query,
} from '@nestjs/common';
import {
  ApiOperation,
  ApiParam,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import type {
  CategoryDto,
  PaginatedProductsResponse,
  ProductDetailDto,
} from '@sgo/contracts';
import { ProductQueryDto } from '@sgo/contracts';
import { CatalogService } from './catalog.service.js';

@ApiTags('Catalog')
@Controller('products')
export class ProductsController {
  constructor(private readonly catalogService: CatalogService) {}

  @Get()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Obtener catálogo de productos paginado con búsqueda y filtros',
  })
  @ApiResponse({ status: 200, description: 'Lista paginada de productos' })
  async getProducts(
    @Query() query: ProductQueryDto,
  ): Promise<PaginatedProductsResponse> {
    return this.catalogService.findAll(query);
  }

  @Get('categories')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Obtener listado de categorías del catálogo' })
  @ApiResponse({ status: 200, description: 'Listado de categorías activas' })
  async getCategories(): Promise<CategoryDto[]> {
    return this.catalogService.findAllCategories();
  }

  @Get(':id')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Obtener detalle de un producto por ID o Slug con variantes de SKU y precios',
  })
  @ApiParam({
    name: 'id',
    description: 'UUID o Slug del producto (ej. audifonos-nova-pro)',
  })
  @ApiResponse({
    status: 200,
    description: 'Detalle completo del producto y sus SKUs',
  })
  @ApiResponse({ status: 404, description: 'Producto no encontrado' })
  async getProductById(@Param('id') id: string): Promise<ProductDetailDto> {
    return this.catalogService.findById(id);
  }
}

@ApiTags('Catalog')
@Controller('catalog')
export class CatalogController {
  constructor(private readonly catalogService: CatalogService) {}

  @Get('categories')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Obtener categorías del catálogo (alias /catalog/categories)',
  })
  @ApiResponse({ status: 200, description: 'Listado de categorías' })
  async getCategories(): Promise<CategoryDto[]> {
    return this.catalogService.findAllCategories();
  }
}
