'use client';

import React from 'react';
import {
  useCatalogCategories,
  useCatalogProducts,
} from '../../features/catalog';
import { useCatalogFilters } from '../hooks/use-catalog-filters';
import { CatalogCategoryFilter } from './catalog-category-filter';
import { CatalogEmptyState } from './catalog-empty-state';
import { CatalogPagination } from './catalog-pagination';
import { CatalogProductGrid } from './catalog-product-grid';
import { CatalogSearchBar } from './catalog-search-bar';
import { CatalogSkeleton } from './catalog-skeleton';
import { CatalogSortSelect } from './catalog-sort-select';

export function CatalogScreen() {
  const {
    searchInput,
    setSearchInput,
    selectedCategory,
    selectedSort,
    filters,
    handleSearchSubmit,
    handleCategorySelect,
    handleSortChange,
    handlePageChange,
    handleResetFilters,
  } = useCatalogFilters();

  const { categories } = useCatalogCategories();
  const { products, meta, isLoading, isError, refetch } = useCatalogProducts(filters);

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
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4"
            />
          </svg>
          ENTREGA O RECOGIDA
        </div>
      </div>

      {/* Main Search Bar */}
      <CatalogSearchBar
        value={searchInput}
        onChange={setSearchInput}
        onSubmit={handleSearchSubmit}
      />

      {/* Grid Layout: Sidebar & Products */}
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
        {/* Left Sidebar: Categories */}
        <div className="lg:col-span-3 space-y-6">
          <CatalogCategoryFilter
            categories={categories}
            selectedCategory={selectedCategory}
            onSelectCategory={handleCategorySelect}
          />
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
            <CatalogSortSelect
              value={selectedSort}
              onChange={handleSortChange}
            />
          </div>

          {/* Skeletons Loading State */}
          {isLoading && <CatalogSkeleton />}

          {/* Error State */}
          {!isLoading && isError && (
            <div className="rounded-3xl border border-rose-200 bg-rose-50 p-8 text-center space-y-3">
              <p className="text-sm font-semibold text-rose-800">
                Ocurrió un error al cargar el catálogo de productos.
              </p>
              <button
                type="button"
                onClick={() => refetch()}
                className="rounded-xl bg-rose-700 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-800"
              >
                Reintentar
              </button>
            </div>
          )}

          {/* Empty State */}
          {!isLoading && !isError && products.length === 0 && (
            <CatalogEmptyState onResetFilters={handleResetFilters} />
          )}

          {/* Products Grid */}
          {!isLoading && !isError && products.length > 0 && (
            <CatalogProductGrid products={products} />
          )}

          {/* Pagination Controls */}
          {!isLoading && !isError && (
            <CatalogPagination
              meta={meta}
              onPageChange={handlePageChange}
            />
          )}
        </div>
      </div>
    </div>
  );
}
