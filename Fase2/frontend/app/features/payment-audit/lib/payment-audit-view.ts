import type {
  PaymentAuditChannel,
  PaymentAuditKind,
  PaymentAuditResult,
} from '../model/payment-audit.types';

const DATE_FORMAT = new Intl.DateTimeFormat('es-GT', {
  dateStyle: 'short',
  timeStyle: 'short',
  timeZone: 'America/Guatemala',
});

export function formatAuditDate(value: string): string {
  return DATE_FORMAT.format(new Date(value));
}

export const AUDIT_CHANNEL_LABELS: Record<PaymentAuditChannel, string> = {
  WEB: 'Web',
  CALL_CENTER: 'Atención telefónica',
  INTERNAL: 'Interno',
};

export const AUDIT_KIND_LABELS: Record<PaymentAuditKind, string> = {
  CHARGE: 'Cobro',
  REFUND: 'Reembolso',
};

export const AUDIT_RESULT_LABELS: Record<PaymentAuditResult, string> = {
  PENDING: 'En proceso',
  APPROVED: 'Aprobado',
  REJECTED: 'Rechazado',
  UNKNOWN: 'En verificación',
  REFUND_PENDING: 'Reembolso en proceso',
  REFUNDED: 'Reembolsado',
};

export const AUDIT_RESULT_STYLES: Record<PaymentAuditResult, string> = {
  PENDING: 'border-amber-200 bg-amber-50 text-amber-800',
  APPROVED: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  REJECTED: 'border-rose-200 bg-rose-50 text-rose-800',
  UNKNOWN: 'border-orange-200 bg-orange-50 text-orange-800',
  REFUND_PENDING: 'border-sky-200 bg-sky-50 text-sky-800',
  REFUNDED: 'border-slate-200 bg-slate-50 text-slate-800',
};

export const AUDIT_RESULTS: readonly PaymentAuditResult[] = [
  'PENDING',
  'APPROVED',
  'REJECTED',
  'UNKNOWN',
  'REFUNDED',
];

export const AUDIT_CHANNELS: readonly PaymentAuditChannel[] = [
  'WEB',
  'CALL_CENTER',
  'INTERNAL',
];

export const AUDIT_KINDS: readonly PaymentAuditKind[] = ['CHARGE', 'REFUND'];
