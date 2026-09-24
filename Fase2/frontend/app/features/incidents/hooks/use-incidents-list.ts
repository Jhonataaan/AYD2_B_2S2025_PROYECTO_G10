'use client';

import { useCallback, useEffect, useState } from 'react';
import axios from 'axios';
import { fetchIncidentsList } from '../api/incidents.api';
import type {
  IncidentQueryFilters,
  IncidentSummaryDto,
} from '../model/incident.types';

export function useIncidentsList(initialFilters: IncidentQueryFilters = {}) {
  const [filters, setFilters] = useState<IncidentQueryFilters>(initialFilters);
  const [items, setItems] = useState<IncidentSummaryDto[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [page, setPage] = useState(initialFilters.page || 1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(
    async (overrideFilters?: IncidentQueryFilters) => {
      const activeFilters = { ...filters, ...(overrideFilters || {}) };
      setLoading(true);
      setError(null);
      try {
        const data = await fetchIncidentsList(activeFilters);
        setItems(data.items);
        setTotal(data.total);
        setTotalPages(data.totalPages);
        setPage(data.page);
      } catch (err) {
        const msg = axios.isAxiosError(err)
          ? err.response?.data?.detail || err.response?.data?.message || err.message
          : (err as Error).message || 'Error al listar incidencias';
        setError(msg);
      } finally {
        setLoading(false);
      }
    },
    [filters],
  );

  useEffect(() => {
    load();
  }, [filters]); // eslint-disable-line react-hooks/exhaustive-deps

  const updateFilters = (newFilters: Partial<IncidentQueryFilters>) => {
    setFilters((prev) => ({
      ...prev,
      ...newFilters,
      page: newFilters.page !== undefined ? newFilters.page : 1,
    }));
  };

  return {
    items,
    total,
    totalPages,
    page,
    loading,
    error,
    filters,
    updateFilters,
    refresh: () => load(),
  };
}
