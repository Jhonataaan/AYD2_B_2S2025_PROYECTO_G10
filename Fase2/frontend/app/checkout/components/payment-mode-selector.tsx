'use client';

import React from 'react';
import type { CheckoutPaymentMode } from '../types';
import { useCreditEligibility } from '../hooks/use-credit-eligibility';

interface PaymentModeSelectorProps {
  selectedMode: CheckoutPaymentMode;
  onSelectMode: (mode: CheckoutPaymentMode) => void;
  disabled?: boolean;
}

export function PaymentModeSelector({
  selectedMode,
  onSelectMode,
  disabled = false,
}: PaymentModeSelectorProps) {
  const { isLoading, isEligible, isIneligible, isIndeterminate, reasonMessage } =
    useCreditEligibility();

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between border-b border-slate-100 pb-3">
        <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
          Modalidad de Pago
        </span>
        <span className="text-[11px] font-medium text-slate-400">
          Elige cómo deseas abonar tu compra
        </span>
      </div>

      <div className="space-y-3">
        {/* Opción 1: Tarjeta / PayKlik */}
        <label
          className={`flex items-start gap-4 rounded-2xl border p-4 sm:p-5 transition cursor-pointer ${
            selectedMode === 'PAYKLIK'
              ? 'border-slate-900 bg-slate-50/80 ring-2 ring-slate-900 shadow-sm'
              : 'border-slate-200 bg-white hover:border-slate-300'
          } ${disabled ? 'opacity-60 cursor-not-allowed' : ''}`}
        >
          <input
            type="radio"
            name="checkout-payment-mode"
            value="PAYKLIK"
            checked={selectedMode === 'PAYKLIK'}
            disabled={disabled}
            onChange={() => onSelectMode('PAYKLIK')}
            className="mt-1 h-4 w-4 accent-slate-900"
          />
          <div className="flex-1 space-y-1">
            <div className="flex items-center justify-between">
              <span className="text-sm font-bold text-slate-900">
                Tarjeta de crédito o débito (PayKlik)
              </span>
              <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[10px] font-semibold text-slate-700">
                Inmediato
              </span>
            </div>
            <p className="text-xs text-slate-500">
              Pago directo en la pasarela de pagos al confirmar la orden. Compatible con Visa, Mastercard y Débito.
            </p>
          </div>
        </label>

        {/* Opción 2: Crédito a 30 días */}
        {isLoading ? (
          <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 sm:p-5 flex items-center gap-3">
            <div className="h-4 w-4 animate-spin rounded-full border-2 border-slate-900 border-t-transparent" />
            <div className="space-y-1">
              <p className="text-xs font-bold text-slate-700">
                Consultando elegibilidad para Crédito Propio...
              </p>
              <p className="text-[11px] text-slate-400">
                Verificando requisitos en el sistema central en tiempo real.
              </p>
            </div>
          </div>
        ) : isEligible ? (
          <label
            className={`flex items-start gap-4 rounded-2xl border p-4 sm:p-5 transition cursor-pointer ${
              selectedMode === 'CREDIT_30_DAYS'
                ? 'border-violet-600 bg-violet-50/50 ring-2 ring-violet-600 shadow-sm'
                : 'border-slate-200 bg-white hover:border-violet-300'
            } ${disabled ? 'opacity-60 cursor-not-allowed' : ''}`}
          >
            <input
              type="radio"
              name="checkout-payment-mode"
              value="CREDIT_30_DAYS"
              checked={selectedMode === 'CREDIT_30_DAYS'}
              disabled={disabled}
              onChange={() => onSelectMode('CREDIT_30_DAYS')}
              className="mt-1 h-4 w-4 accent-violet-600"
            />
            <div className="flex-1 space-y-1.5">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-bold text-slate-900">
                    Compra ahora, paga en 30 días
                  </span>
                  <span className="rounded-full bg-emerald-100 border border-emerald-200 px-2.5 py-0.5 text-[10px] font-bold text-emerald-800">
                    ✓ Elegible
                  </span>
                </div>
                <span className="rounded-full bg-violet-100 px-2.5 py-0.5 text-[10px] font-bold text-violet-800">
                  Crédito Propio
                </span>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                Adquiere tus artículos hoy sin desembolso inicial. Dispondrás de un plazo de <strong>30 días calendario</strong> para liquidar el importe total sin recargos.
              </p>
              <p className="text-[11px] text-violet-700 font-medium">
                Al confirmar, tu solicitud se enviará a evaluación instantánea.
              </p>
            </div>
          </label>
        ) : (
          <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 sm:p-5 space-y-2 opacity-85">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <span className="text-sm font-bold text-slate-700">
                Compra ahora, paga en 30 días (Crédito propio)
              </span>
              <span className="rounded-full bg-slate-200 px-2.5 py-0.5 text-[10px] font-semibold text-slate-600">
                {isIneligible ? 'No disponible para esta orden' : 'Servicio en mantenimiento'}
              </span>
            </div>
            <p className="text-xs text-slate-500 leading-relaxed">
              {reasonMessage ||
                'No fue posible habilitar la modalidad de crédito para este pedido. Te invitamos a completar tu compra con tarjeta.'}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
