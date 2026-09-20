export interface PosEventRecord {
  eventId: string;
  storeId: string;
  type: string | null;
  payload: Record<string, unknown> | null;
  ack: true;
  duplicate: boolean;
  receivedAt: string;
}

export interface ReceivePosEventInput {
  eventId: string;
  type?: string;
  payload?: Record<string, unknown>;
}

export interface PaginatedResult<T> {
  data: T[];
  meta: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}
