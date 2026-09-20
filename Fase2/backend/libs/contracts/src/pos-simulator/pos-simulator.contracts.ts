/**
 * Contrato del actor externo "POS Simulator" (SGO2-10).
 *
 * Describe la forma de la API que expone el contenedor `simulators/apps/pos`
 * (proceso y persistencia propios, fuera de SGO-Logic) para que el adaptador
 * de integración de eventos (SGO2-11) pueda construirse sin inspeccionar el
 * código del simulador.
 *
 * Endpoints reales del simulador (`POS_BASE_URL`, red interna de Docker):
 * - POST /stores/:storeId/events        → recibe un evento (idempotente)
 * - GET  /stores/:storeId/events        → historial paginado de una tienda
 * - GET  /health, /health/live, /health/ready
 * - GET/PUT /__admin/scenario           → escenario de una tienda
 * - POST /__admin/reset                 → limpia una tienda o todas
 */

export const POS_SCENARIOS = [
  'SUCCESS',
  'HTTP_500',
  'TIMEOUT',
  'OFFLINE',
  'DUPLICATE_ACK',
] as const;

export type PosScenarioType = (typeof POS_SCENARIOS)[number];

/** STORE-01 .. STORE-32, el rango de tiendas que representa el simulador. */
export const POS_STORE_ID_PATTERN = /^STORE-(0[1-9]|[12]\d|3[0-2])$/;

export interface PosScenarioState {
  storeId: string;
  scenario: PosScenarioType;
  /** Latencia artificial aplicada antes de resolver cada solicitud. */
  delayMs: number;
  /** Solicitudes restantes afectadas; null = indefinido hasta cambiarlo o resetear. */
  affectedRequests: number | null;
  updatedAt: string;
}

/**
 * Ejemplo: activar HTTP_500 en STORE-07 durante las próximas 3 solicitudes.
 * { storeId: 'STORE-07', scenario: 'HTTP_500', affectedRequests: 3 }
 */
export interface SetPosScenarioRequest {
  storeId: string;
  scenario: PosScenarioType;
  delayMs?: number;
  affectedRequests?: number | null;
}

export interface ResetPosSimulatorRequest {
  /** Si se omite, resetea las 32 tiendas. */
  storeId?: string;
}

export interface PosEventDto {
  eventId: string;
  storeId: string;
  type?: string | null;
  payload?: Record<string, unknown> | null;
  ack: boolean;
  /** true cuando el escenario activo era DUPLICATE_ACK, no cuando el evento fue reenviado. */
  duplicate: boolean;
  receivedAt: string;
}

/**
 * Ejemplo: { eventId: 'sale-8231', type: 'SALE', payload: { skuId: '...', quantity: 2 } }
 */
export interface CreatePosEventRequest {
  eventId: string;
  type?: string;
  payload?: Record<string, unknown>;
}

export interface PaginatedPosEventsResponse {
  data: PosEventDto[];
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
