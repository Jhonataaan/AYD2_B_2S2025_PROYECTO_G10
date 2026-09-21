'use client';

import { useCallback } from 'react';
import { createOperationKey } from '../lib/payment-view';

const storageKey = (orderId: string) => `sgo:payment-operation:${orderId}`;

interface StoredOperation {
  key: string;
  /** Huella de la solicitud: otra tarjeta u otro medio de pago es otra operación. */
  signature: string;
}

/**
 * Llave de idempotencia estable por operación. Se conserva en la sesión del
 * navegador: si el cliente recarga o repite el envío mientras el cobro está en
 * curso, se reutiliza y el servidor devuelve el mismo pago sin cobrar dos veces.
 * Cambia cuando cambia la solicitud y tras un resultado definitivo.
 */
export function usePaymentOperationKey(orderId: string) {
  const currentKey = useCallback(
    (signature: string): string => {
      try {
        const raw = window.sessionStorage.getItem(storageKey(orderId));
        const stored = raw ? (JSON.parse(raw) as StoredOperation) : null;
        if (stored?.key && stored.signature === signature) return stored.key;

        const created: StoredOperation = { key: createOperationKey(), signature };
        window.sessionStorage.setItem(storageKey(orderId), JSON.stringify(created));
        return created.key;
      } catch {
        // Sin sessionStorage la llave vive solo en memoria de esta pantalla.
        return createOperationKey();
      }
    },
    [orderId],
  );

  const rotateKey = useCallback((): void => {
    try {
      window.sessionStorage.removeItem(storageKey(orderId));
    } catch {
      // Nada que limpiar.
    }
  }, [orderId]);

  return { currentKey, rotateKey };
}
