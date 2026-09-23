export const LOGIEXPRESS_SCENARIOS = [
  "SUCCESS",
  "ADDRESS_REJECTED",
  "HTTP_500",
  "TIMEOUT_AFTER_GUIDE",
  "DUPLICATE_WEBHOOK",
  "OUT_OF_ORDER_WEBHOOK",
  "BAD_SIGNATURE",
  "FAIL_FIRST_N",
] as const;

export type LogiExpressScenarioType = (typeof LOGIEXPRESS_SCENARIOS)[number];

export interface LogiExpressScenarioState {
  scenario: LogiExpressScenarioType;
  delayMs: number;
  affectedRequests: number | null;
  failureCount: number;
  updatedAt: string;
}

export function isLogiExpressScenario(value: unknown): value is LogiExpressScenarioType {
  return typeof value === "string" && LOGIEXPRESS_SCENARIOS.includes(value as LogiExpressScenarioType);
}
