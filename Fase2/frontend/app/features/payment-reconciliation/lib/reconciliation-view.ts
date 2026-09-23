import type {
  ReconciliationLoggedOutcome,
  ReconciliationOutcome,
  ReconciliationTrigger,
} from '../model/payment-reconciliation.types';

const DATE_FORMAT = new Intl.DateTimeFormat('es-GT', {
  dateStyle: 'short',
  timeStyle: 'short',
  timeZone: 'America/Guatemala',
});

export function formatReconciliationDate(value: string): string {
  return DATE_FORMAT.format(new Date(value));
}

export function formatReconciliationAge(totalSeconds: number | null): string {
  if (totalSeconds === null) return '—';
  const seconds = Math.max(0, Math.floor(totalSeconds));
  const days = Math.floor(seconds / 86_400);
  const hours = Math.floor((seconds % 86_400) / 3_600);
  const minutes = Math.floor((seconds % 3_600) / 60);

  if (days > 0) return `${days} d ${hours} h`;
  if (hours > 0) return `${hours} h ${minutes} min`;
  if (minutes > 0) return `${minutes} min`;
  return `${seconds} s`;
}

export const TRIGGER_LABELS: Record<ReconciliationTrigger, string> = {
  WORKER: 'Automática',
  MANUAL: 'Manual',
};

export const OUTCOME_LABELS: Record<ReconciliationLoggedOutcome, string> = {
  APPROVED: 'Cobro confirmado',
  REJECTED: 'Rechazado por el emisor',
  STILL_UNKNOWN: 'Sin respuesta de la pasarela',
  NEEDS_REVIEW: 'Requiere revisión',
};

export const OUTCOME_STYLES: Record<ReconciliationLoggedOutcome, string> = {
  APPROVED: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  REJECTED: 'border-rose-200 bg-rose-50 text-rose-800',
  STILL_UNKNOWN: 'border-amber-200 bg-amber-50 text-amber-800',
  NEEDS_REVIEW: 'border-orange-200 bg-orange-50 text-orange-800',
};

/** Mensaje para Finanzas tras pulsar «Reconciliar ahora». */
export function describeManualResult(outcome: ReconciliationOutcome): {
  message: string;
  tone: 'success' | 'warning' | 'info';
} {
  switch (outcome) {
    case 'APPROVED':
      return {
        message: 'La pasarela confirmó el cobro: el pago quedó aprobado y la orden pagada.',
        tone: 'success',
      };
    case 'REJECTED':
      return {
        message: 'La pasarela informó que el emisor rechazó el cobro. El cliente puede pagar de nuevo.',
        tone: 'success',
      };
    case 'STILL_UNKNOWN':
      return {
        message: 'La pasarela sigue sin responder. El cobro continúa en verificación y se reintentará.',
        tone: 'warning',
      };
    case 'NEEDS_REVIEW':
      return {
        message: 'La pasarela respondió con datos que no coinciden con el cobro. Requiere revisión manual.',
        tone: 'warning',
      };
    case 'IN_PROGRESS':
      return {
        message: 'El cobro se está procesando todavía. Espera unos minutos antes de conciliar.',
        tone: 'info',
      };
    case 'ALREADY_RESOLVED':
      return {
        message: 'El cobro ya estaba resuelto; no hubo cambios.',
        tone: 'info',
      };
  }
}
