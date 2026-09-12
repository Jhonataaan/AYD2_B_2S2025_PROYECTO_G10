export class ProductNotFoundError extends Error {
  constructor(identifier: string) {
    super(`Producto no encontrado con el identificador: ${identifier}`);
    this.name = 'ProductNotFoundError';
  }
}

export class InactiveProductError extends Error {
  constructor(identifier: string) {
    super(`El producto ${identifier} se encuentra inactivo`);
    this.name = 'InactiveProductError';
  }
}

export class CategoryNotFoundError extends Error {
  constructor(categorySlugOrId: string) {
    super(`Categoría no encontrada: ${categorySlugOrId}`);
    this.name = 'CategoryNotFoundError';
  }
}
