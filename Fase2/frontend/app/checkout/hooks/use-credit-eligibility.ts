'use client';

import { useEffect, useState } from 'react';
import { apiClient } from '@/app/shared/http/api-client';
import axios from 'axios';
import type { CreditEligibilityResult } from '../types';

export const REASON_TRANSLATIONS: Record<string, string> = {
  POLICY_CRITERIA_NOT_MET:
    'Tu historial de compras y pagos no cumple con los criterios de la política actual.',
  INSUFFICIENT_HISTORY:
    'Se requiere mayor cantidad de compras previas completadas para activar el crédito propio.',
  HISTORY_UNAVAILABLE:
    'El servicio de validación de crédito no se encuentra disponible temporalmente.',
  HISTORY_OUTDATED:
    'La información crediticia requiere actualización en el sistema central.',
  AMOUNT_NOT_SUPPORTED:
    'El monto total de la orden excede el límite permitido para crédito propio.',
};

export function humanizeReason(code: string): string {
  return REASON_TRANSLATIONS[code] || 'No cumple con las condiciones crediticias actuales.';
}

export function useCreditEligibility(enabled: boolean = true) {
  const [eligibility, setEligibility] = useState<CreditEligibilityResult | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(enabled);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!enabled) {
      setIsLoading(false);
      return;
    }

    let isMounted = true;
    setIsLoading(true);
    setError(null);

    apiClient
      .get<CreditEligibilityResult>('/checkouts/credit-eligibility')
      .then((res) => {
        if (!isMounted) return;
        setEligibility(res.data);
      })
      .catch((err) => {
        if (!isMounted) return;
        const msg = axios.isAxiosError(err)
          ? err.response?.data?.message || err.message
          : (err as Error).message || 'Error al consultar elegibilidad de crédito.';
        setError(msg);
      })
      .finally(() => {
        if (isMounted) setIsLoading(false);
      });

    return () => {
      isMounted = false;
    };
  }, [enabled]);

  const isEligible = eligibility?.status === 'ELIGIBLE';
  const isIneligible = eligibility?.status === 'INELIGIBLE';
  const isIndeterminate = eligibility?.status === 'INDETERMINATE' || Boolean(error);

  const reasonMessage =
    eligibility?.publicReasonCodes && eligibility.publicReasonCodes.length > 0
      ? humanizeReason(eligibility.publicReasonCodes[0])
      : error
        ? 'No fue posible evaluar tu crédito en este momento. Puedes usar tu tarjeta.'
        : '';

  return {
    eligibility,
    isLoading,
    error,
    isEligible,
    isIneligible,
    isIndeterminate,
    reasonMessage,
  };
}
