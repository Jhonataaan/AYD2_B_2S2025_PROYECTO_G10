export const PAYKLIK_SCENARIOS = [
  'SUCCESS',
  'REJECTED',
  'HTTP_500',
  'TIMEOUT_BEFORE_PROCESSING',
  'TIMEOUT_AFTER_PROCESSING',
  'INTERMITTENT_FAILURE',
  'FAIL_FIRST_N',
] as const;

export type PayklikScenarioType = (typeof PAYKLIK_SCENARIOS)[number];

/** INTERMITTENT_FAILURE falla de forma determinista una de cada tres solicitudes. */
export const INTERMITTENT_FAILURE_PERIOD = 3;

export interface PayklikScenarioState {
  scenario: PayklikScenarioType;
  remainingFailures: number;
  delayMs: number;
  /** Solicitudes de cobro o reembolso recibidas desde el último reset. */
  requestCount: number;
  updatedAt: string;
}

export function defaultPayklikScenario(): PayklikScenarioState {
  return {
    scenario: 'SUCCESS',
    remainingFailures: 0,
    delayMs: 0,
    requestCount: 0,
    updatedAt: new Date().toISOString(),
  };
}
