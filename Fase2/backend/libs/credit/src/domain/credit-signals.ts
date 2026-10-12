import type {
  CreditHistorySection,
  CreditHistorySnapshotV1,
  IncidentHistoryFacts,
  Money,
  PaymentHistoryFacts,
  PurchaseHistoryFacts,
  ReturnHistoryFacts,
} from '@sgo/contracts';

/**
 * Resultado de leer una sección del historial, ya normalizado para la
 * política. Distingue datos, ausencia de registros y falla técnica: la
 * política decide qué efecto tiene cada caso, esta capa solo los separa.
 */
export type SignalState<T> =
  | { kind: 'DATA'; data: T; observedAt: string }
  | { kind: 'NO_HISTORY' }
  | { kind: 'UNAVAILABLE' };

/** Hechos del cliente listos para evaluar; no contienen identidad ni score. */
export interface CreditSignals {
  purchases: SignalState<PurchaseHistoryFacts>;
  payments: SignalState<PaymentHistoryFacts>;
  returns: SignalState<ReturnHistoryFacts>;
  incidents: SignalState<IncidentHistoryFacts>;
}

/** Valida que un importe sea un entero no negativo en la moneda esperada. */
function isValidMoney(money: Money, currency: string): boolean {
  return (
    Number.isSafeInteger(money.amountMinor) &&
    money.amountMinor >= 0 &&
    money.currency === currency
  );
}

function isCount(value: number): boolean {
  return Number.isSafeInteger(value) && value >= 0;
}

/**
 * Un dato incoherente (conteo negativo, moneda distinta, pagos que no suman)
 * no se interpreta como buen ni mal comportamiento: se trata como no
 * disponible, igual que una falla de la fuente.
 */
function toState<T>(
  section: CreditHistorySection<T>,
  isCoherent: (data: T) => boolean,
): SignalState<T> {
  if (section.status === 'NO_HISTORY') return { kind: 'NO_HISTORY' };
  if (section.status === 'UNAVAILABLE') return { kind: 'UNAVAILABLE' };
  if (!isCoherent(section.data) || Number.isNaN(Date.parse(section.observedAt))) {
    return { kind: 'UNAVAILABLE' };
  }
  return { kind: 'DATA', data: section.data, observedAt: section.observedAt };
}

export function normalizeCreditSignals(
  snapshot: CreditHistorySnapshotV1,
  currency: string,
): CreditSignals {
  return {
    purchases: toState(
      snapshot.purchases,
      (data) =>
        isCount(data.orderCount) && isValidMoney(data.totalAmount, currency),
    ),
    payments: toState(
      snapshot.payments,
      (data) =>
        isCount(data.dueCount) &&
        isCount(data.paidOnTimeCount) &&
        isCount(data.paidLateCount) &&
        isCount(data.unpaidCount) &&
        data.paidOnTimeCount + data.paidLateCount + data.unpaidCount <=
          data.dueCount,
    ),
    returns: toState(
      snapshot.returns,
      (data) =>
        isCount(data.returnCount) && isValidMoney(data.returnedAmount, currency),
    ),
    incidents: toState(snapshot.incidents, (data) => isCount(data.incidentCount)),
  };
}
