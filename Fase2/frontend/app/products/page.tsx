'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { ProductCard } from '../ui/product-card';
import { ProductIcon } from '../ui/product-icon';

interface Category {
  id: string;
  name: string;
  slug: string;
  description?: string;
  icon?: string;
  productCount?: number;
}

interface ProductSummary {
  id: string;
  name: string;
  slug: string;
  description: string;
  brand?: string;
  imageUrl?: string;
  category: {
    id: string;
    name: string;
    slug: string;
    icon?: string;
  };
  primarySku: {
    id: string;
    code: string;
    name: string;
  };
  price: {
    amount: number;
    currency: string;
    formatted: string;
  };
  active: boolean;
}

interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export default function ProductsPage() {
  const [products, setProducts] = useState<ProductSummary[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [meta, setMeta] = useState<PaginationMeta>({ page: 1, limit: 12, total: 0, totalPages: 1 });

  const [searchQuery, setSearchQuery] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('');
  const [selectedSort, setSelectedSort] = useState<'newest' | 'price_asc' | 'price_desc' | 'name_asc'>('newest');
  const [page, setPage] = useState(1);

  const [isLoading, setIsLoading] = useState(true);
  const [isError, setIsError] = useState(false);

  // Fetch Categories
  useEffect(() => {
    async function loadCategories() {
      try {
        const res = await fetch('/api/products/categories');
        if (res.ok) {
          const data = await res.json();
          setCategories(data);
        }
      } catch (err) {
        console.error('Error fetching categories:', err);
      }
    }
    loadCategories();
  }, []);

  // Fetch Products
  const loadProducts = useCallback(async () => {
    setIsLoading(true);
    setIsError(false);

    try {
      const params = new URLSearchParams();
      if (searchQuery) params.append('q', searchQuery);
      if (selectedCategory) params.append('category', selectedCategory);
      if (selectedSort) params.append('sort', selectedSort);
      params.append('page', page.toString());
      params.append('limit', '12');

      const res = await fetch(`/api/products?${params.toString()}`);
      if (!res.ok) {
        throw new Error('Error al cargar productos');
      }

      const json = await res.json();
      setProducts(json.data || []);
      setMeta(json.meta || { page: 1, limit: 12, total: 0, totalPages: 1 });
    } catch (err) {
      console.error('Error loading products:', err);
      setIsError(true);
    } finally {
      setIsLoading(false);
    }
  }, [searchQuery, selectedCategory, selectedSort, page]);

  useEffect(() => {
    loadProducts();
  }, [loadProducts]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setPage(1);
    setSearchQuery(searchInput.trim());
  };

  const handleCategorySelect = (slug: string) => {
    setPage(1);
    setSelectedCategory(selectedCategory === slug ? '' : slug);
  };

  const handleResetFilters = () => {
    setSearchInput('');
    setSearchQuery('');
    setSelectedCategory('');
    setSelectedSort('newest');
    setPage(1);
  };

  return (
    <div className="space-y-8 pb-12">
      {/* Hero Header Section */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 pt-2">
        <div>
          <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-slate-900">
            Encuentra lo que necesitas
          </h1>
          <p className="mt-1 text-sm sm:text-base text-slate-500">
            Compra en línea y elige entrega a domicilio o recogida en tienda.
          </p>
        </div>

        <div className="inline-flex items-center gap-2 self-start md:self-auto rounded-full bg-slate-100 px-3.5 py-1.5 text-xs font-semibold text-slate-700">
          <svg className="h-4 w-4 text-slate-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4" />
          </svg>
          ENTREGA O RECOGIDA
        </div>
      </div>

      {/* Main Search Bar */}
      <form onSubmit={handleSearchSubmit} className="relative">
        <div className="relative flex items-center">
          <span className="absolute inset-y-0 left-0 flex items-center pl-4 text-slate-400">
            <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
            </svg>
          </span>
          <input
            type="text"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Buscar productos, marcas o categorías..."
            className="w-full rounded-2xl border border-slate-200 bg-white py-3.5 pl-12 pr-28 text-sm text-slate-900 placeholder:text-slate-400 shadow-sm focus:border-slate-500 focus:outline-none focus:ring-2 focus:ring-slate-500/10"
          />
          <button
            type="submit"
            className="absolute right-2 rounded-xl bg-slate-800 px-5 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-slate-900 active:scale-95"
          >
            Buscar
          </button>
        </div>
      </form>

      {/* Grid Layout: Sidebar & Products */}
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
        {/* Left Sidebar: Categories */}
        <div className="lg:col-span-3 space-y-6">
          <div className="rounded-3xl border border-slate-200/90 bg-white p-6 shadow-sm">
            <h2 className="text-base font-bold text-slate-900 mb-4">Categorías</h2>

            <div className="space-y-1.5">
              <button
                type="button"
                onClick={() => handleCategorySelect('')}
                className={`flex w-full items-center justify-between rounded-xl px-3.5 py-2.5 text-xs font-semibold transition ${
                  selectedCategory === ''
                    ? 'bg-slate-100 text-slate-950 font-bold'
                    : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                }`}
              >
                <span>Todas las categorías</span>
              </button>

              {categories.map((cat) => {
                const isSelected = selectedCategory === cat.slug;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => handleCategorySelect(cat.slug)}
                    className={`flex w-full items-center justify-between rounded-xl px-3.5 py-2.5 text-xs transition ${
                      isSelected
                        ? 'bg-slate-100 text-slate-950 font-bold'
                        : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900 font-medium'
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      <ProductIcon icon={cat.icon || cat.slug} className="h-4 w-4" />
                      <span>{cat.name}</span>
                    </div>
                    {cat.productCount !== undefined && (
                      <span className="text-[11px] text-slate-400">{cat.productCount}</span>
                    )}
                  </button>
                );
              })}
            </div>

            <div className="mt-6 pt-5 border-t border-slate-100">
              <div className="flex items-center gap-2 rounded-xl bg-emerald-50/70 p-2.5 text-xs font-semibold text-emerald-800">
                <span className="flex h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
                <span>Disponible cerca de mí</span>
              </div>
            </div>
          </div>
        </div>

        {/* Right Content Area: Product Grid */}
        <div className="lg:col-span-9 space-y-6">
          {/* Header Controls Bar */}
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="text-sm font-semibold text-slate-700">
              {isLoading ? (
                <span>Buscando productos...</span>
              ) : (
                <span>
                  {meta.total} {meta.total === 1 ? 'producto' : 'productos'} encontrados
                </span>
              )}
            </div>

            {/* Sort Dropdown */}
            <div className="flex items-center gap-2">
              <span className="text-xs text-slate-500 font-medium">Ordenar por:</span>
              <select
                value={selectedSort}
                onChange={(e) => {
                  setSelectedSort(e.target.value as any);
                  setPage(1);
                }}
                aria-label="Criterio de ordenamiento"
                className="rounded-xl border border-slate-200 bg-white py-1.5 px-3 text-xs font-semibold text-slate-800 shadow-sm focus:border-slate-500 focus:outline-none"
              >
                <option value="newest">Más recientes</option>
                <option value="price_asc">Menor precio</option>
                <option value="price_desc">Mayor precio</option>
                <option value="name_asc">Nombre A-Z</option>
              </select>
            </div>
          </div>

          {/* Skeletons Loading State */}
          {isLoading && (
            <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
              {[1, 2, 3, 4].map((i) => (
                <div
                  key={i}
                  className="animate-pulse rounded-3xl border border-slate-200 bg-white p-6 space-y-4"
                >
                  <div className="flex gap-4">
                    <div className="h-32 w-32 rounded-2xl bg-slate-200" />
                    <div className="flex-1 space-y-3">
                      <div className="h-3 w-1/3 rounded bg-slate-200" />
                      <div className="h-5 w-3/4 rounded bg-slate-200" />
                      <div className="h-6 w-1/2 rounded bg-slate-200" />
                    </div>
                  </div>
                  <div className="h-9 w-full rounded-xl bg-slate-200" />
                </div>
              ))}
            </div>
          )}

          {/* Error State */}
          {!isLoading && isError && (
            <div className="rounded-3xl border border-rose-200 bg-rose-50 p-8 text-center space-y-3">
              <p className="text-sm font-semibold text-rose-800">
                Ocurrió un error al cargar el catálogo de productos.
              </p>
              <button
                type="button"
                onClick={() => loadProducts()}
                className="rounded-xl bg-rose-700 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-800"
              >
                Reintentar
              </button>
            </div>
          )}

          {/* Empty State */}
          {!isLoading && !isError && products.length === 0 && (
            <div className="rounded-3xl border border-dashed border-slate-300 bg-white p-12 text-center space-y-4">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-slate-100 text-slate-500">
                <svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                </svg>
              </div>
              <h3 className="text-lg font-bold text-slate-900">No encontramos productos</h3>
              <p className="max-w-md mx-auto text-xs text-slate-500">
                No hay resultados para tu búsqueda o filtro seleccionado. Intenta con otros términos o restablece los filtros.
              </p>
              <button
                type="button"
                onClick={handleResetFilters}
                className="rounded-xl bg-slate-800 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-900"
              >
                Restablecer filtros
              </button>
            </div>
          )}

          {/* Products Grid */}
          {!isLoading && !isError && products.length > 0 && (
            <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
              {products.map((p) => (
                <ProductCard
                  key={p.id}
                  id={p.id}
                  name={p.name}
                  slug={p.slug}
                  categoryName={p.category?.name || 'General'}
                  priceFormatted={p.price?.formatted || 'Q 0.00'}
                  skuCode={p.primarySku?.code || 'SKU-000'}
                  iconName={p.imageUrl || p.category?.icon || p.slug}
                />
              ))}
            </div>
          )}

          {/* Pagination Controls */}
          {!isLoading && !isError && meta.totalPages > 1 && (
            <div className="flex items-center justify-between border-t border-slate-200 pt-6">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-40"
              >
                ← Anterior
              </button>

              <span className="text-xs font-medium text-slate-600">
                Página <span className="font-bold text-slate-900">{meta.page}</span> de{' '}
                <span className="font-bold text-slate-900">{meta.totalPages}</span>
              </span>

              <button
                type="button"
                disabled={page >= meta.totalPages}
                onClick={() => setPage((p) => Math.min(meta.totalPages, p + 1))}
                className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-40"
              >
                Siguiente →
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
