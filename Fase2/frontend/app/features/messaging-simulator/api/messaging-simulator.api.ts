import { apiClient } from '../../../shared/http/api-client';
import type {
  MessagingChannel,
  MessagingScenarioState,
  MessagingSimulatorHealth,
  PaginatedMessagingMessages,
  SetMessagingScenarioInput,
} from '../model/messaging-simulator.types';

const BASE = '/admin/messaging-simulator';

export async function fetchMessagingSimulatorHealth(): Promise<MessagingSimulatorHealth> {
  const { data } = await apiClient.get<MessagingSimulatorHealth>(
    `${BASE}/health`,
  );
  return data;
}

export async function fetchMessagingScenario(
  channel: MessagingChannel,
): Promise<MessagingScenarioState> {
  const { data } = await apiClient.get<MessagingScenarioState>(
    `${BASE}/channels/${channel}/scenario`,
  );
  return data;
}

export async function applyMessagingScenario(
  channel: MessagingChannel,
  input: SetMessagingScenarioInput,
): Promise<MessagingScenarioState> {
  const { data } = await apiClient.put<MessagingScenarioState>(
    `${BASE}/channels/${channel}/scenario`,
    input,
  );
  return data;
}

export async function resetMessagingChannel(
  channel: MessagingChannel,
): Promise<{ channel: MessagingChannel; reset: true }> {
  const { data } = await apiClient.post<{ channel: MessagingChannel; reset: true }>(
    `${BASE}/channels/${channel}/reset`,
  );
  return data;
}

export async function fetchMessagingMessages(
  page: number,
  limit: number,
): Promise<PaginatedMessagingMessages> {
  const { data } = await apiClient.get<PaginatedMessagingMessages>(
    `${BASE}/messages`,
    { params: { page, limit } },
  );
  return data;
}
