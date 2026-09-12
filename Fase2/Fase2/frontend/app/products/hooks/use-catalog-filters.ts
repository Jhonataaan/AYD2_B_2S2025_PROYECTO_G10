'use client';

import { useSearchParams } from 'next/navigation';
import { useCallback, useMemo, useState } from 'react';
import type { CatalogQueryFilters } from '../../features/catalog';
import type { SortOption } from '../lib/catalog-helpers';

export function useCatalogFilters() {
  const searchParams = useSearchParams();

  const initialCategory = searchParams.get('category') ?? '';
  const initialSearch = searchParams.get('q') ?? '';
  const initialSort = (searchParams.get('sort') as SortOption) || 'newest';
  const initialPage = parseInt(searchParams.get('page') || '1', 10) || 1;

  const [searchInput, setSearchInput] = useState(initialSearch);
  const [searchQuery, setSearchQuery] = useState(initialSearch);
  const [selectedCategory, setSelectedCategory] = useState<string>(initialCategory);
  const [selectedSort, setSelectedSort] = useState<SortOption>(initialSort);
  const [page, setPage] = useState<number>(initialPage);

  const handleSearchSubmit = useCallback((e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setPage(1);
    setSearchQuery(searchInput.trim());
  }, [searchInput]);

  const handleCategorySelect = useCallback((slug: string) => {
    setPage(1);
    setSelectedCategory((prev) => (prev === slug ? '' : slug));
  }, []);

  const handleSortChange = useCallback((sort: SortOption) => {
    setPage(1);
    setSelectedSort(sort);
  }, []);

  const handlePageChange = useCallback((newPage: number) => {
    setPage(newPage);
  }, []);

  const handleResetFilters = useCallback(() => {
    setSearchInput('');
    setSearchQuery('');
    setSelectedCategory('');
    setSelectedSort('newest');
    setPage(1);
  }, []);

  const filters: CatalogQueryFilters = useMemo(
    () => ({
      q: searchQuery || undefined,
      category: selectedCategory || undefined,
      sort: selectedSort,
      page,
      limit: 12,
    }),
    [searchQuery, selectedCategory, selectedSort, page],
  );

  return {
    searchInput,
    setSearchInput,
    searchQuery,
    selectedCategory,
    selectedSort,
    page,
    filters,
    handleSearchSubmit,
    handleCategorySelect,
    handleSortChange,
    handlePageChange,
    handleResetFilters,
  };
}
