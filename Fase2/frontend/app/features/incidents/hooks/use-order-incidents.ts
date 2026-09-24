'use client';

import { useCallback, useEffect, useState } from 'react';
import axios from 'axios';
import { fetchOrderIncidents } from '../api/incidents.api';
import type { IncidentDto } from '../model/incident.types';

export function useOrderIncidents(orderId: string | undefined) {
  const [incidents, setIncidents] = useState<IncidentDto[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!orderId) return;
    setLoading(true);
    setError(null);
    try {
      const data = await fetchOrderIncidents(orderId);
      setIncidents(data);
    } catch (err) {
      const msg = axios.isAxiosError(err)
        ? err.response?.data?.detail || err.response?.data?.message || err.message
        : (err as Error).message || 'Error al cargar incidencias de la orden';
      setError(msg);
    } finally {
      setLoading(false);
    }
  }, [orderId]);

  useEffect(() => {
    load();
  }, [load]);

  return { incidents, loading, error, refresh: load };
}
