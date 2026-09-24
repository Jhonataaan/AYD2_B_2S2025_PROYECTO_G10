export const POS_SCENARIOS = [
  "SUCCESS",
  "HTTP_500",
  "TIMEOUT",
  "OFFLINE",
  "DUPLICATE_ACK",
] as const;

export type PosScenarioType = (typeof POS_SCENARIOS)[number];

// STORE-01 .. STORE-32, el rango de tiendas que este simulador representa.
export const STORE_ID_PATTERN = /^STORE-(0[1-9]|[12]\d|3[0-2])$/;

export function isValidStoreId(storeId: string | undefined): storeId is string {
  return typeof storeId === "string" && STORE_ID_PATTERN.test(storeId);
}

export interface PosScenarioState {
  storeId: string;
  scenario: PosScenarioType;
  delayMs: number;
  // null = se aplica indefinidamente hasta cambiarlo o resetear la tienda.
  affectedRequests: number | null;
  updatedAt: string;
}

export function defaultScenario(storeId: string): PosScenarioState {
  return {
    storeId,
    scenario: "SUCCESS",
    delayMs: 0,
    affectedRequests: null,
    updatedAt: new Date().toISOString(),
  };
}
