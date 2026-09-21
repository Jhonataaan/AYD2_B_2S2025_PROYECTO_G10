'use client';

import { useQuery } from '@tanstack/react-query';
import { getApiErrorMessage } from '../../../shared/http/api-error';
import { fetchMessagingMessages } from '../api/messaging-simulator.api';

export const MESSAGING_MESSAGES_PAGE_SIZE = 20;

export function useMessagingMessages(page: number) {
  const query = useQuery({
    queryKey: ['messaging-simulator', 'messages', page],
    queryFn: () => fetchMessagingMessages(page, MESSAGING_MESSAGES_PAGE_SIZE),
  });

  return {
    messages: query.data?.data ?? [],
    meta: query.data?.meta ?? {
      page,
      limit: MESSAGING_MESSAGES_PAGE_SIZE,
      total: 0,
      totalPages: 1,
    },
    isLoading: query.isLoading,
    isFetching: query.isFetching,
    error: query.error
      ? getApiErrorMessage(
          query.error,
          'No fue posible consultar el historial del simulador.',
        )
      : null,
  };
}
