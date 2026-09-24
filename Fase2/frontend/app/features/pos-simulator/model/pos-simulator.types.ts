export const POS_SCENARIOS = [
  'SUCCESS',
  'HTTP_500',
  'TIMEOUT',
  'OFFLINE',
  'DUPLICATE_ACK',
] as const;

export type PosScenarioType = (typeof POS_SCENARIOS)[number];

export const POS_STORE_IDS = Array.from(
  { length: 32 },
  (_, index) => `STORE-${String(index + 1).padStart(2, '0')}`,
);

export interface PosScenarioState {
  storeId: string;
  scenario: PosScenarioType;
  delayMs: number;
  affectedRequests: number | null;
  updatedAt: string;
}

export interface SetPosScenarioInput {
  scenario: PosScenarioType;
  delayMs?: number;
  affectedRequests?: number | null;
}

export interface PosEvent {
  eventId: string;
  storeId: string;
  type?: string | null;
  payload?: Record<string, unknown> | null;
  ack: boolean;
  duplicate: boolean;
  receivedAt: string;
}

export interface PaginatedPosEvents {
  data: PosEvent[];
  meta: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export interface PosSimulatorHealth {
  status: 'ok' | 'ready' | 'down';
  service: string;
  timestamp: string;
}
