'use client';

import { useQuery } from '@tanstack/react-query';
import { fetchPosStoreEvents } from '../api/pos-simulator.api';

export function usePosStoreEvents(storeId: string, page: number, limit = 10) {
  const query = useQuery({
    queryKey: ['pos-simulator', 'events', storeId, page, limit],
    queryFn: () => fetchPosStoreEvents(storeId, page, limit),
  });

  return {
    events: query.data?.data ?? [],
    meta: query.data?.meta ?? { page, limit, total: 0, totalPages: 1 },
    isLoading: query.isLoading,
    isFetching: query.isFetching,
  };
}
