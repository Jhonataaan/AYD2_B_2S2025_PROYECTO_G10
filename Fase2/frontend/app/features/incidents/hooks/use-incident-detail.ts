'use client';

import { useCallback, useEffect, useState } from 'react';
import axios from 'axios';
import { fetchIncidentById } from '../api/incidents.api';
import type { IncidentDto } from '../model/incident.types';

export function useIncidentDetail(incidentId: string | undefined) {
  const [incident, setIncident] = useState<IncidentDto | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!incidentId) return;
    setLoading(true);
    setError(null);
    try {
      const data = await fetchIncidentById(incidentId);
      setIncident(data);
    } catch (err) {
      const msg = axios.isAxiosError(err)
        ? err.response?.data?.detail || err.response?.data?.message || err.message
        : (err as Error).message || 'Error al cargar la incidencia';
      setError(msg);
    } finally {
      setLoading(false);
    }
  }, [incidentId]);

  useEffect(() => {
    load();
  }, [load]);

  return { incident, loading, error, refresh: load, setIncident };
}
